import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

/** Largura do contêiner (responsivo, via ResizeObserver). */
export function useWidth<T extends HTMLElement>(inicial = 640): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(inicial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || inicial);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export interface TipState { x: number; y: number; conteudo: ComponentChildren }
export function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);
  // no toque não há "mouse saiu": a dica fecha ao tocar em outro ponto ou ao rolar a página
  // (tocar em outro elemento do gráfico abre a dica dele logo em seguida, pelo mousemove de compatibilidade)
  const aberta = tip != null;
  useEffect(() => {
    if (!aberta) return;
    const fechar = (e: Event) => { if (e.type === 'scroll' || (e as PointerEvent).pointerType !== 'mouse') setTip(null); };
    document.addEventListener('pointerdown', fechar, true);
    window.addEventListener('scroll', fechar, { passive: true });
    return () => { document.removeEventListener('pointerdown', fechar, true); window.removeEventListener('scroll', fechar); };
  }, [aberta]);
  return { tip, mostrar: (x: number, y: number, conteudo: ComponentChildren) => setTip({ x, y, conteudo }), esconder: () => setTip(null) };
}
export function Tip({ tip, largura }: { tip: TipState | null; largura: number }) {
  if (!tip) return null;
  const x = Math.max(80, Math.min(largura - 80, tip.x));
  return <div class="tip" style={{ left: x, top: tip.y }}>{tip.conteudo}</div>;
}
export const TipLinha = ({ cor, rotulo, valor }: { cor?: string; rotulo: string; valor: string }) => (
  <div class="r"><span>{cor && <i class="k" style={{ background: cor }} />}{rotulo}</span><em>{valor}</em></div>
);

/** Ticks "redondos" para um eixo de 0..max. */
export function ticks(max: number, n = 4): number[] {
  if (max <= 0) return [0];
  const bruto = max / n;
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto) ?? bruto;
  const out: number[] = [];
  for (let v = 0; v <= max + passo * 0.001; v += passo) out.push(Math.round(v * 100) / 100);
  if (out[out.length - 1] < max) out.push(Math.round((out[out.length - 1] + passo) * 100) / 100);
  return out;
}
export const compacto = (v: number) => (Math.abs(v) >= 10000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }));

/** Cor categórica fixa por posição (nunca recicla: >8 vira neutro). */
export const corSerie = (i: number) => (i < 8 ? `var(--s${i + 1})` : 'var(--neutral)');

/** Caminho de coluna com topo arredondado (4px) e base reta. */
export function colPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
/** Barra horizontal com ponta arredondada à direita. */
export function barPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (w <= 0) return '';
  const rr = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}

export function Legenda({ itens }: { itens: { cor: string; rotulo: string; linha?: boolean }[] }) {
  return (
    <div class="legend">
      {itens.map((i) => <span key={i.rotulo}><i class={i.linha ? 'line' : ''} style={{ background: i.cor }} />{i.rotulo}</span>)}
    </div>
  );
}
