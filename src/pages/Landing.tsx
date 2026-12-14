import { useEffect, useRef, useState } from 'preact/hooks';
import { sb, msgErro, reenviarConfirmacao } from '../lib/supabase';
import { getTribunais, getTotalCertames } from '../lib/data';
import type { Tribunal } from '../lib/types';
import type { Destaque, Selo } from '../landing/destaques';
import { Marca } from '../components/icons';
import { Btn } from '../components/ui';
import './landing.css';
import { Captcha, CHAVE_CAPTCHA } from '../components/Captcha';

type Aba = 'entrar' | 'cadastrar' | 'recuperar';


// Selo na frente da sigla do tribunal destacado no mapa (sem atributo style: a CSP bloqueia estilos inline).
const medalha = (cor: string, aro: string) =>
  `<circle cx="8" cy="8" r="6.5" fill="${cor}"/><circle cx="8" cy="8" r="3.8" fill="none" stroke="${aro}" stroke-width="1.1"/>`;
const ICONE_SELO: Record<Selo, string> = Object.fromEntries(Object.entries({
  Excelência: '<path d="M8 1.2l2 4.3 4.7.5-3.5 3.2 1 4.6L8 11.4l-4.2 2.4 1-4.6L1.3 6l4.7-.5z" fill="#c9a7ff"/>',
  Diamante: '<path d="M4.2 2.5h7.6L15 6.4 8 14.3 1 6.4z" fill="#8fe3ff"/><path d="M1 6.4h14M5.9 2.5 5 6.4l3 7.9 3-7.9-.9-3.9" fill="none" stroke="#2f7fa3" stroke-width=".8"/>',
  Ouro: medalha('#ffb829', '#a86f00'),
  Prata: medalha('#d5d9e3', '#7d8494'),
}).map(([selo, svg]) => [selo, `<i class="selo" title="${selo}"><svg viewBox="0 0 16 16" aria-hidden="true">${svg}</svg></i>`])) as Record<Selo, string>;

/** Chamada do topo com as contagens do banco (tribunais ativos e certames); sem elas, texto sem números. */
function chamada(tribunais: number, certames: number | null, falhou: boolean) {
  if (tribunais && certames) return `${tribunais} tribunais, ${certames} certames do CNJ e 1 só painel`;
  return falhou ? 'Tribunais e certames do CNJ em 1 só painel' : '\u00a0';
}

export default function Landing() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rotulo = useRef<HTMLDivElement>(null);
  const [aba, setAba] = useState<Aba>('entrar');
  const [tribunais, setTribunais] = useState<Tribunal[]>([]);
  const [certames, setCertames] = useState<number | null>(null);
  const [semContagem, setSemContagem] = useState(false);

  useEffect(() => {
    getTribunais().then(setTribunais).catch(() => setSemContagem(true));
    getTotalCertames().then(setCertames).catch(() => setSemContagem(true));
    let destruir: (() => void) | null = null, vivo = true;
    const onDestaque = (d: Destaque, seq: number, x: number, y: number) => {
      const el = rotulo.current;
      if (!el) return;
      if (el.dataset.seq !== String(seq)) {
        el.dataset.seq = String(seq);
        el.innerHTML = (d.selo ? ICONE_SELO[d.selo] : '') + `<b>${d.sigla}</b>`;
        el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
      }
      // mantém o rótulo dentro da tela
      const px = Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 22));
      const py = Math.max(64, y);
      el.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    };
    (async () => {
      const el = canvas.current!;
      const m3 = await import('../landing/hero3d');
      if (!vivo) return;
      if (m3.suportaWebGL2()) destruir = m3.iniciarHero(el, { onDestaque }).destroy;
      else { const m2 = await import('../landing/hero2d'); if (vivo) destruir = m2.iniciarHero2D(el, { onDestaque }).destroy; }
    })().catch(() => {});
    return () => { vivo = false; destruir?.(); };
  }, []);

  return (
    <div class="landing">
      <canvas ref={canvas} class="landing-canvas" aria-hidden="true" />
      <div ref={rotulo} class="landing-label" aria-hidden="true" />
      <header class="landing-nav">
        <div class="row"><Marca size={30} /><b>Prêmio CNJ de Qualidade</b><span class="landing-tag">Acompanhamento</span></div>
        <a href="/publico" class="landing-link">Resultados públicos →</a>
      </header>
      <main class="landing-main">
        <section class="landing-copy">
          <p class="landing-eyebrow">{chamada(tribunais.filter((t) => t.ativo).length, certames, semContagem)}</p>
          <h1>Sistema de Avaliação e <em>Gestão de Desempenho</em></h1>
          <p class="landing-lead">
            Registre as medições, diagnósticos e planos de ação de cada critério do Prêmio CNJ de Qualidade e correlatos
            e faça a gestão dos resultados do seu Tribunal.
          </p>
        </section>
        <section class="landing-card" aria-label="Acesso">
          <div class="landing-tabs" role="tablist">
            <button role="tab" aria-selected={aba === 'entrar'} onClick={() => setAba('entrar')}>Entrar</button>
            <button role="tab" aria-selected={aba === 'cadastrar'} onClick={() => setAba('cadastrar')}>Cadastrar</button>
          </div>
          {aba === 'entrar' && <FormEntrar irPara={setAba} />}
          {aba === 'cadastrar' && <FormCadastro tribunais={tribunais} irPara={setAba} />}
          {aba === 'recuperar' && <FormRecuperar irPara={setAba} />}
        </section>
      </main>
      <footer class="landing-foot">
        Plataforma independente de gestão interna para acompanhamento do Prêmio CNJ de Qualidade — não é um sistema oficial do Conselho Nacional de Justiça.
      </footer>
    </div>
  );
}

function FormEntrar({ irPara }: { irPara: (a: Aba) => void }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [rodada, setRodada] = useState(0);
  const [naoConfirmado, setNaoConfirmado] = useState(false);   // senha certa, mas o link do cadastro ainda não foi aberto
  const entrar = async (e: Event) => {
    e.preventDefault(); setErro(''); setNaoConfirmado(false);
    if (CHAVE_CAPTCHA && !captcha) { setErro('Confirme que você não é um robô.'); return; }
    setCarregando(true);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: senha, options: { captchaToken: captcha ?? undefined } });
    setCarregando(false);
    setRodada((n) => n + 1);
    if (error) { setErro(msgErro(error)); setNaoConfirmado(/Email not confirmed/i.test(error.message)); }
  };
  return (
    <form class="landing-form" onSubmit={entrar}>
      <label><span>E-mail institucional</span><input type="email" autocomplete="email" required value={email} onInput={(e) => { setEmail((e.target as HTMLInputElement).value); setNaoConfirmado(false); }} /></label>
      <label><span>Senha</span><input type="password" autocomplete="current-password" required value={senha} onInput={(e) => setSenha((e.target as HTMLInputElement).value)} /></label>
      <Captcha onToken={setCaptcha} reiniciar={rodada} />
      {erro && <div class="landing-erro" role="alert">{erro}</div>}
      {naoConfirmado && <ReenviarConfirmacao email={email} captcha={captcha} aoEnviar={() => setRodada((n) => n + 1)} />}
      <Btn class="landing-btn" type="submit" carregando={carregando}>Entrar</Btn>
      <button type="button" class="landing-mini" onClick={() => irPara('recuperar')}>Esqueci minha senha</button>
    </form>
  );
}

function FormCadastro({ tribunais, irPara }: { tribunais: Tribunal[]; irPara: (a: Aba) => void }) {
  const [f, setF] = useState({ nome: '', email: '', senha: '', senha2: '', papel: 'gestor', tribunal_id: '' });
  const [convite, setConvite] = useState(false);   // e-mail com convite: entra pelo link do e-mail, não por aqui
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [rodada, setRodada] = useState(0);
  const [erro, setErro] = useState('');
  const [enviadoPara, setEnviadoPara] = useState('');   // cadastro feito: e-mail que recebeu o link de confirmação
  const [carregando, setCarregando] = useState(false);
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  const checarConvite = async (): Promise<boolean> => {
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) { setConvite(false); return false; }
    const { data } = await sb.rpc('verificar_convite', { p_email: f.email.trim() });
    setConvite(data === true);
    return data === true;
  };

  const cadastrar = async (e: Event) => {
    e.preventDefault(); setErro('');
    if (f.nome.trim().length < 3) return setErro('Informe seu nome completo.');
    if (f.senha.length < 8) return setErro('A senha deve ter pelo menos 8 caracteres.');
    if (f.senha !== f.senha2) return setErro('As senhas não conferem.');
    setCarregando(true);
    if (await checarConvite()) { setCarregando(false); return; }
    // cadastro aberto só com e-mail institucional (036); sem a função no banco, a checagem é pulada
    const { data: institucional } = await sb.rpc('email_institucional', { p_email: f.email.trim() });
    if (institucional === false) { setCarregando(false); return setErro('Use seu e-mail institucional (terminado em .jus.br). Quem não tem e-mail do tribunal precisa de convite do gestor do Prêmio.'); }
    if (!f.tribunal_id) { setCarregando(false); return setErro('Selecione o seu tribunal.'); }
    if (CHAVE_CAPTCHA && !captcha) { setCarregando(false); return setErro('Confirme que você não é um robô.'); }
    const { data, error } = await sb.auth.signUp({
      email: f.email.trim(), password: f.senha,
      options: { data: { nome: f.nome.trim(), papel: f.papel, tribunal_id: f.tribunal_id }, emailRedirectTo: location.origin + '/',
                 captchaToken: captcha ?? undefined },
    });
    setCarregando(false);
    setRodada((n) => n + 1);
    if (error) return setErro(msgErro(error));
    if (!data.session) setEnviadoPara(f.email.trim());
  };

  if (enviadoPara) return (
    <div class="landing-form">
      <div class="landing-ok" role="status">Cadastro recebido! Enviamos um link de confirmação para <b>{enviadoPara}</b>. No e-mail institucional ele
        pode levar alguns minutos para chegar: confira também o spam e a quarentena. Depois de confirmar, faça login.</div>
      <Captcha onToken={setCaptcha} reiniciar={rodada} />
      <ReenviarConfirmacao email={enviadoPara} captcha={captcha} aoEnviar={() => setRodada((n) => n + 1)} />
      <button class="landing-btn" onClick={() => irPara('entrar')}>Ir para o login</button>
    </div>
  );
  return (
    <form class="landing-form" onSubmit={cadastrar}>
      <label><span>Nome completo</span><input required autocomplete="name" value={f.nome} onInput={set('nome')} /></label>
      <label><span>E-mail institucional</span><input type="email" required autocomplete="email" placeholder="nome@tribunal.jus.br" value={f.email} onInput={set('email')} onBlur={checarConvite} /></label>
      {convite ? (
        <div class="landing-ok" role="status">Este e-mail recebeu um convite do Prêmio. Abra o link <b>Aceitar convite</b> enviado para ele e defina sua senha por lá.
          Não encontrou? Veja a caixa de spam ou peça ao gestor do Prêmio para reenviar o convite.</div>
      ) : (
        <>
          <div class="landing-seg" role="radiogroup" aria-label="Perfil">
            <button type="button" role="radio" aria-checked={f.papel === 'gestor'} onClick={() => setF({ ...f, papel: 'gestor' })}>Gestor do Prêmio</button>
            <button type="button" role="radio" aria-checked={f.papel === 'usuario'} onClick={() => setF({ ...f, papel: 'usuario' })}>Ponto Focal</button>
          </div>
          <label><span>Tribunal</span>
            <select required value={f.tribunal_id} onChange={set('tribunal_id')}>
              <option value="">Selecione…</option>
              {tribunais.filter((t) => t.ativo).map((t) => <option value={t.id}>{t.sigla} — {t.nome}</option>)}
            </select>
          </label>
          <p class="landing-nota">{f.papel === 'gestor'
            ? 'Até 2 gestores por tribunal, vinculados à Presidência. O acesso é liberado após aprovação da administração.'
            : 'O gestor do Prêmio do seu tribunal aprovará o cadastro e vinculará sua unidade.'}</p>
        </>
      )}
      {!convite && <>
        <div class="landing-2">
          <label><span>Senha</span><input type="password" required autocomplete="new-password" minLength={8} value={f.senha} onInput={set('senha')} /></label>
          <label><span>Confirmar senha</span><input type="password" required autocomplete="new-password" value={f.senha2} onInput={set('senha2')} /></label>
        </div>
        <Captcha onToken={setCaptcha} reiniciar={rodada} />
        {erro && <div class="landing-erro" role="alert">{erro}</div>}
        <Btn class="landing-btn" type="submit" carregando={carregando}>Criar cadastro</Btn>
      </>}
    </form>
  );
}

/** Pede um novo link de confirmação do cadastro. O novo invalida o anterior: vale o do e-mail mais recente. */
function ReenviarConfirmacao({ email, captcha, aoEnviar }: { email: string; captcha: string | null; aoEnviar: () => void }) {
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');
  const enviar = async () => {
    setErro('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErro('Informe o e-mail usado no cadastro.');
    if (CHAVE_CAPTCHA && !captcha) return setErro('Confirme que você não é um robô.');
    setEnviando(true);
    const falha = await reenviarConfirmacao(email, captcha ?? undefined);
    setEnviando(false);
    aoEnviar();
    if (falha) setErro(falha); else setEnviado(true);
  };
  if (enviado) return <div class="landing-ok" role="status">Novo link enviado para <b>{email.trim()}</b>. Use o do e-mail mais recente (o anterior deixa de valer); pode levar alguns minutos para chegar.</div>;
  return (
    <>
      {erro && <div class="landing-erro" role="alert">{erro}</div>}
      <button type="button" class="landing-mini" disabled={enviando} onClick={enviar}>{enviando ? 'Enviando…' : 'Não recebeu? Reenviar e-mail de confirmação'}</button>
    </>
  );
}

function FormRecuperar({ irPara }: { irPara: (a: Aba) => void }) {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [rodada, setRodada] = useState(0);
  const enviar = async (e: Event) => {
    e.preventDefault(); setMsg(''); setErro('');
    if (CHAVE_CAPTCHA && !captcha) { setErro('Confirme que você não é um robô.'); return; }
    setCarregando(true);
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + '/perfil', captchaToken: captcha ?? undefined });
    setCarregando(false);
    setRodada((n) => n + 1);
    if (error) setErro(msgErro(error));
    else setMsg('Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
  };
  return (
    <form class="landing-form" onSubmit={enviar}>
      <p class="landing-nota">Informe seu e-mail para receber o link de redefinição de senha.</p>
      <label><span>E-mail</span><input type="email" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></label>
      <Captcha onToken={setCaptcha} reiniciar={rodada} />
      {msg && <div class="landing-ok" role="status">{msg}</div>}
      {erro && <div class="landing-erro" role="alert">{erro}</div>}
      <Btn class="landing-btn" type="submit" carregando={carregando}>Enviar link</Btn>
      <button type="button" class="landing-mini" onClick={() => irPara('entrar')}>Voltar ao login</button>
    </form>
  );
}
