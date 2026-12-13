// 1. Aurora em shader para os cabeçalhos das páginas (substitui ou complementa as ilustrações .webp).
import { Color, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2 } from 'three';
import { NOISE_GLSL, VERT_TELA, type Fabrica } from '../base';

const PALETAS: Record<string, { escuro: string[]; claro: string[] }> = {
  marca: { escuro: ['#04061c', '#8052ff', '#3cc8e8', '#ff8a76'], claro: ['#f7f7f8', '#5b52f0', '#3cc8e8', '#ffb829'] },
  selos: { escuro: ['#04061c', '#9887ef', '#ffb829', '#3cc8e8'], claro: ['#f7f7f8', '#6a4ce2', '#d29a05', '#1aa6c9'] },
  sobrio: { escuro: ['#04061c', '#2370cd', '#1757ac', '#8f88ff'], claro: ['#f7f7f8', '#9dc8f7', '#cce3fd', '#5b52f0'] },
};

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform vec2 uRes; uniform vec2 uMouse; uniform float uHover;
uniform vec3 c0; uniform vec3 c1; uniform vec3 c2; uniform vec3 c3; uniform float uClaro;
${NOISE_GLSL}
void main(){
  float asp = uRes.x / uRes.y;
  vec2 p = vUv * vec2(asp, 1.0);
  float t = uTime * 0.05;
  // coordenadas esticadas na horizontal: faixas longas, como uma aurora
  vec2 s = vec2(p.x * 0.35, p.y * 1.1);
  vec2 q = vec2(fbm(s + vec2(0.0, t)), fbm(s + vec2(5.2, -t)));
  float n = fbm(s * 0.9 + q * 0.9 + vec2(t * 0.6, 0.0));
  float faixa1 = smoothstep(0.32, 0.0, abs(p.y - 0.55 - n * 0.45 - sin(p.x * 0.9 + t * 3.0) * 0.12));
  float faixa2 = smoothstep(0.28, 0.0, abs(p.y - 0.3 - q.x * 0.5 - sin(p.x * 0.6 - t * 2.0) * 0.15));
  float mascara = smoothstep(0.1, 0.7, vUv.x);
  vec3 col = c0;
  col = mix(col, c1, faixa1 * 0.85 * mascara);
  col = mix(col, c2, faixa2 * 0.6 * mascara);
  col = mix(col, c3, smoothstep(0.2, 0.8, q.y) * faixa1 * 0.45 * mascara);
  col = mix(col, c1, 0.06 * mascara);
  // brilho que segue o cursor
  vec2 m = uMouse * vec2(uRes.x / uRes.y, 1.0);
  float d = length(p - m);
  col += mix(c1, c2, 0.5) * exp(-d * d * 9.0) * 0.35 * uHover;
  // no tema claro a aurora é mais transparente sobre o papel
  col = mix(col, mix(c0, col, 0.55), uClaro);
  // granulado fino contra banding
  col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * 2.0;
  gl_FragColor = vec4(col, 1.0);
}`;

export const aurora: Fabrica = (ctx) => {
  const scene = new Scene(), cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let paleta = 'marca';
  const u = {
    uTime: { value: 0 }, uRes: { value: new Vector2(ctx.largura, ctx.altura) }, uMouse: { value: new Vector2(0.7, 0.5) }, uHover: { value: 0 },
    c0: { value: new Color() }, c1: { value: new Color() }, c2: { value: new Color() }, c3: { value: new Color() }, uClaro: { value: 0 },
  };
  const cores = () => {
    const esc = ctx.escuro(), p = PALETAS[paleta][esc ? 'escuro' : 'claro'];
    [u.c0, u.c1, u.c2, u.c3].forEach((c, i) => c.value.set(p[i]));
    u.uClaro.value = esc ? 0 : 1;
  };
  cores();
  const mat = new ShaderMaterial({ vertexShader: VERT_TELA, fragmentShader: FRAG, uniforms: u, depthTest: false });
  const geo = new PlaneGeometry(2, 2);
  scene.add(new Mesh(geo, mat));
  return {
    quadro(t) {
      u.uTime.value = t;
      const alvo = ctx.ponteiro.dentro ? 1 : 0;
      u.uHover.value += (alvo - u.uHover.value) * 0.06;
      if (ctx.ponteiro.dentro) u.uMouse.value.lerp(new Vector2((ctx.ponteiro.x + 1) / 2, (ctx.ponteiro.y + 1) / 2), 0.08);
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { u.uRes.value.set(w, h); },
    tema: cores,
    acao(id) { if (PALETAS[id]) { paleta = id; cores(); } },
    dispose() { geo.dispose(); mat.dispose(); },
  };
};
