// 10. Estrutura do certame como constelação: eixos → requisitos → itens, cor pela situação do item, giro e seleção.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, LineBasicMaterial, LineSegments, NormalBlending, PerspectiveCamera,
  Points, Raycaster, Scene, ShaderMaterial, Vector2, Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { semente, type Fabrica } from '../base';

const EIXOS = ['Governança', 'Produtividade', 'Transparência', 'Dados e Tecnologia'];
const SIT = [['No alvo', '#0aac23'], ['Atenção', '#fbb315'], ['Crítico', '#dc3c3d'], ['Não iniciado', '#8f8fa3']] as const;
const ROM = ['I', 'II', 'III', 'IV', 'V'];

interface No { nome: string; nivel: 0 | 1 | 2; pai: number; p: Vector3; v: Vector3; cor: string; sit?: string }

const VERT = /* glsl */ `
attribute float aTam; attribute vec3 aCor; attribute float aIdx; uniform float uPR; uniform float uSel; uniform float uTime;
varying vec3 vCor; varying float vSel;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vSel = 1.0 - step(0.5, abs(aIdx - uSel));
  gl_PointSize = aTam * uPR * (8.0 / -mv.z) * (1.0 + vSel * 0.6 + 0.08 * sin(uTime * 2.0 + aIdx));
  vCor = aCor;
}`;
const FRAG = /* glsl */ `
varying vec3 vCor; varying float vSel;
void main(){
  float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
  float core = smoothstep(0.5, 0.3, r), halo = smoothstep(1.0, 0.3, r) * 0.45;
  vec3 c = mix(vCor, vec3(1.0), core * 0.35 + vSel * 0.3);
  gl_FragColor = vec4(c, core + halo);
}`;

export const grafo: Fabrica = (ctx) => {
  const scene = new Scene();
  const cam = new PerspectiveCamera(45, ctx.largura / ctx.altura, 0.1, 100);
  cam.position.set(0, 0, 9);
  const controls = new OrbitControls(cam, ctx.canvas);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true; controls.autoRotate = true; controls.autoRotateSpeed = 0.8;

  // estrutura ilustrativa
  const r = semente(7);
  const nos: No[] = [];
  const cores = ['#8f88ff', '#338ced', '#ffb829', '#3cc8e8'];
  const rv = () => new Vector3(r() - 0.5, r() - 0.5, r() - 0.5);
  EIXOS.forEach((e, ei) => {
    const ie = nos.push({ nome: `Eixo <b>${e}</b>`, nivel: 0, pai: -1, p: rv().multiplyScalar(4), v: new Vector3(), cor: cores[ei] }) - 1;
    const nreq = 3 + Math.floor(r() * 2);
    for (let q = 0; q < nreq; q++) {
      const iq = nos.push({ nome: `${e} · Requisito <b>${ROM[q]}</b>`, nivel: 1, pai: ie, p: nos[ie].p.clone().add(rv()), v: new Vector3(), cor: cores[ei] }) - 1;
      const nit = 2 + Math.floor(r() * 4);
      for (let i = 0; i < nit; i++) {
        const s = SIT[Math.min(3, Math.floor(r() * r() * 4.2))];
        nos.push({ nome: `Item <b>${ei + 1}.${ROM[q]}.${String.fromCharCode(97 + i)}</b>`, nivel: 2, pai: iq, p: nos[iq].p.clone().add(rv()), v: new Vector3(), cor: s[1], sit: s[0] });
      }
    }
  });
  // layout por forças (feito uma vez, ~6 ms)
  const L = [0, 1.7, 0.9];
  const tmp = new Vector3();
  for (let it = 0; it < 260; it++) {
    for (let a = 0; a < nos.length; a++) for (let b = a + 1; b < nos.length; b++) {
      tmp.subVectors(nos[a].p, nos[b].p); const d2 = Math.max(0.05, tmp.lengthSq());
      tmp.multiplyScalar(0.006 / d2); nos[a].v.add(tmp); nos[b].v.sub(tmp);
    }
    for (const n of nos) {
      if (n.pai >= 0) {
        const p = nos[n.pai]; tmp.subVectors(p.p, n.p); const d = tmp.length();
        tmp.multiplyScalar((d - L[n.nivel]) * 0.05 / Math.max(d, 1e-3)); n.v.add(tmp); p.v.sub(tmp.multiplyScalar(0.5));
      }
      n.v.addScaledVector(n.p, n.nivel === 0 ? -0.01 : -0.002);
    }
    for (const n of nos) { n.p.add(n.v); n.v.multiplyScalar(0.6); }
  }
  const c = new Vector3(); nos.forEach((n) => c.add(n.p)); c.divideScalar(nos.length); nos.forEach((n) => n.p.sub(c));
  const raio = Math.max(...nos.map((n) => n.p.length())); nos.forEach((n) => n.p.multiplyScalar(3.3 / raio));

  const pos = new Float32Array(nos.length * 3), cor = new Float32Array(nos.length * 3), tam = new Float32Array(nos.length), idx = new Float32Array(nos.length);
  const col = new Color();
  nos.forEach((n, i) => { pos.set([n.p.x, n.p.y, n.p.z], i * 3); col.set(n.cor); cor.set([col.r, col.g, col.b], i * 3); tam[i] = [42, 26, 16][n.nivel]; idx[i] = i; });
  const gp = new BufferGeometry();
  gp.setAttribute('position', new BufferAttribute(pos, 3)); gp.setAttribute('aCor', new BufferAttribute(cor, 3));
  gp.setAttribute('aTam', new BufferAttribute(tam, 1)); gp.setAttribute('aIdx', new BufferAttribute(idx, 1));
  const u = { uPR: { value: ctx.pr }, uSel: { value: -1 }, uTime: { value: 0 } };
  const mp = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: u, transparent: true, depthWrite: false });
  const pts = new Points(gp, mp); scene.add(pts);
  const lin: number[] = [];
  nos.forEach((n) => { if (n.pai >= 0) { const p = nos[n.pai].p; lin.push(n.p.x, n.p.y, n.p.z, p.x, p.y, p.z); } });
  const gl = new BufferGeometry(); gl.setAttribute('position', new BufferAttribute(new Float32Array(lin), 3));
  const ml = new LineBasicMaterial({ color: 0x8f88ff, transparent: true, opacity: 0.35 });
  scene.add(new LineSegments(gl, ml));
  const tema = () => {
    const e = ctx.escuro(); mp.blending = e ? AdditiveBlending : NormalBlending; mp.needsUpdate = true;
    ml.color.set(e ? 0x8f88ff : 0x5b52f0); ml.opacity = e ? 0.35 : 0.3;
  };
  tema();

  const ray = new Raycaster(); ray.params.Points = { threshold: 0.18 };
  const v2 = new Vector2();
  return {
    quadro(t) {
      u.uTime.value = t;
      controls.update();
      let sel = -1;
      if (ctx.ponteiro.dentro) { v2.set(ctx.ponteiro.x, ctx.ponteiro.y); ray.setFromCamera(v2, cam); sel = ray.intersectObject(pts)[0]?.index ?? -1; }
      u.uSel.value = sel;
      controls.autoRotate = sel < 0;
      if (sel >= 0) { const n = nos[sel]; ctx.dica(n.nome + (n.sit ? `<br>${n.sit}` : ''), ctx.ponteiro.px, ctx.ponteiro.py); } else ctx.dica(null);
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); },
    tema,
    dispose() { controls.dispose(); gp.dispose(); mp.dispose(); gl.dispose(); ml.dispose(); },
  };
};
