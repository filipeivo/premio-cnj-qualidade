import { createContext } from 'preact';
import type { ComponentChildren } from 'preact';
import { useContext, useEffect, useMemo, useState, useCallback } from 'preact/hooks';
import type { Session } from '@supabase/supabase-js';
import { sb, configurado, msgErro } from './supabase';
import { getCertames, getTribunais, invalidar } from './data';
import type { Certame, Perfil, Tribunal } from './types';

interface AppCtx {
  pronto: boolean;
  session: Session | null;
  perfil: Perfil | null;
  tribunais: Tribunal[];
  certames: Certame[];
  certame: Certame | null;
  setCertameId: (id: string) => void;
  tribunal: Tribunal | null;        // tribunal em foco (admin escolhe; demais = o próprio)
  setTribunalId: (id: string) => void;
  isAdmin: boolean;                 // admin no modo administrador
  isGestor: boolean;                // gestor do tribunal em foco (ou admin)
  papelAtivo: ModoPerfil | null;    // papel em uso (admin pode atuar como gestor ou usuário)
  podeAlternar: boolean;            // admin vinculado a um tribunal (pode ver como gestor)
  podeUsuario: boolean;             // admin vinculado também a uma unidade (pode ver como usuário)
  modoGestor: boolean;              // admin atuando como gestor do seu tribunal
  modoUsuario: boolean;             // admin atuando como usuário da sua unidade
  alternarPerfil: (modo: ModoPerfil) => Promise<string | null>;
  recarregarPerfil: () => Promise<void>;
  aal: { atual: string | null; proximo: string | null } | null;   // nível de autenticação (aal2 = com verificação em duas etapas)
  recarregarAal: () => Promise<void>;
  mfaAdminExigido: boolean;         // a administração exige verificação em duas etapas dos admins (030)
  recarregarMfaAdmin: () => void;
  recarregarBase: () => Promise<void>;
  sair: () => Promise<void>;
}
export type ModoPerfil = 'admin' | 'gestor' | 'usuario';
const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } },
};

export function AppProvider({ children }: { children: ComponentChildren }) {
  const [pronto, setPronto] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [tribunais, setTribunais] = useState<Tribunal[]>([]);
  const [certames, setCertames] = useState<Certame[]>([]);
  const [certameId, setCertameIdState] = useState<string | null>(ls.get('certame'));
  const [tribunalSel, setTribunalSel] = useState<string | null>(ls.get('tribunal'));
  const [aal, setAal] = useState<{ atual: string | null; proximo: string | null } | null>(null);
  const [mfaAdminExigido, setMfaAdminExigido] = useState(false);

  const carregarAal = useCallback(async (s: Session | null) => {
    if (!s) { setAal(null); return; }
    const { data } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    setAal(data ? { atual: data.currentLevel, proximo: data.nextLevel } : null);
  }, []);
  const carregarMfaAdmin = useCallback(async () => {
    const { data } = await sb.rpc('mfa_admin_exigido');
    setMfaAdminExigido(data === true);
  }, []);

  const carregarPerfil = useCallback(async (s: Session | null) => {
    if (!s) { setPerfil(null); return; }
    const { data } = await sb.from('perfis').select('*, unidade:unidades(sigla, nome)').eq('id', s.user.id).maybeSingle();
    setPerfil((data as Perfil) ?? null);
  }, []);

  const recarregarBase = useCallback(async () => {
    invalidar('tribunais'); invalidar('certames');
    const [t, c] = await Promise.all([getTribunais(), getCertames()]);
    setTribunais(t); setCertames(c);
  }, []);

  useEffect(() => {
    if (!configurado) { setPronto(true); return; }
    let vivo = true;
    (async () => {
      const { data } = await sb.auth.getSession();
      if (!vivo) return;
      setSession(data.session);
      await Promise.all([carregarPerfil(data.session), carregarAal(data.session), recarregarBase().catch(() => {})]);
      if (vivo) setPronto(true);
    })();
    const { data: sub } = sb.auth.onAuthStateChange((ev, s) => {
      setSession(s);
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED' || ev === 'MFA_CHALLENGE_VERIFIED') {
        invalidar();
        // evita deadlock do cliente: executa fora do callback
        setTimeout(() => { carregarPerfil(s); carregarAal(s); recarregarBase().catch(() => {}); }, 0);
      }
    });
    return () => { vivo = false; sub.subscription.unsubscribe(); };
  }, []);

  // admin: saber se a verificação em duas etapas é exigida (para avisar quando a sessão não a tem)
  useEffect(() => { if (perfil?.papel === 'admin') carregarMfaAdmin().catch(() => {}); }, [perfil?.id, perfil?.papel]);

  const ativo = perfil?.status === 'ativo';
  const ehAdmin = !!(ativo && perfil?.papel === 'admin');
  const modoGravado: ModoPerfil = perfil?.perfil_ativo ?? (perfil?.atuando_como_gestor ? 'gestor' : 'admin');
  const modoGestor = ehAdmin && modoGravado === 'gestor' && !!perfil?.tribunal_id;
  const modoUsuario = ehAdmin && modoGravado === 'usuario' && !!perfil?.tribunal_id && !!perfil?.unidade_id;
  const isAdmin = ehAdmin && !modoGestor && !modoUsuario;
  const podeAlternar = ehAdmin && !!perfil?.tribunal_id;
  const podeUsuario = podeAlternar && !!perfil?.unidade_id;
  const papelAtivo: ModoPerfil | null = !perfil ? null : modoGestor ? 'gestor' : modoUsuario ? 'usuario' : perfil.papel;
  const certame = useMemo(
    () => certames.find((c) => c.id === certameId) ?? certames.find((c) => c.ativo) ?? certames[0] ?? null,
    [certames, certameId]);
  const tribunal = useMemo(() => {
    if (!perfil) return null;
    if (isAdmin) return tribunais.find((t) => t.id === tribunalSel) ?? tribunais[0] ?? null;
    return tribunais.find((t) => t.id === perfil.tribunal_id) ?? null;
  }, [perfil, tribunais, tribunalSel, isAdmin]);
  const isGestor = isAdmin || (ativo && (perfil?.papel === 'gestor' || modoGestor) && perfil?.tribunal_id === tribunal?.id);

  const value: AppCtx = {
    pronto, session, perfil, tribunais, certames, certame, tribunal, isAdmin, isGestor: !!isGestor,
    papelAtivo, podeAlternar, podeUsuario, modoGestor, modoUsuario,
    alternarPerfil: async (modo) => {
      const { error } = await sb.rpc('usar_perfil', { p_perfil: modo });
      if (error) return msgErro(error);
      invalidar();
      await Promise.all([carregarPerfil(session), recarregarBase().catch(() => {})]);
      return null;
    },
    setCertameId: (id) => { ls.set('certame', id); setCertameIdState(id); },
    setTribunalId: (id) => { ls.set('tribunal', id); setTribunalSel(id); },
    recarregarPerfil: () => carregarPerfil(session),
    aal,
    recarregarAal: async () => { const { data } = await sb.auth.getSession(); await carregarAal(data.session); invalidar(); await carregarPerfil(data.session); },
    mfaAdminExigido,
    recarregarMfaAdmin: () => { carregarMfaAdmin().catch(() => {}); },
    recarregarBase,
    sair: async () => { await sb.auth.signOut(); setPerfil(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ---------- Tema (claro / escuro / automático) ----------
export type Tema = 'auto' | 'light' | 'dark';
export function getTema(): Tema { return (ls.get('tema') as Tema) || 'auto'; }
export function setTema(t: Tema) {
  ls.set('tema', t);
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  window.dispatchEvent(new Event('tema'));
}
/** true se o tema efetivo é escuro (para gráficos/3D). */
export function useEscuro(): boolean {
  const calc = () => {
    const t = getTema();
    return t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  };
  const [e, setE] = useState(calc);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const f = () => setE(calc());
    mq.addEventListener?.('change', f);
    window.addEventListener('tema', f);
    return () => { mq.removeEventListener?.('change', f); window.removeEventListener('tema', f); };
  }, []);
  return e;
}

/** true enquanto a media query casar (ex.: CELULAR); acompanha giro da tela e redimensionamento. */
export const CELULAR = '(max-width: 900px)';
export function useMedia(q: string): boolean {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setM(mq.matches);
    f();
    mq.addEventListener?.('change', f);
    return () => mq.removeEventListener?.('change', f);
  }, [q]);
  return m;
}

/** Hook genérico de carregamento assíncrono. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | null; erro: string | null; carregando: boolean; recarregar: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivo = true;
    setCarregando(true); setErro(null);
    fn().then((d) => { if (vivo) { setData(d); setCarregando(false); } })
      .catch((e) => { if (vivo) { setErro(e?.message || String(e)); setCarregando(false); } });
    return () => { vivo = false; };
  }, [...deps, n]);
  return { data, erro, carregando, recarregar: () => setN((x) => x + 1) };
}
