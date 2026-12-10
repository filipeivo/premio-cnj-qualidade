// Edge Function "enviar-emails" (Supabase, Deno): envia os e-mails da medição do período pela conta Gmail do sistema.
// Chamada pela rotina diária (pg_cron → disparar_emails) e pelas ações do gestor (reabrir, lembrar pendentes).
// Reserva um lote em emails_fila (reservar_emails), envia pelo SMTP do Gmail na porta 465 (a 587 é bloqueada nas
// Edge Functions) e marca cada e-mail como enviado; falhas ficam com o erro e voltam a ser tentadas (até 5 vezes).
// Segredos da função: SMTP_USER (e-mail do Gmail), SMTP_PASS (senha de app do Gmail), EMAILS_SEGREDO (o mesmo valor
// de config_sistema.emails_segredo ou do Vault "emails_segredo", enviado por disparar_emails no header
// x-emails-segredo) e APP_URL (opcional). Sem o segredo certo, a função não faz nada: a chave anon é pública.
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';

type Email = {
  id: string; tipo: 'abertura' | 'lembrete' | 'reabertura' | 'resumo' | 'integracao'; para: string; nome: string | null;
  ciclo_id: string | null; dados: Record<string, unknown>;
};

const APP_URL = (Deno.env.get('APP_URL') || 'https://premio-cnj-qualidade.vercel.app').replace(/\/$/, '');
const REMETENTE = 'Prêmio CNJ de Qualidade';

const dataBR = (iso?: unknown) => {
  if (typeof iso !== 'string' || !iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function montar(e: Email): { assunto: string; texto: string; html: string } {
  const d = e.dados;
  const ref = dataBR(d.data_referencia);
  const link = `${APP_URL}/medicao/${e.ciclo_id ?? ''}`;
  const ola = `Olá${e.nome ? ', ' + e.nome.split(' ')[0] : ''}.`;
  const unidade = `${d.unidade ?? ''}${d.tribunal ? ' · ' + d.tribunal : ''}`;
  const itens = Number(d.itens ?? 0), manuais = Number(d.manuais ?? itens);
  const resumoItens = itens
    ? `Sua unidade tem ${itens} critério(s) neste período${manuais < itens ? ` (${manuais} com pontuação informada pela unidade; nos demais a pontuação vem da coleta automática e você registra a expectativa e o feedback)` : ''}.`
    : '';
  let assunto = '', linhas: string[] = [], botao = 'Registrar medição', link2 = link;
  if (e.tipo === 'abertura') {
    assunto = `Medição de ${ref} aberta até ${dataBR(d.fecha_em)} – ${d.unidade}`;
    linhas = [ola, `A medição do Prêmio CNJ de Qualidade com data de referência ${ref} está aberta de ${dataBR(d.abre_em)} a ${dataBR(d.fecha_em)} para a unidade ${unidade}.`,
      resumoItens, 'Em uma só tela, registre de cada critério a pontuação atual, a expectativa de pontuação final e o feedback do período, e clique em “Enviar medição”.'];
  } else if (e.tipo === 'lembrete') {
    assunto = `Último dia: medição de ${ref} – ${d.unidade}`;
    linhas = [ola, `O prazo da medição com data de referência ${ref} termina em ${dataBR(d.fecha_em)} e a unidade ${unidade} ainda não enviou.`, resumoItens,
      'Depois do prazo, só o gestor do Prêmio pode reabrir o período.'];
  } else if (e.tipo === 'reabertura') {
    assunto = `Medição de ${ref} reaberta até ${dataBR(d.ate)} – ${d.unidade}`;
    linhas = [ola, `O gestor do Prêmio reabriu para a unidade ${unidade} a medição com data de referência ${ref}, até ${dataBR(d.ate)}.`];
  } else if (e.tipo === 'integracao') {
    assunto = `Integração do ${d.tribunal}: o link da view falhou dois dias seguidos`;
    linhas = [ola, `A leitura diária da view do ${d.tribunal} falhou de novo. Erro: ${d.erro ?? 'não informado'}.`,
      `Link cadastrado: ${d.url ?? '—'}. Enquanto isso, os critérios com a fonte “Sistema do tribunal” ficam sem o valor atual.`,
      'Confira o link e a autenticação em Medição do período › Integração com o tribunal e use “Testar”.'];
    botao = 'Abrir a integração';
    link2 = `${APP_URL}/medicao`;
  } else {
    const pend = (d.pendentes as { sigla: string; nome: string }[] | undefined) ?? [];
    assunto = `Medição de ${ref} encerrada: ${d.enviados} de ${d.unidades} unidade(s) enviaram – ${d.tribunal}`;
    linhas = [ola, `O prazo da medição com data de referência ${ref} terminou em ${dataBR(d.fecha_em)}. No ${d.tribunal}, ${d.enviados} de ${d.unidades} unidade(s) enviaram.`,
      pend.length ? `Ainda sem envio: ${pend.map((p) => p.sigla).join(', ')}. Você pode reabrir o período para cada uma na tela da medição.` : 'Todas as unidades enviaram.'];
    botao = 'Ver a medição do período';
    link2 = link;
  }
  linhas = linhas.filter(Boolean);
  const texto = [...linhas, '', `${botao}: ${link2}`, '', `${REMETENTE} · mensagem automática, não responda.`].join('\n');
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Segoe UI,Arial,sans-serif;color:#1f2328">
<table role="presentation" width="100%" style="max-width:560px;margin:0 auto;background:#fff;border-radius:12px;border:1px solid #e3e5e8">
<tr><td style="padding:24px 28px 8px"><div style="font-size:12px;color:#5b6270;letter-spacing:.04em;text-transform:uppercase">${esc(REMETENTE)}</div>
<h1 style="font-size:19px;margin:8px 0 0">${esc(assunto)}</h1></td></tr>
<tr><td style="padding:8px 28px 4px;font-size:15px;line-height:1.55">${linhas.map((l) => `<p style="margin:10px 0">${esc(l)}</p>`).join('')}</td></tr>
<tr><td style="padding:8px 28px 24px"><a href="${esc(link2)}" style="display:inline-block;background:#2457c5;color:#fff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px">${esc(botao)}</a>
<p style="font-size:12px;color:#5b6270;margin:16px 0 0">Se o botão não funcionar, copie o endereço: ${esc(link2)}</p></td></tr>
</table><p style="text-align:center;font-size:11px;color:#8a909a;margin:14px 0 0">Mensagem automática, não responda.</p></body></html>`;
  return { assunto, texto, html };
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

/** Comparação em tempo constante (não revela, pelo tempo de resposta, quantos caracteres do segredo conferem). */
function iguais(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

Deno.serve(async (req) => {
  const segredo = Deno.env.get('EMAILS_SEGREDO') ?? '';
  if (segredo.length < 32) return json({ erro: 'Defina o segredo EMAILS_SEGREDO da função (32 caracteres ou mais).' }, 500);
  if (!iguais(req.headers.get('x-emails-segredo') ?? '', segredo)) return json({ erro: 'Não autorizado.' }, 401);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const user = Deno.env.get('SMTP_USER'), pass = Deno.env.get('SMTP_PASS');
  if (!user || !pass) return json({ erro: 'Defina os segredos SMTP_USER e SMTP_PASS da função.' }, 500);

  // ?verificar=1: só confere o login no Gmail, sem enviar nada
  if (new URL(req.url).searchParams.has('verificar')) {
    const t = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } });
    try { await t.verify(); return json({ smtp: 'ok' }); }
    catch (err) { return json({ smtp: 'falhou', erro: String((err as Error)?.message ?? err).slice(0, 300) }, 502); }
    finally { t.close(); }
  }

  const { data: lote, error } = await sb.rpc('reservar_emails', { p_limite: 40 });
  if (error) return json({ erro: error.message }, 500);
  const emails = (lote ?? []) as Email[];
  if (!emails.length) return json({ enviados: 0 });

  const smtp = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } });
  let enviados = 0, falhas = 0;
  for (const e of emails) {
    try {
      const m = montar(e);
      await smtp.sendMail({ from: `"${REMETENTE}" <${user}>`, to: e.para, subject: m.assunto, text: m.texto, html: m.html });
      await sb.from('emails_fila').update({ enviado_em: new Date().toISOString(), erro: null }).eq('id', e.id);
      enviados++;
    } catch (err) {
      await sb.from('emails_fila').update({ erro: String((err as Error)?.message ?? err).slice(0, 500), reservado_em: null }).eq('id', e.id);
      falhas++;
    }
  }
  smtp.close();
  return json({ enviados, falhas });
});
