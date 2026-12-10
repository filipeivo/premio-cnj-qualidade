// Avisa quando uma nova versão foi publicada enquanto a aba estava aberta (a SPA não recarrega sozinha)
import { useEffect, useRef, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';

const PADRAO = /\/assets\/index-[\w-]+\.js/;
/** Script principal desta aba (ex.: /assets/index-AbC123.js); vazio no ambiente de desenvolvimento. */
const scriptAtual = () =>
  document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src')?.match(PADRAO)?.[0] ?? '';

// Pedaço da versão antiga que não existe mais no servidor: recarrega uma vez (evita laço com o carimbo de tempo)
window.addEventListener('vite:preloadError', (e) => {
  try {
    const ultima = Number(sessionStorage.getItem('recarga-versao') || 0);
    if (Date.now() - ultima < 15000) return;
    sessionStorage.setItem('recarga-versao', String(Date.now()));
  } catch { /* */ }
  e.preventDefault();
  location.reload();
});

/** Faixa "nova versão" + recarga automática na próxima troca de tela (não perde formulário aberto). */
export function NovaVersao() {
  const [nova, setNova] = useState(false);
  const { url } = useLocation();
  const urlNaDeteccao = useRef<string | null>(null);

  useEffect(() => {
    const minha = scriptAtual();
    if (!minha) return;
    let vivo = true;
    const checar = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch('/?versao=' + Date.now(), { cache: 'no-store' });
        const publicada = (await r.text()).match(PADRAO)?.[0];
        if (vivo && publicada && publicada !== minha) setNova(true);
      } catch { /* sem conexão: tenta depois */ }
    };
    const t = setInterval(checar, 2 * 60 * 1000);
    document.addEventListener('visibilitychange', checar);
    window.addEventListener('focus', checar);
    checar();
    return () => { vivo = false; clearInterval(t); document.removeEventListener('visibilitychange', checar); window.removeEventListener('focus', checar); };
  }, []);

  useEffect(() => {
    if (!nova) return;
    if (urlNaDeteccao.current === null) urlNaDeteccao.current = url;
    else if (url !== urlNaDeteccao.current) location.reload();
  }, [nova, url]);

  if (!nova) return null;
  return (
    <div class="nova-versao no-print" role="status">
      <span>Há uma nova versão da plataforma.</span>
      <button type="button" class="btn sm primary" onClick={() => location.reload()}>Atualizar agora</button>
    </div>
  );
}
