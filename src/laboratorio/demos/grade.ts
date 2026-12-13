// 7. Fundo de pontos que reage ao cursor (luz + relevo) e propaga uma onda a cada clique. Para login e painéis.
import { AdditiveBlending, BufferAttribute, BufferGeometry, NormalBlending, OrthographicCamera, Points, Scene, ShaderMaterial, Vector2 } from 'three';
import type { Fabrica } from '../base';

const VERT = /* glsl */ `
uniform vec2 uMouse; uniform float uTime; uniform float uClique; uniform vec2 uOrigem; uniform float uPR; uniform float uHover;
varying float vLuz;
void main(){
  vec3 p = position;
  float d = distance(p.xy, uMouse);
  float luz = smoothstep(0.55, 0.0, d) * uHover;
  vec2 dir = normalize(p.xy - uMouse + 1e-5);
  p.xy += dir * luz * 0.035;
  // onda do clique
  float dc = distance(p.xy, uOrigem), raio = (uTime - uClique) * 1.4;
  float onda = smoothstep(0.12, 0.0, abs(dc - raio)) * exp(-(uTime - uClique) * 1.1);
  p.xy += normalize(p.xy - uOrigem + 1e-5) * onda * 0.03;
  vLuz = luz + onda * 1.4 + 0.05 * sin(uTime * 0.8 + p.x * 3.0 + p.y * 2.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = (1.6 + vLuz * 3.2) * uPR;
}`;
const FRAG = /* glsl */ `
uniform float uClaro; varying float vLuz;
void main(){
  float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard;
  vec3 base = mix(vec3(0.33, 0.32, 0.55), vec3(0.62, 0.6, 0.85), uClaro);
  vec3 quente = mix(vec3(0.56, 0.53, 1.0), vec3(0.36, 0.32, 0.94), uClaro);
  vec3 c = mix(base, quente, clamp(vLuz, 0.0, 1.0));
  c = mix(c, vec3(1.0, 0.72, 0.16), clamp(vLuz - 1.0, 0.0, 1.0));
  gl_FragColor = vec4(c, (0.35 + clamp(vLuz, 0.0, 1.0) * 0.65) * smoothstep(0.5, 0.2, r));
}`;

export const grade: Fabrica = (ctx) => {
  const scene = new Scene();
  let asp = ctx.largura / ctx.altura;
  const cam = new OrthographicCamera(-asp, asp, 1, -1, -1, 1);
  const u = { uMouse: { value: new Vector2(9, 9) }, uTime: { value: 0 }, uClique: { value: -10 }, uOrigem: { value: new Vector2() }, uPR: { value: ctx.pr }, uClaro: { value: 0 }, uHover: { value: 0 } };
  const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, depthWrite: false });
  let pts: Points | null = null;
  const gerar = () => {
    if (pts) { scene.remove(pts); pts.geometry.dispose(); }
    const passo = 0.055, arr: number[] = [];
    for (let y = -1.05; y <= 1.05; y += passo) for (let x = -asp - 0.05; x <= asp + 0.05; x += passo) arr.push(x, y, 0);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(arr), 3));
    pts = new Points(g, mat); scene.add(pts);
  };
  gerar();
  const tema = () => { const e = ctx.escuro(); u.uClaro.value = e ? 0 : 1; mat.blending = e ? AdditiveBlending : NormalBlending; mat.needsUpdate = true; };
  tema();
  let tempo = 0;
  return {
    quadro(t) {
      tempo = t; u.uTime.value = t;
      u.uHover.value += ((ctx.ponteiro.dentro ? 1 : 0) - u.uHover.value) * 0.08;
      if (ctx.ponteiro.dentro) u.uMouse.value.lerp(new Vector2(ctx.ponteiro.x * asp, ctx.ponteiro.y), 0.25);
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { asp = w / h; cam.left = -asp; cam.right = asp; cam.updateProjectionMatrix(); gerar(); },
    clique() { u.uClique.value = tempo; u.uOrigem.value.set(ctx.ponteiro.x * asp, ctx.ponteiro.y); },
    tema,
    dispose() { pts?.geometry.dispose(); mat.dispose(); },
  };
};
