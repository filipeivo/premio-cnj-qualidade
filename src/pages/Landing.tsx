import { useEffect, useRef, useState } from 'preact/hooks';
import { sb, msgErro } from '../lib/supabase';
import { getTribunais } from '../lib/data';
import type { Tribunal } from '../lib/types';
import { CAPITAIS } from '../data/capitais';
import { Marca } from '../components/icons';
import { Btn } from '../components/ui';
import './landing.css';

type Aba = 'entrar' | 'cadastrar' | 'recuperar';
interface Convite { papel: 'gestor' | 'usuario'; tribunal: string; unidade: string | null }

export default function Landing() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rotulo = useRef<HTMLDivElement>(null);
  const [aba, setAba] = useState<Aba>('entrar');
  const [tribunais, setTribunais] = useState<Tribunal[]>([]);

  useEffect(() => {
    getTribunais().then(setTribunais).catch(() => {});
    let destruir: (() => void) | null = null, vivo = true;
    const onDestaque = (i: number, x: number, y: number) => {
      const el = rotulo.current;
      if (!el) return;
      const c = CAPITAIS[i];
      if (el.dataset.i !== String(i)) {
        el.dataset.i = String(i);
        el.innerHTML = `<b>${c[0]}</b><span>${c[2]} · ${c[1]}</span>`;
        el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
      }
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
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
          <p class="landing-eyebrow">27 Tribunais de Justiça · um só painel</p>
          <h1>Qualidade que se mede <em>mês a mês</em>.</h1>
          <p class="landing-lead">
            Registre resultados, diagnósticos e planos de ação de cada critério do Prêmio CNJ de Qualidade,
            acompanhe a pontuação do seu tribunal e a perspectiva de <span class="hl-d">Diamante</span>, <span class="hl-o">Ouro</span> ou <span class="hl-p">Prata</span>.
          </p>
          <ul class="landing-pontos">
            <li><i style={{ background: '#8052ff' }} />Critérios oficiais do certame, por eixo e ramo da Justiça</li>
            <li><i style={{ background: '#ffb829' }} />Importação mensal de tabelas ou preenchimento manual</li>
            <li><i style={{ background: '#15846e' }} />Dados isolados por tribunal, com perfis de gestor e unidade</li>
          </ul>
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
  const entrar = async (e: Event) => {
    e.preventDefault(); setErro(''); setCarregando(true);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: senha });
    setCarregando(false);
    if (error) setErro(msgErro(error));
  };
  return (
    <form class="landing-form" onSubmit={entrar}>
      <label><span>E-mail institucional</span><input type="email" autocomplete="email" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></label>
      <label><span>Senha</span><input type="password" autocomplete="current-password" required value={senha} onInput={(e) => setSenha((e.target as HTMLInputElement).value)} /></label>
      {erro && <div class="landing-erro" role="alert">{erro}</div>}
      <Btn class="landing-btn" type="submit" carregando={carregando}>Entrar</Btn>
      <button type="button" class="landing-mini" onClick={() => irPara('recuperar')}>Esqueci minha senha</button>
    </form>
  );
}

function FormCadastro({ tribunais, irPara }: { tribunais: Tribunal[]; irPara: (a: Aba) => void }) {
  const [f, setF] = useState({ nome: '', email: '', senha: '', senha2: '', papel: 'gestor', tribunal_id: '' });
  const [convite, setConvite] = useState<Convite | null>(null);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [carregando, setCarregando] = useState(false);
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  const checarConvite = async () => {
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) { setConvite(null); return; }
    const { data } = await sb.rpc('verificar_convite', { p_email: f.email.trim() });
    setConvite((data as Convite) ?? null);
  };

  const cadastrar = async (e: Event) => {
    e.preventDefault(); setErro('');
    if (f.nome.trim().length < 3) return setErro('Informe seu nome completo.');
    if (f.senha.length < 8) return setErro('A senha deve ter pelo menos 8 caracteres.');
    if (f.senha !== f.senha2) return setErro('As senhas não conferem.');
    if (!convite && !f.tribunal_id) return setErro('Selecione o seu tribunal.');
    setCarregando(true);
    const { data, error } = await sb.auth.signUp({
      email: f.email.trim(), password: f.senha,
      options: { data: { nome: f.nome.trim(), papel: f.papel, tribunal_id: f.tribunal_id }, emailRedirectTo: location.origin + '/' },
    });
    setCarregando(false);
    if (error) return setErro(msgErro(error));
    if (!data.session) setOk('Cadastro recebido! Confirme o e-mail enviado para você e depois faça login.');
  };

  if (ok) return <div class="landing-form"><div class="landing-ok">{ok}</div><button class="landing-btn" onClick={() => irPara('entrar')}>Ir para o login</button></div>;
  return (
    <form class="landing-form" onSubmit={cadastrar}>
      <label><span>Nome completo</span><input required autocomplete="name" value={f.nome} onInput={set('nome')} /></label>
      <label><span>E-mail institucional</span><input type="email" required autocomplete="email" value={f.email} onInput={set('email')} onBlur={checarConvite} /></label>
      {convite ? (
        <div class="landing-ok">Cadastro liberado pelo {convite.tribunal}{convite.unidade ? ` para a unidade ${convite.unidade}` : ' como gestor do Prêmio'}. Seu acesso será ativado automaticamente.</div>
      ) : (
        <>
          <div class="landing-seg" role="radiogroup" aria-label="Perfil">
            <button type="button" role="radio" aria-checked={f.papel === 'gestor'} onClick={() => setF({ ...f, papel: 'gestor' })}>Gestor do Prêmio</button>
            <button type="button" role="radio" aria-checked={f.papel === 'usuario'} onClick={() => setF({ ...f, papel: 'usuario' })}>Servidor de unidade</button>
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
      <div class="landing-2">
        <label><span>Senha</span><input type="password" required autocomplete="new-password" minLength={8} value={f.senha} onInput={set('senha')} /></label>
        <label><span>Confirmar senha</span><input type="password" required autocomplete="new-password" value={f.senha2} onInput={set('senha2')} /></label>
      </div>
      {erro && <div class="landing-erro" role="alert">{erro}</div>}
      <Btn class="landing-btn" type="submit" carregando={carregando}>Criar cadastro</Btn>
    </form>
  );
}

function FormRecuperar({ irPara }: { irPara: (a: Aba) => void }) {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [carregando, setCarregando] = useState(false);
  const enviar = async (e: Event) => {
    e.preventDefault(); setCarregando(true);
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + '/perfil' });
    setCarregando(false);
    setMsg(error ? msgErro(error) : 'Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha.');
  };
  return (
    <form class="landing-form" onSubmit={enviar}>
      <p class="landing-nota">Informe seu e-mail para receber o link de redefinição de senha.</p>
      <label><span>E-mail</span><input type="email" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></label>
      {msg && <div class="landing-ok">{msg}</div>}
      <Btn class="landing-btn" type="submit" carregando={carregando}>Enviar link</Btn>
      <button type="button" class="landing-mini" onClick={() => irPara('entrar')}>Voltar ao login</button>
    </form>
  );
}
