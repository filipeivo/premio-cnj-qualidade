import { useEffect, useRef } from 'preact/hooks';

/**
 * CAPTCHA (Cloudflare Turnstile) dos formulários de acesso. Desligado enquanto VITE_TURNSTILE_SITE_KEY não estiver definida.
 * Para ligar: (1) crie o site no Turnstile; (2) Supabase › Authentication › Attack Protection: CAPTCHA com o provedor Turnstile e a
 * chave secreta; (3) defina VITE_TURNSTILE_SITE_KEY na Vercel; (4) acrescente https://challenges.cloudflare.com em script-src e
 * frame-src da CSP (vercel.json). Com o CAPTCHA ligado no Supabase, entrar, cadastrar e recuperar a senha exigem o token.
 */
export const CHAVE_CAPTCHA = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) || '';

interface Turnstile {
  render: (el: HTMLElement, o: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id: string) => void;
}
declare global { interface Window { turnstile?: Turnstile } }

let carregando: Promise<void> | null = null;
function carregarScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  carregando ??= new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => { carregando = null; falha(new Error('CAPTCHA indisponível')); };
    document.head.appendChild(s);
  });
  return carregando;
}

/** Widget do CAPTCHA. `onToken(null)` quando expira; `reiniciar` muda após cada envio (o token vale uma vez). */
export function Captcha({ onToken, reiniciar = 0 }: { onToken: (t: string | null) => void; reiniciar?: number }) {
  const caixa = useRef<HTMLDivElement>(null);
  const id = useRef<string | null>(null);
  useEffect(() => {
    if (!CHAVE_CAPTCHA) return;
    let vivo = true;
    carregarScript().then(() => {
      if (!vivo || !caixa.current || !window.turnstile) return;
      id.current = window.turnstile.render(caixa.current, {
        sitekey: CHAVE_CAPTCHA, language: 'pt-br', theme: 'auto',
        callback: (t: string) => onToken(t), 'expired-callback': () => onToken(null), 'error-callback': () => onToken(null),
      });
    }).catch(() => onToken(null));
    return () => { vivo = false; if (id.current && window.turnstile) window.turnstile.remove(id.current); };
  }, []);
  useEffect(() => { if (reiniciar && id.current && window.turnstile) { window.turnstile.reset(id.current); onToken(null); } }, [reiniciar]);
  if (!CHAVE_CAPTCHA) return null;
  return <div ref={caixa} class="captcha" />;
}
