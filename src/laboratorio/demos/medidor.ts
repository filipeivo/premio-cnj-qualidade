// 5. Medidor "líquido" da pontuação do critério: o nível sobe até o valor, com ondas, bolhas e cor pela situação.
import { Color, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2 } from 'three';
import { VERT_TELA, type Fabrica } from '../base';

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform float uTime; uniform vec2 uRes; uniform float uNivel; uniform vec3 uCor; uniform vec3 uFundo; uniform vec2 uMouse; uniform float uAgita;
float h(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0) * 2.0;
  float R = 0.82;
  float r = length(p);
  vec3 col = uFundo; float a = 0.0;
  // nível com duas ondas e inclinação pelo cursor
  float y0 = -R + 2.0 * R * uNivel;
  float onda = sin(p.x * 6.0 + uTime * 2.2) * 0.025 + sin(p.x * 11.0 - uTime * 3.1) * 0.012;
  onda *= 1.0 + uAgita * 3.0;
  onda += uMouse.x * p.x * 0.12;
  float sup = y0 + onda;
  if (r < R) {
    a = 1.0;
    col = mix(uFundo, uCor, 0.06);
    float dentro = smoothstep(0.006, -0.006, p.y - sup);
    vec3 liq = mix(uCor * 0.55, uCor, smoothstep(-R, sup, p.y));
    // bolhas
    for (int i = 0; i < 14; i++) {
      float fi = float(i);
      float bx = (h(fi * 3.1) - 0.5) * 1.3;
      float by = -R + mod(uTime * (0.15 + h(fi) * 0.25) + h(fi * 7.3) * 2.0, 2.0 * R);
      float br = 0.012 + h(fi * 1.7) * 0.025;
      float b = smoothstep(br, br * 0.4, length(p - vec2(bx + sin(uTime + fi) * 0.03, by)));
      liq = mix(liq, vec3(1.0), b * 0.35 * step(by, sup));
    }
    col = mix(col, liq, dentro);
    // faixa de espuma na superfície
    col = mix(col, mix(uCor, vec3(1.0), 0.6), smoothstep(0.018, 0.0, abs(p.y - sup)) * 0.8);
    // reflexo do vidro
    float arco = smoothstep(0.02, 0.0, abs(r - R * 0.86)) * smoothstep(0.2, 0.8, -p.x + p.y) * 0.35;
    col += arco;
  }
  // aro
  float aro = smoothstep(0.03, 0.0, abs(r - R - 0.035));
  col = mix(col, uCor, aro * 0.9); a = max(a, aro);
  // halo
  a = max(a, smoothstep(0.35, 0.0, r - R) * 0.18 * step(R, r));
  if (r > R + 0.035) col = uCor;
  gl_FragColor = vec4(col, a);
}`;

const SITUACAO = [
  { ate: 0.5, cor: '#dc3c3d', nome: 'Crítico' },
  { ate: 0.75, cor: '#fbb315', nome: 'Atenção' },
  { ate: 1.01, cor: '#0aac23', nome: 'No alvo' },
];

export const medidor: Fabrica = (ctx) => {
  const scene = new Scene(), cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const u = {
    uTime: { value: 0 }, uRes: { value: new Vector2(ctx.largura, ctx.altura) }, uNivel: { value: 0 }, uCor: { value: new Color() },
    uFundo: { value: new Color() }, uMouse: { value: new Vector2() }, uAgita: { value: 1 },
  };
  let alvo = 0.68;
  const tema = () => u.uFundo.value.set(ctx.escuro() ? '#0c0a2b' : '#ffffff');
  tema();
  const mat = new ShaderMaterial({ vertexShader: VERT_TELA, fragmentShader: FRAG, uniforms: u, transparent: true, depthTest: false });
  const geo = new PlaneGeometry(2, 2);
  scene.add(new Mesh(geo, mat));
  const corAlvo = new Color();
  return {
    quadro(t, dt) {
      u.uTime.value = t;
      u.uNivel.value += (alvo - u.uNivel.value) * Math.min(1, dt * 1.6);
      u.uAgita.value = Math.max(0, u.uAgita.value - dt * 0.7);
      const s = SITUACAO.find((x) => u.uNivel.value < x.ate)!;
      u.uCor.value.lerp(corAlvo.set(s.cor), 0.08);
      u.uMouse.value.lerp(new Vector2(ctx.ponteiro.dentro ? ctx.ponteiro.x : 0, 0), 0.05);
      const pts = Math.round(u.uNivel.value * 120);
      ctx.legenda(`<b>${(u.uNivel.value * 100).toFixed(0)}%</b><span>${pts} de 120 pts · ${s.nome}</span>`);
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { u.uRes.value.set(w, h); },
    tema,
    acao(id) { const v = Number(id); if (!isNaN(v)) { alvo = v; u.uAgita.value = 1; } },
    dispose() { geo.dispose(); mat.dispose(); ctx.legenda(null); },
  };
};
