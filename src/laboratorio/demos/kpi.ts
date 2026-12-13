// 4. Indicador (KPI) formado por partículas que se reorganizam a cada nova medição e fogem do cursor.
import { AdditiveBlending, BufferAttribute, BufferGeometry, NormalBlending, OrthographicCamera, Points, Scene, ShaderMaterial, Vector2 } from 'three';
import type { Fabrica } from '../base';

const N = 4200;
const VERT = /* glsl */ `
attribute vec3 aFrom; attribute float aRnd; uniform float uProg; uniform float uTime; uniform vec2 uMouse; uniform float uPR; uniform float uEsc;
varying float vRnd; varying float vX;
void main(){
  float k = clamp((uProg - aRnd * 0.35) / 0.65, 0.0, 1.0);
  k = k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(-2.0 * k + 2.0, 3.0) / 2.0;
  vec3 p = mix(aFrom, position, k);
  // no meio da troca as partículas "explodem" um pouco
  p.xy += vec2(sin(aRnd * 91.0), cos(aRnd * 53.0)) * sin(k * 3.14159) * 0.35;
  p.xy += vec2(sin(uTime * 1.3 + aRnd * 30.0), cos(uTime * 1.1 + aRnd * 20.0)) * 0.004;
  vec2 d = p.xy - uMouse; float l = length(d);
  p.xy += normalize(d + 1e-5) * smoothstep(0.32, 0.0, l) * 0.18;
  vRnd = aRnd; vX = p.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = (2.2 + aRnd * 2.2) * uPR * uEsc;
}`;
const FRAG = /* glsl */ `
uniform float uClaro; varying float vRnd; varying float vX;
void main(){
  float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard;
  vec3 a = mix(vec3(0.5, 0.32, 1.0), vec3(0.36, 0.32, 0.94), uClaro);
  vec3 b = mix(vec3(0.24, 0.78, 0.91), vec3(0.09, 0.34, 0.67), uClaro);
  vec3 c = mix(a, b, smoothstep(-1.2, 1.2, vX + vRnd * 0.3));
  gl_FragColor = vec4(c, smoothstep(0.5, 0.1, r) * (0.75 + vRnd * 0.25));
}`;

function amostrar(texto: string, aspecto: number): Float32Array {
  const W = 640, H = 220;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 170px "Inter Variable", Inter, system-ui, sans-serif';
  g.fillText(texto, W / 2, H / 2 + 8);
  const px = g.getImageData(0, 0, W, H).data;
  const pts: number[] = [];
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) if (px[(y * W + x) * 4 + 3] > 128) pts.push(x, y);
  const out = new Float32Array(N * 3);
  const esc = Math.min(1.8 * aspecto / W, 1.6 / H) * 1.0;
  for (let i = 0; i < N; i++) {
    const k = (Math.floor(Math.random() * (pts.length / 2))) * 2;
    out[i * 3] = (pts[k] - W / 2) * esc + (Math.random() - 0.5) * 0.008;
    out[i * 3 + 1] = -(pts[k + 1] - H / 2) * esc + (Math.random() - 0.5) * 0.008;
    out[i * 3 + 2] = 0;
  }
  return out;
}

export const kpi: Fabrica = (ctx) => {
  const scene = new Scene();
  let asp = ctx.largura / ctx.altura;
  const cam = new OrthographicCamera(-asp, asp, 1, -1, -1, 1);
  let valor = 87.4;
  const fmt = (v: number) => v.toFixed(1).replace('.', ',') + '%';
  const geo = new BufferGeometry();
  const alvo = amostrar(fmt(valor), asp);
  const de = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { de[i * 3] = (Math.random() - 0.5) * 4; de[i * 3 + 1] = (Math.random() - 0.5) * 2.4; }
  const rnd = new Float32Array(N).map(() => Math.random());
  geo.setAttribute('position', new BufferAttribute(alvo, 3));
  geo.setAttribute('aFrom', new BufferAttribute(de, 3));
  geo.setAttribute('aRnd', new BufferAttribute(rnd, 1));
  const u = { uProg: { value: 0 }, uTime: { value: 0 }, uMouse: { value: new Vector2(9, 9) }, uPR: { value: ctx.pr }, uClaro: { value: 0 }, uEsc: { value: 1 } };
  const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, depthWrite: false });
  const tema = () => { const e = ctx.escuro(); u.uClaro.value = e ? 0 : 1; mat.blending = e ? AdditiveBlending : NormalBlending; mat.needsUpdate = true; };
  tema();
  scene.add(new Points(geo, mat));

  const trocar = (novo: number) => {
    valor = novo;
    // posição atual vira a origem da próxima transição
    const pos = geo.getAttribute('position') as BufferAttribute, from = geo.getAttribute('aFrom') as BufferAttribute;
    (from.array as Float32Array).set(pos.array as Float32Array);
    (pos.array as Float32Array).set(amostrar(fmt(valor), asp));
    pos.needsUpdate = true; from.needsUpdate = true;
    u.uProg.value = 0;
  };

  return {
    quadro(t, dt) {
      u.uTime.value = t;
      u.uProg.value = Math.min(1.4, u.uProg.value + dt * 0.55);
      const m = ctx.ponteiro.dentro ? new Vector2(ctx.ponteiro.x * asp, ctx.ponteiro.y) : new Vector2(9, 9);
      u.uMouse.value.lerp(m, 0.2);
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) {
      asp = w / h; cam.left = -asp; cam.right = asp; cam.updateProjectionMatrix();
      u.uEsc.value = Math.min(1.4, Math.max(0.7, h / 260));
      trocar(valor); u.uProg.value = 1.4;
    },
    tema,
    acao(id) {
      if (id === 'medir') trocar(Math.round((55 + Math.random() * 43) * 10) / 10);
      if (id === 'meta') trocar(100);
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
};
