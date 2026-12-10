// Edge Function "integracao-tribunal" (Supabase, Deno): recebe as medições da view do tribunal.
//   1. Envio pelo tribunal: POST com "Authorization: Bearer pcq_…" (token gerado pelo gestor) e o corpo em
//      JSON (lista de registros ou {"registros": [...]}), CSV ou XLSX.
//   2. Rotina diária: POST {"modo":"cron","integracao_id":…} com o cabeçalho x-coleta (segredo do banco);
//      lê o link cadastrado pelo gestor.
//   3. Gestor (tela Medição do período › Integração): POST {"modo":"testar"|"coletar","integracao_id":…} com o
//      login do gestor; "testar" lê o link e confere as linhas sem gravar.
// As linhas são conferidas e gravadas no banco por integracao_ingerir (mesmas regras nos três caminhos).
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as XLSX from 'npm:xlsx@0.18.5';
import {
  decodificar, detectarFormato, mapeamentoEfetivo, normalizarLinhas, parseCSV, sugerirMapeamento,
  tabelaDeJSON, tabelaDeMatriz, type Mapeamento, type Tabela,
} from './parse.ts';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-coleta',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_LINHAS = 50000;

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
const msg = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 1000);

interface Config {
  id: string; tribunal: string; url: string | null; formato: 'auto' | 'csv' | 'json' | 'xlsx';
  auth_tipo: 'nenhuma' | 'cabecalho' | 'basica'; auth_nome: string | null; auth_valor: string | null; mapeamento: Mapeamento;
}

/** Bytes (do link ou do corpo do envio) → tabela. */
function lerTabela(buf: Uint8Array, formato: Config['formato']): Tabela {
  if (buf.length > MAX_BYTES) throw new Error('Arquivo maior que 25 MB.');
  const f = formato === 'auto' ? detectarFormato(buf) : formato;
  if (f === 'xlsx') {
    const wb = XLSX.read(buf, { type: 'array', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return tabelaDeMatriz(XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null }) as unknown[][]);
  }
  const txt = decodificar(buf);
  if (f === 'json') {
    try { return tabelaDeJSON(JSON.parse(txt.replace(/^﻿/, ''))); } catch (e) { throw new Error('JSON inválido: ' + msg(e)); }
  }
  return tabelaDeMatriz(parseCSV(txt));
}

async function baixar(cfg: Config): Promise<Uint8Array> {
  if (!cfg.url) throw new Error('Link da view não cadastrado.');
  const h: Record<string, string> = {
    Accept: 'text/csv, application/json, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, */*',
    'User-Agent': 'PremioCNJQualidade-Integracao/1.0',
  };
  if (cfg.auth_tipo === 'cabecalho' && cfg.auth_nome) h[cfg.auth_nome] = cfg.auth_valor ?? '';
  if (cfg.auth_tipo === 'basica') h.Authorization = 'Basic ' + btoa(`${cfg.auth_nome ?? ''}:${cfg.auth_valor ?? ''}`);
  let r: Response;
  try {
    r = await fetch(cfg.url, { headers: h, redirect: 'follow', signal: AbortSignal.timeout(60000) });
  } catch (e) {
    throw new Error(`Não foi possível acessar o link (${msg(e)}). Confira se o endereço é público na internet ou use o envio pelo tribunal.`);
  }
  if (!r.ok) throw new Error(`O link respondeu ${r.status} ${r.statusText}${r.status === 401 || r.status === 403 ? ' (confira a autenticação)' : ''}.`);
  return new Uint8Array(await r.arrayBuffer());
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Use POST. Documentação: tela Medição do período › Integração.' }, 405);
  const admin = createClient(URL_SB, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const auth = req.headers.get('Authorization') ?? '';
  const bearer = auth.replace(/^Bearer\s+/i, '').trim();

  const carregar = async (id: string): Promise<Config> => {
    const { data, error } = await admin.rpc('integracao_para_coleta', { p_integracao: id });
    if (error || !data) throw new Error('Integração não encontrada.');
    return data as Config;
  };
  const ingerir = async (cfg: Config, origem: 'link' | 'envio', t: Tabela, gravar: boolean) => {
    const mapa = mapeamentoEfetivo(t.colunas, cfg.mapeamento);
    const linhas = normalizarLinhas(t, mapa);
    if (linhas.length > MAX_LINHAS) throw new Error(`A view tem ${linhas.length} linhas; o limite é ${MAX_LINHAS}. Filtre os últimos meses.`);
    const { data, error } = await admin.rpc('integracao_ingerir', { p_integracao: cfg.id, p_origem: origem, p_linhas: linhas, p_gravar: gravar });
    if (error) throw new Error('Falha ao conferir as linhas: ' + error.message);
    return { mapa, resultado: data };
  };
  const falha = async (id: string, origem: string, e: unknown) => {
    await admin.rpc('integracao_registrar_falha', { p_integracao: id, p_origem: origem, p_erro: msg(e) });
  };

  // 1. Envio pelo sistema do tribunal
  if (bearer.startsWith('pcq_')) {
    const { data: id } = await admin.rpc('integracao_por_token', { p_token: bearer });
    if (!id) return json({ erro: 'Token inválido ou revogado.' }, 401);
    const cfg = await carregar(id as string);
    try {
      const tabela = lerTabela(new Uint8Array(await req.arrayBuffer()), 'auto');
      const { resultado } = await ingerir(cfg, 'envio', tabela, true);
      const { registros: _r, ...resumo } = resultado as Record<string, unknown>;
      return json(resumo);
    } catch (e) {
      await falha(cfg.id, 'envio', e);
      return json({ erro: msg(e) }, 400);
    }
  }

  const corpo = await req.json().catch(() => ({})) as { modo?: string; integracao_id?: string };
  if (!corpo.integracao_id) return json({ erro: 'Informe integracao_id.' }, 400);

  // 2. Rotina diária (pg_cron → coletar_integracoes)
  if (corpo.modo === 'cron') {
    const { data: seg } = await admin.from('config_sistema').select('valor').eq('chave', 'coleta_segredo').maybeSingle();
    if (!seg?.valor || req.headers.get('x-coleta') !== seg.valor) return json({ erro: 'Não autorizado.' }, 403);
    const cfg = await carregar(corpo.integracao_id);
    try {
      const { resultado } = await ingerir(cfg, 'link', lerTabela(await baixar(cfg), cfg.formato), true);
      const { registros: _r, ...resumo } = resultado as Record<string, unknown>;
      return json(resumo);
    } catch (e) {
      await falha(cfg.id, 'link', e);
      return json({ erro: msg(e) }, 502);
    }
  }

  // 3. Gestor do tribunal (o próprio login define o acesso: a integração só aparece para quem é gestor dela)
  if (corpo.modo !== 'testar' && corpo.modo !== 'coletar') return json({ erro: 'Modo inválido.' }, 400);
  const usuario = createClient(URL_SB, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await usuario.auth.getUser(bearer);
  if (!u?.user) return json({ erro: 'Entre novamente no sistema.' }, 401);
  const { data: visivel } = await usuario.from('integracoes_tribunal').select('id').eq('id', corpo.integracao_id).maybeSingle();
  if (!visivel) return json({ erro: 'Apenas o gestor do Prêmio do tribunal usa a integração.' }, 403);
  const cfg = await carregar(corpo.integracao_id);
  const gravar = corpo.modo === 'coletar';
  let tabela: Tabela | null = null;
  try {
    tabela = lerTabela(await baixar(cfg), cfg.formato);
    const { mapa, resultado } = await ingerir(cfg, 'link', tabela, gravar);
    return json({
      colunas: tabela.colunas, sugestao: sugerirMapeamento(tabela.colunas), mapeamento: mapa, total_linhas: tabela.linhas.length,
      amostra: tabela.linhas.slice(0, 8), resultado,
    });
  } catch (e) {
    await falha(cfg.id, gravar ? 'link' : 'teste', e);
    // mesmo com erro de coluna, devolve as colunas lidas para o gestor ajustar o mapeamento
    const colunas = tabela?.colunas ?? [];
    return json({ erro: msg(e), colunas, sugestao: sugerirMapeamento(colunas), amostra: tabela?.linhas.slice(0, 8) ?? [] }, 422);
  }
});
