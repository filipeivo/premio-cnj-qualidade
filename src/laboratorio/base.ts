// Laboratório WebGL: infraestrutura comum das demonstrações.
// Cada demo recebe um contexto (renderer, tamanho, ponteiro, tema) e devolve quadro/ação/descarte.
// O renderer só existe enquanto o cartão está visível (a página monta e desmonta pelo IntersectionObserver),
// para nunca passar do limite de contextos WebGL do navegador (~16).
import { WebGLRenderer } from 'three';

export interface Ponteiro { x: number; y: number; px: number; py: number; dentro: boolean; clique: number }
export interface Ctx {
  renderer: WebGLRenderer;
  canvas: HTMLCanvasElement;
  largura: number; altura: number; pr: number;
  ponteiro: Ponteiro;
  escuro: () => boolean;
  /** Rótulo HTML sobre o canvas (null esconde). x/y em px do canvas. */
  dica: (html: string | null, x?: number, y?: number) => void;
  /** Texto fixo centralizado sobre o canvas (ex.: valor do medidor). */
  legenda: (html: string | null) => void;
}
export interface Demo {
  quadro: (t: number, dt: number) => void;
  redimensionar?: (w: number, h: number) => void;
  acao?: (id: string) => void;
  tema?: () => void;
  clique?: (x: number, y: number) => void;
  dispose: () => void;
}
export type Fabrica = (ctx: Ctx) => Demo;

export interface Montagem { destroy: () => void; acao: (id: string) => void; setAnimar: (v: boolean) => void }

export function temaEscuro(): boolean {
  const t = document.documentElement.getAttribute('data-theme');
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function montar(canvas: HTMLCanvasElement, dicaEl: HTMLElement | null, legendaEl: HTMLElement | null, fabrica: Fabrica,
  opts: { animar: boolean; onFps?: (fps: number) => void }): Montagem {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  renderer.setClearColor(0x000000, 0);
  const ponteiro: Ponteiro = { x: 0, y: 0, px: 0, py: 0, dentro: false, clique: -10 };
  const ctx: Ctx = {
    renderer, canvas, pr, ponteiro, escuro: temaEscuro,
    largura: canvas.clientWidth || 300, altura: canvas.clientHeight || 200,
    dica(html, x = 0, y = 0) {
      if (!dicaEl) return;
      if (!html) { dicaEl.classList.remove('on'); return; }
      dicaEl.innerHTML = html;
      dicaEl.classList.add('on');
      const px = Math.max(4, Math.min(x + 12, ctx.largura - dicaEl.offsetWidth - 4));
      const py = Math.max(4, Math.min(y - 36, ctx.altura - dicaEl.offsetHeight - 4));
      dicaEl.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    },
    legenda(html) {
      if (!legendaEl) return;
      if (html === null) { legendaEl.classList.remove('on'); return; }
      if (legendaEl.innerHTML !== html) legendaEl.innerHTML = html;
      legendaEl.classList.add('on');
    },
  };
  renderer.setSize(ctx.largura, ctx.altura, false);
  const demo = fabrica(ctx);

  let animar = opts.animar, raf = 0, vivo = true, t = 0, ultimo = performance.now(), extra = 0;
  let frames = 0, marco = performance.now();
  const passo = (agora: number) => {
    if (!vivo) return;
    const dt = Math.min(0.05, (agora - ultimo) / 1000);
    ultimo = agora;
    t += dt;
    demo.quadro(t, dt);
    frames++;
    if (agora - marco > 1000) { opts.onFps?.(Math.round((frames * 1000) / (agora - marco))); frames = 0; marco = agora; }
    if (animar || extra-- > 0) raf = requestAnimationFrame(passo);
    else raf = 0;
  };
  // sem animação contínua: desenha alguns quadros depois de cada interação
  const cutucar = (n = 90) => { extra = Math.max(extra, n); if (!raf) { ultimo = performance.now(); raf = requestAnimationFrame(passo); } };

  const ro = new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    ctx.largura = w; ctx.altura = h;
    renderer.setSize(w, h, false);
    demo.redimensionar?.(w, h);
    cutucar(2);
  });
  ro.observe(canvas);

  const onMove = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    ponteiro.px = e.clientX - r.left; ponteiro.py = e.clientY - r.top;
    ponteiro.x = (ponteiro.px / r.width) * 2 - 1; ponteiro.y = -((ponteiro.py / r.height) * 2 - 1);
    ponteiro.dentro = true;
    if (!animar) cutucar(30);
  };
  const onLeave = () => { ponteiro.dentro = false; ctx.dica(null); if (!animar) cutucar(30); };
  const onDown = (e: PointerEvent) => { onMove(e); ponteiro.clique = t; demo.clique?.(ponteiro.px, ponteiro.py); cutucar(); };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  const mo = new MutationObserver(() => { demo.tema?.(); cutucar(2); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onMq = () => { demo.tema?.(); cutucar(2); };
  mq.addEventListener('change', onMq);

  // primeiro quadro com algum tempo decorrido, para a cena estática não ficar "vazia" (intros em t=0)
  if (!animar) { t = 4; cutucar(3); } else raf = requestAnimationFrame(passo);

  return {
    acao(id) { demo.acao?.(id); cutucar(); },
    setAnimar(v) { animar = v; if (v && !raf) { ultimo = performance.now(); raf = requestAnimationFrame(passo); } },
    destroy() {
      vivo = false;
      cancelAnimationFrame(raf);
      ro.disconnect(); mo.disconnect(); mq.removeEventListener('change', onMq);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      demo.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

/** Descarta geometrias, materiais e texturas de uma cena. */
export function descartar(raiz: { traverse: (f: (o: unknown) => void) => void }) {
  raiz.traverse((o) => {
    const m = o as { geometry?: { dispose: () => void }; material?: unknown };
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats as Record<string, unknown>[]) {
      for (const v of Object.values(mat)) if (v && typeof v === 'object' && 'isTexture' in v) (v as unknown as { dispose: () => void }).dispose();
      (mat as { dispose?: () => void }).dispose?.();
    }
  });
}

/** Pseudoaleatório determinístico (mesmos dados ilustrativos a cada visita). */
export function semente(s: number) {
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}
export function hashTexto(t: string) { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

/** Quad de tela cheia (para demos 2D em shader). */
export const VERT_TELA = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec2 mod289(vec2 x){return x-floor(x*(1.0/289.0))*289.0;}
vec3 permute(vec3 x){return mod289(((x*34.0)+1.0)*x);}
float snoise(vec2 v){
  const vec4 C=vec4(0.211324865405187,0.366025403784439,-0.577350269189626,0.024390243902439);
  vec2 i=floor(v+dot(v,C.yy)); vec2 x0=v-i+dot(i,C.xx);
  vec2 i1=(x0.x>x0.y)?vec2(1.0,0.0):vec2(0.0,1.0);
  vec4 x12=x0.xyxy+C.xxzz; x12.xy-=i1; i=mod289(i);
  vec3 p=permute(permute(i.y+vec3(0.0,i1.y,1.0))+i.x+vec3(0.0,i1.x,1.0));
  vec3 m=max(0.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.0); m=m*m; m=m*m;
  vec3 x=2.0*fract(p*C.www)-1.0; vec3 h=abs(x)-0.5; vec3 ox=floor(x+0.5); vec3 a0=x-ox;
  m*=1.79284291400159-0.85373472095314*(a0*a0+h*h);
  vec3 g; g.x=a0.x*x0.x+h.x*x0.y; g.yz=a0.yz*x12.xz+h.yz*x12.yw; return 130.0*dot(m,g);
}
float fbm(vec2 p){ float f=0.0, a=0.5; for(int i=0;i<5;i++){ f+=a*snoise(p); p*=2.02; a*=0.5; } return f; }
`;
