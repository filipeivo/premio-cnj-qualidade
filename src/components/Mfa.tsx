import { useEffect, useState } from 'preact/hooks';
import { sb, msgErro } from '../lib/supabase';
import { useApp } from '../lib/app';
import { Btn, Field, toast } from './ui';
import { Marca } from './icons';
import { TemaToggle } from './Shell';

/**
 * Verificação em duas etapas (TOTP: Google Authenticator, Microsoft Authenticator, 1Password…), pelo Supabase Auth.
 * - TelaCodigoMfa: depois da senha, quem tem autenticador cadastrado informa o código (sessão passa a aal2).
 * - SecaoMfa (Meu perfil): cadastrar, confirmar e remover o autenticador; o admin liga a exigência para os administradores.
 * - AvisoMfaAdmin: aviso ao admin quando a exigência está ligada e a sessão não tem a segunda etapa (o banco já recusa).
 */

const soDigitos = (v: string) => v.replace(/\D/g, '').slice(0, 6);

/** QR do Supabase como imagem: o SVG vem sem codificar ("data:image/svg+xml;utf-8,<svg…>" ou só "<svg…>") e um "#" (cor) cortaria a URL. */
export function qrComoImagem(qr: string): string {
  let svg = qr;
  while (svg.startsWith('data:')) svg = svg.slice(svg.indexOf(',') + 1);   // o supabase-js já prefixa o SVG cru do servidor
  if (!svg.trimStart().startsWith('<')) return qr;   // já codificado ou em base64
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function TelaCodigoMfa() {
  const { sair, recarregarAal } = useApp();
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);
  const verificar = async (e: Event) => {
    e.preventDefault(); setErro('');
    if (codigo.length !== 6) { setErro('Informe os 6 dígitos do aplicativo autenticador.'); return; }
    setCarregando(true);
    const { data: fs, error: e1 } = await sb.auth.mfa.listFactors();
    const fator = fs?.totp?.[0];
    if (e1 || !fator) { setCarregando(false); setErro(e1 ? msgErro(e1) : 'Nenhum autenticador confirmado nesta conta.'); return; }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: fator.id, code: codigo });
    setCarregando(false);
    if (error) { setErro(/invalid|expired/i.test(error.message) ? 'Código inválido ou expirado. Confira o relógio do celular e tente o código atual.' : msgErro(error)); setCodigo(''); return; }
    await recarregarAal();
  };
  return (
    <div class="center-screen">
      <form class="center-card card stack" style={{ padding: 32 }} onSubmit={verificar}>
        <Marca size={44} />
        <h1>Verificação em duas etapas</h1>
        <p class="muted">Abra o aplicativo autenticador do celular e informe o código de 6 dígitos do Prêmio CNJ de Qualidade.</p>
        <Field label="Código">
          <input class="input" inputMode="numeric" autocomplete="one-time-code" maxLength={6} required value={codigo}
            onInput={(e) => setCodigo(soDigitos((e.target as HTMLInputElement).value))} />
        </Field>
        {erro && <div class="alert error" role="alert">{erro}</div>}
        <Btn class="btn primary" type="submit" carregando={carregando}>Verificar</Btn>
        <div class="row">
          <button type="button" class="btn ghost sm" onClick={sair}>Sair</button>
          <TemaToggle />
        </div>
      </form>
    </div>
  );
}

interface Inscricao { id: string; qr: string; segredo: string }

export function SecaoMfa() {
  const { perfil, isAdmin, aal, recarregarAal, mfaAdminExigido, recarregarMfaAdmin } = useApp();
  const [fatores, setFatores] = useState<{ id: string; nome: string; criado: string }[] | null>(null);
  const [insc, setInsc] = useState<Inscricao | null>(null);
  const [codigo, setCodigo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const carregar = async () => {
    const { data } = await sb.auth.mfa.listFactors();
    setFatores((data?.totp ?? []).map((f) => ({ id: f.id, nome: f.friendly_name ?? 'Autenticador', criado: f.created_at })));
  };
  useEffect(() => { carregar(); }, []);

  const iniciar = async () => {
    setOcupado(true);
    // remove cadastros iniciados e não confirmados (o Supabase não aceita dois com o mesmo nome)
    const { data: todos } = await sb.auth.mfa.listFactors();
    for (const f of todos?.all ?? []) if (f.factor_type === 'totp' && f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Autenticador' });
    setOcupado(false);
    if (error || !data) { toast(error ? msgErro(error) : 'Não foi possível iniciar o cadastro.', 'error'); return; }
    setInsc({ id: data.id, qr: qrComoImagem(data.totp.qr_code), segredo: data.totp.secret });
    setCodigo('');
  };
  const confirmar = async (e: Event) => {
    e.preventDefault();
    if (!insc || codigo.length !== 6) return;
    setOcupado(true);
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: insc.id, code: codigo });
    setOcupado(false);
    if (error) { toast(/invalid|expired/i.test(error.message) ? 'Código inválido ou expirado: use o código atual do aplicativo.' : msgErro(error), 'error'); return; }
    toast('Verificação em duas etapas ativada.');
    setInsc(null); await carregar(); await recarregarAal();
  };
  const remover = async (id: string) => {
    if (aal?.atual !== 'aal2') { toast('Para remover, saia e entre de novo informando o código do autenticador.', 'error'); return; }
    setOcupado(true);
    const { error } = await sb.auth.mfa.unenroll({ factorId: id });
    setOcupado(false);
    if (error) toast(msgErro(error), 'error'); else { toast('Autenticador removido.'); await carregar(); await recarregarAal(); }
  };
  const exigir = async (v: boolean) => {
    setOcupado(true);
    const { error } = await sb.rpc('definir_mfa_admin', { p_obrigatorio: v });
    setOcupado(false);
    if (error) toast(msgErro(error), 'error'); else { toast(v ? 'Verificação em duas etapas exigida dos administradores.' : 'Exigência desligada.'); recarregarMfaAdmin(); }
  };

  if (!perfil || !fatores) return null;
  return (
    <div class="card stack" style={{ maxWidth: 900, marginTop: 16 }}>
      <h3>Verificação em duas etapas</h3>
      {fatores.length ? (
        <>
          <p class="small muted">Ativa: além da senha, o login pede o código do aplicativo autenticador.</p>
          {fatores.map((f) => (
            <div class="row" key={f.id}>
              <span class="badge"><span class="dot" style={{ background: 'var(--good)' }} />{f.nome}</span>
              <button type="button" class="btn ghost sm danger" disabled={ocupado} onClick={() => remover(f.id)}>Remover</button>
            </div>
          ))}
        </>
      ) : insc ? (
        <form class="stack" onSubmit={confirmar}>
          <p class="small muted">1. No aplicativo autenticador, leia o QR code (ou digite a chave). 2. Informe o código de 6 dígitos que aparecer.</p>
          <div class="row" style={{ alignItems: 'flex-start', gap: 16 }}>
            <img class="mfa-qr" src={insc.qr} alt="QR code para cadastrar o autenticador" />
            <div class="stack">
              <span class="small">Chave: <code style={{ wordBreak: 'break-all' }}>{insc.segredo}</code></span>
              <Field label="Código do aplicativo">
                <input class="input" inputMode="numeric" autocomplete="one-time-code" maxLength={6} value={codigo}
                  onInput={(e) => setCodigo(soDigitos((e.target as HTMLInputElement).value))} />
              </Field>
              <div class="row">
                <Btn class="btn primary" type="submit" carregando={ocupado}>Confirmar</Btn>
                <button type="button" class="btn ghost" onClick={() => setInsc(null)}>Cancelar</button>
              </div>
            </div>
          </div>
        </form>
      ) : (
        <>
          <p class="small muted">Proteja a conta com um código do celular além da senha{perfil.papel === 'admin' ? ' (recomendado para administradores)' : ''}.</p>
          <div><Btn class="btn primary" carregando={ocupado} onClick={iniciar}>Ativar verificação em duas etapas</Btn></div>
        </>
      )}
      {isAdmin && (
        <label class="check small" style={{ marginTop: 8 }}>
          <input type="checkbox" checked={mfaAdminExigido} disabled={ocupado} onChange={(e) => exigir((e.target as HTMLInputElement).checked)} />
          Exigir verificação em duas etapas de todos os administradores (só vale depois que cada um cadastrar o seu autenticador)
        </label>
      )}
    </div>
  );
}

export function AvisoMfaAdmin() {
  const { perfil, mfaAdminExigido, aal } = useApp();
  if (perfil?.papel !== 'admin' || !mfaAdminExigido || aal?.atual === 'aal2') return null;
  return (
    <div class="alert error small" role="alert" style={{ marginBottom: 12 }}>
      A administração exige verificação em duas etapas. Até ativá-la em <a href="/perfil">Meu perfil</a> (e entrar com o código), as funções de
      administrador ficam bloqueadas pelo banco.
    </div>
  );
}
