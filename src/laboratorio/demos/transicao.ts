// 8. Transição entre páginas com shader (dissolução por ruído com borda luminosa ou varredura em ondas).
import { CanvasTexture, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, Vector2 } from 'three';
import { NOISE_GLSL, VERT_TELA, type Fabrica } from '../base';

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform sampler2D uA; uniform sampler2D uB; uniform float uProg; uniform float uModo; uniform vec2 uRes;
${NOISE_GLSL}
void main(){
  vec2 p = vUv * vec2(uRes.x / uRes.y, 1.0);
  float n = fbm(p * 3.0) * 0.5 + 0.5;
  float limiar;
  if (uModo < 0.5) limiar = n;                                   // dissolver
  else limiar = (vUv.x * 0.75 + (1.0 - vUv.y) * 0.25) + (n - 0.5) * 0.25; // varredura
  float e = uProg * 1.3 - 0.15;
  float m = smoothstep(e - 0.02, e + 0.02, limiar);
  float borda = smoothstep(0.06, 0.0, abs(limiar - e));
  vec2 desl = vec2(borda * 0.012, 0.0);
  vec4 a = texture2D(uA, vUv + desl), b = texture2D(uB, vUv - desl);
  vec4 c = mix(b, a, m);
  c.rgb += borda * mix(vec3(0.5, 0.32, 1.0), vec3(1.0, 0.72, 0.16), n) * 1.2 * step(0.001, uProg) * step(uProg, 0.999);
  gl_FragColor = c;
}`;

function tela(tipo: 'painel' | 'criterio', w: number, h: number, escuro: boolean) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const bg = escuro ? '#04061c' : '#f7f7f8', sup = escuro ? '#0c0a2b' : '#ffffff', borda = escuro ? '#292a4d' : 'rgba(91,82,240,.25)';
  const txt = escuro ? '#ffffff' : '#0a0a0a', txt2 = escuro ? '#a5a5b0' : '#5c5c5c';
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const s = w / 800;
  g.fillStyle = escuro ? '#0c0a2b' : 'rgba(91,82,240,.08)'; g.fillRect(0, 0, 150 * s, h);
  g.fillStyle = txt2;
  for (let i = 0; i < 7; i++) { g.globalAlpha = i === (tipo === 'painel' ? 0 : 1) ? 1 : 0.45; g.fillRect(20 * s, (70 + i * 34) * s, 100 * s, 10 * s); }
  g.globalAlpha = 1;
  const card = (x: number, y: number, cw: number, ch: number) => {
    g.fillStyle = sup; g.strokeStyle = borda; g.lineWidth = 1.5 * s;
    g.beginPath(); g.roundRect(x * s, y * s, cw * s, ch * s, 12 * s); g.fill(); g.stroke();
  };
  g.fillStyle = txt; g.font = `600 ${26 * s}px "Inter Variable", Inter, sans-serif`;
  if (tipo === 'painel') {
    g.fillText('Painel do tribunal', 180 * s, 60 * s);
    const kp = ['82,4%', '91,0%', '37/42', '5'], cores = ['#338ced', '#0aac23', '#8f88ff', '#ffb829'];
    kp.forEach((k, i) => {
      card(180 + i * 150, 90, 135, 90);
      g.fillStyle = txt2; g.font = `${12 * s}px Inter, sans-serif`; g.fillText(['Pontuação', 'Expectativa', 'Validados', 'Pendências'][i], (195 + i * 150) * s, 118 * s);
      g.fillStyle = cores[i]; g.font = `700 ${28 * s}px Inter, sans-serif`; g.fillText(k, (195 + i * 150) * s, 160 * s);
    });
    card(180, 200, 585, 280);
    for (let i = 0; i < 12; i++) {
      const hh = (60 + Math.abs(Math.sin(i * 1.7)) * 160) * s;
      g.fillStyle = i % 3 ? '#338ced' : '#8f88ff'; g.fillRect((205 + i * 46) * s, 460 * s - hh, 28 * s, hh);
    }
  } else {
    g.fillText('2027.1.II · Plano de logística sustentável', 180 * s, 60 * s);
    card(180, 90, 280, 180);
    g.strokeStyle = '#0aac23'; g.lineWidth = 16 * s; g.beginPath(); g.arc(320 * s, 180 * s, 60 * s, -Math.PI / 2, Math.PI * 1.1); g.stroke();
    card(480, 90, 285, 180);
    g.strokeStyle = '#ffb829'; g.lineWidth = 3 * s; g.beginPath();
    for (let i = 0; i < 9; i++) { const x = (500 + i * 30) * s, y = (240 - i * 14 - Math.sin(i) * 10) * s; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    card(180, 290, 585, 190);
    for (let i = 0; i < 5; i++) {
      g.fillStyle = txt2; g.fillRect(200 * s, (320 + i * 32) * s, 260 * s, 9 * s);
      g.fillStyle = ['#0aac23', '#0aac23', '#fbb315', '#0aac23', '#dc3c3d'][i]; g.beginPath(); g.arc(720 * s, (324 + i * 32) * s, 7 * s, 0, 7); g.fill();
    }
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

export const transicao: Fabrica = (ctx) => {
  const scene = new Scene(), cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const W = 1024, H = 640;
  let texA = tela('painel', W, H, ctx.escuro()), texB = tela('criterio', W, H, ctx.escuro());
  const u = { uA: { value: texA }, uB: { value: texB }, uProg: { value: 0 }, uModo: { value: 0 }, uRes: { value: new Vector2(ctx.largura, ctx.altura) } };
  const mat = new ShaderMaterial({ vertexShader: VERT_TELA, fragmentShader: FRAG, uniforms: u });
  const geo = new PlaneGeometry(2, 2);
  scene.add(new Mesh(geo, mat));
  let alvo = 0, espera = 1.2;
  const tema = () => {
    texA.dispose(); texB.dispose();
    texA = tela('painel', W, H, ctx.escuro()); texB = tela('criterio', W, H, ctx.escuro());
    u.uA.value = texA; u.uB.value = texB;
  };
  return {
    quadro(_t, dt) {
      // troca sozinha a cada poucos segundos
      espera -= dt;
      if (espera < 0) { alvo = alvo ? 0 : 1; espera = 3.2; }
      const d = alvo - u.uProg.value;
      u.uProg.value += Math.sign(d) * Math.min(Math.abs(d), dt * 0.9);
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { u.uRes.value.set(w, h); },
    tema,
    acao(id) {
      if (id === 'dissolver') u.uModo.value = 0;
      if (id === 'varredura') u.uModo.value = 1;
      if (id === 'trocar') { alvo = alvo ? 0 : 1; espera = 4; }
    },
    dispose() { geo.dispose(); mat.dispose(); texA.dispose(); texB.dispose(); },
  };
};
