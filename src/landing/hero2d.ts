// Alternativa leve em Canvas 2D para navegadores sem WebGL2 (mesma composição da cena 3D).
import brasil from '../data/brasil.json';
import { CAPITAIS, dentro } from '../data/capitais';
import type { Hero, HeroOpts } from './hero3d';
import { sorteador } from './destaques';

export function iniciarHero2D(canvas: HTMLCanvasElement, opts: HeroOpts = {}): Hero {
  const ctx = canvas.getContext('2d')!;
  const aneis = brasil as number[][][];
  const cores = ['#6c60cc', '#f8b848', '#b8adf5', '#ffffff', '#d8d4f8', '#8f86e6'];
  const pts: { lon: number; lat: number; c: string; f: number; s: number }[] = [];
  while (pts.length < 1400) {
    const lon = -74 + Math.random() * 40, lat = -34 + Math.random() * 39.5;
    if (aneis.some((a) => dentro(lon, lat, a))) pts.push({ lon, lat, c: cores[Math.floor(Math.random() * cores.length)], f: Math.random() * 6.28, s: 1 + Math.random() * 2.2 });
  }
  const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const proximo = sorteador();
  let raf = 0, w = 0, h = 0, k = 1, ox = 0, oy = 0, ultimo = 0, seq = 0;
  let dest = proximo();
  const xy = (lon: number, lat: number) => [ox + (lon + 74) * k, oy + (5.5 - lat) * k];
  const layout = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const largo = w / h > 1.15;
    const area = largo ? Math.min(w * 0.5, h * 0.8) : Math.min(w * 0.9, h * 0.45);
    k = area / 40;
    ox = largo ? w * 0.72 - 20 * k : w / 2 - 20 * k;
    oy = largo ? h / 2 - 20 * k : h * 0.06;
  };
  layout();
  window.addEventListener('resize', layout);
  const bsb = CAPITAIS.find((c) => c[1] === 'DF')!;
  const desenhar = (t: number) => {
    ctx.clearRect(0, 0, w, h);
    const [bx, by] = xy(bsb[4], bsb[3]);
    CAPITAIS.forEach((c, i) => {
      const [x, y] = xy(c[4], c[3]);
      ctx.strokeStyle = 'rgba(184,173,245,0.18)';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + bx) / 2, Math.min(y, by) - 40, bx, by); ctx.stroke();
      ctx.fillStyle = i === dest.no ? '#fff' : '#f8b848';
      ctx.beginPath(); ctx.arc(x, y, i === dest.no ? 4 : 2.5, 0, 6.28); ctx.fill();
    });
    for (const p of pts) {
      const [x, y] = xy(p.lon, p.lat);
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 1.5 + p.f);
      ctx.fillStyle = p.c;
      ctx.beginPath(); ctx.moveTo(x, y - p.s); ctx.lineTo(x + p.s, y + p.s); ctx.lineTo(x - p.s, y + p.s); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const r = canvas.getBoundingClientRect();
    const [dx, dy] = xy(CAPITAIS[dest.no][4], CAPITAIS[dest.no][3]);
    opts.onDestaque?.(dest, seq, r.left + dx, r.top + dy);
  };
  const loop = (now: number) => {
    const t = now / 1000;
    if (t - ultimo > 1.9) { ultimo = t; dest = proximo(); seq++; }
    desenhar(t);
    raf = requestAnimationFrame(loop);
  };
  if (reduzido) desenhar(0); else raf = requestAnimationFrame(loop);
  return { destroy() { cancelAnimationFrame(raf); window.removeEventListener('resize', layout); } };
}
