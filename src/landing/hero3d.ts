// Cena 3D da página de entrada: constelação do Brasil formada por partículas triangulares,
// as 27 capitais (sedes dos tribunais) conectadas a Brasília e os símbolos do Prêmio (diamante, ouro, prata).
import {
  AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DirectionalLight,
  EdgesGeometry, Group, LatheGeometry, LineBasicMaterial, LineLoop, LineSegments, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PointLight, Points, QuadraticBezierCurve3, Scene, ShaderMaterial, TorusGeometry, Vector2, Vector3,
  WebGLRenderer,
} from 'three';
import brasil from '../data/brasil.json';
import { CAPITAIS, dentro } from '../data/capitais';
import { sorteador, type Destaque } from './destaques';

export interface Hero { destroy: () => void }
/** `seq` muda a cada novo destaque (dois tribunais seguidos podem estar no mesmo ponto do mapa). */
export interface HeroOpts { onDestaque?: (d: Destaque, seq: number, x: number, y: number) => void }

const ESCALA = 0.105;
const proj = (lon: number, lat: number) => [(lon + 53) * ESCALA, (lat + 14.5) * ESCALA] as const;
const PALETA = ['#8052ff', '#ffb829', '#15846e', '#ffffff', '#3cc8e8', '#ff8a76', '#9887ef'].map((c) => new Color(c));

const VERT = /* glsl */ `
attribute float aSize; attribute float aPhase; attribute vec3 aColor; attribute vec3 aStart;
uniform float uTime; uniform float uPR; uniform float uIntro;
varying vec3 vColor; varying float vAlpha; varying float vRot;
void main() {
  float e = 1.0 - pow(1.0 - clamp(uIntro * (1.2 - aPhase * 0.4), 0.0, 1.0), 3.0);
  vec3 p = mix(aStart, position, e);
  p.z += sin(uTime * 0.6 + aPhase * 6.2831) * 0.035;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.55 + 0.45 * sin(uTime * 1.6 + aPhase * 40.0);
  gl_PointSize = aSize * uPR * (7.0 / -mv.z) * (0.75 + 0.25 * tw);
  vColor = aColor; vAlpha = tw * e; vRot = aPhase * 6.2831 + uTime * (aPhase - 0.5) * 0.6;
}`;
const FRAG_TRI = /* glsl */ `
varying vec3 vColor; varying float vAlpha; varying float vRot;
void main() {
  vec2 uv = gl_PointCoord * 2.0 - 1.0;
  float c = cos(vRot), s = sin(vRot);
  uv = mat2(c, -s, s, c) * uv;
  const float k = 1.7320508;
  vec2 p = uv; p.x = abs(p.x) - 0.78; p.y = p.y + 0.78 / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -1.56, 0.0);
  float d = -length(p) * sign(p.y);
  float a = smoothstep(0.06, -0.06, d);
  if (a < 0.02) discard;
  gl_FragColor = vec4(vColor, a * vAlpha);
}`;
const VERT_NO = /* glsl */ `
attribute float aIdx; uniform float uTime; uniform float uPR; uniform float uDest; uniform float uIntro;
varying float vDest; varying float vPulse;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vDest = 1.0 - step(0.5, abs(aIdx - uDest));
  vPulse = fract(uTime * 0.55 + aIdx * 0.137);
  gl_PointSize = (26.0 + vDest * 30.0) * uPR * (7.0 / -mv.z) * smoothstep(0.6, 1.0, uIntro);
}`;
const FRAG_NO = /* glsl */ `
varying float vDest; varying float vPulse;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float core = smoothstep(0.24, 0.12, r);
  float ring = smoothstep(0.05, 0.0, abs(r - (0.25 + vPulse * 0.7))) * (1.0 - vPulse);
  vec3 col = mix(vec3(1.0, 0.72, 0.16), vec3(1.0), core * 0.6);
  float a = core + ring * (0.55 + vDest * 0.45);
  if (a < 0.02) discard;
  gl_FragColor = vec4(col, a);
}`;
const VERT_ARC = /* glsl */ `
attribute float aT; attribute float aOff; varying float vT; varying float vOff;
void main() { vT = aT; vOff = aOff; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG_ARC = /* glsl */ `
uniform float uTime; uniform float uIntro; varying float vT; varying float vOff;
void main() {
  float head = fract(uTime * 0.22 + vOff);
  float pulse = smoothstep(0.14, 0.0, head - vT) * step(vT, head);
  vec3 col = mix(vec3(0.5, 0.32, 1.0), vec3(1.0, 0.72, 0.16), vT);
  gl_FragColor = vec4(col, (0.07 + pulse * 0.85) * smoothstep(0.7, 1.0, uIntro));
}`;

export function suportaWebGL2(): boolean {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

export function iniciarHero(canvas: HTMLCanvasElement, opts: HeroOpts = {}): Hero {
  const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const pr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(pr);
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, -0.6, 7.2);
  camera.lookAt(0, 0, 0);

  const mapa = new Group();
  mapa.rotation.x = -0.32;
  scene.add(mapa);
  const aneis = brasil as number[][][];
  const principal = aneis.reduce((a, b) => (b.length > a.length ? b : a));

  // ---- partículas do território ----
  const N = window.innerWidth < 700 ? 1500 : 2800, NB = 520, NS = 520;
  const total = N + NB + NS;
  const pos = new Float32Array(total * 3), start = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const size = new Float32Array(total), phase = new Float32Array(total);
  let i = 0;
  const put = (x: number, y: number, z: number, s: number, cor: Color) => {
    pos.set([x, y, z], i * 3);
    const r = 6 + Math.random() * 6, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    start.set([r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph) - 2], i * 3);
    col.set([cor.r, cor.g, cor.b], i * 3);
    size[i] = s; phase[i] = Math.random(); i++;
  };
  const pesos = [0.3, 0.16, 0.12, 0.2, 0.1, 0.06, 0.06];
  const corAleatoria = () => { let r = Math.random(); for (let k = 0; k < pesos.length; k++) { r -= pesos[k]; if (r <= 0) return PALETA[k]; } return PALETA[0]; };
  while (i < N) {
    const lon = -74 + Math.random() * 40, lat = -34 + Math.random() * 39.5;
    if (!aneis.some((a) => dentro(lon, lat, a))) continue;
    const [x, y] = proj(lon, lat);
    put(x, y, (Math.random() - 0.5) * 0.14, 3 + Math.random() * 5, corAleatoria());
  }
  // contorno
  const perim: number[][] = [];
  for (let k = 0; k < principal.length; k++) {
    const a = principal[k], b = principal[(k + 1) % principal.length];
    const seg = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2));
    for (let s = 0; s < seg; s++) perim.push([a[0] + ((b[0] - a[0]) * s) / seg, a[1] + ((b[1] - a[1]) * s) / seg]);
  }
  for (let k = 0; k < NB; k++) {
    const p = perim[Math.floor((k / NB) * perim.length)];
    const [x, y] = proj(p[0], p[1]);
    put(x, y, 0, 4 + Math.random() * 3, k % 5 === 0 ? PALETA[1] : PALETA[6]);
  }
  // poeira estelar
  for (let k = 0; k < NS; k++) {
    put((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 9, -1 - Math.random() * 5, 2 + Math.random() * 3, Math.random() < 0.7 ? PALETA[3] : PALETA[6]);
  }
  const gP = new BufferGeometry();
  gP.setAttribute('position', new BufferAttribute(pos, 3));
  gP.setAttribute('aStart', new BufferAttribute(start, 3));
  gP.setAttribute('aColor', new BufferAttribute(col, 3));
  gP.setAttribute('aSize', new BufferAttribute(size, 1));
  gP.setAttribute('aPhase', new BufferAttribute(phase, 1));
  const uni = { uTime: { value: 0 }, uPR: { value: pr }, uIntro: { value: reduzido ? 1 : 0 }, uDest: { value: -1 } };
  const mP = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG_TRI, uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending });
  mapa.add(new Points(gP, mP));

  // contorno em linha fina
  const gL = new BufferGeometry().setFromPoints(principal.map(([lo, la]) => { const [x, y] = proj(lo, la); return new Vector3(x, y, 0); }));
  const mL = new LineBasicMaterial({ color: 0x8f88ff, transparent: true, opacity: 0.22 });
  mapa.add(new LineLoop(gL, mL));

  // ---- tribunais (nós) ----
  const nos = CAPITAIS.map(([, , , lat, lon]) => { const [x, y] = proj(lon, lat); return new Vector3(x, y, 0.05); });
  const gN = new BufferGeometry().setFromPoints(nos);
  gN.setAttribute('aIdx', new BufferAttribute(new Float32Array(nos.map((_, k) => k)), 1));
  const mN = new ShaderMaterial({ vertexShader: VERT_NO, fragmentShader: FRAG_NO, uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending });
  mapa.add(new Points(gN, mN));

  // ---- arcos até Brasília (CNJ) ----
  const bsb = nos[CAPITAIS.findIndex((c) => c[1] === 'DF')];
  const arcPos: number[] = [], arcT: number[] = [], arcOff: number[] = [];
  nos.forEach((n, k) => {
    if (n === bsb) return;
    const meio = n.clone().add(bsb).multiplyScalar(0.5);
    meio.z += 0.25 + n.distanceTo(bsb) * 0.45;
    const pts = new QuadraticBezierCurve3(n, meio, bsb).getPoints(40);
    const off = (k * 0.618) % 1;
    for (let s = 0; s < pts.length - 1; s++) {
      arcPos.push(pts[s].x, pts[s].y, pts[s].z, pts[s + 1].x, pts[s + 1].y, pts[s + 1].z);
      arcT.push(s / 40, (s + 1) / 40); arcOff.push(off, off);
    }
  });
  const gA = new BufferGeometry();
  gA.setAttribute('position', new BufferAttribute(new Float32Array(arcPos), 3));
  gA.setAttribute('aT', new BufferAttribute(new Float32Array(arcT), 1));
  gA.setAttribute('aOff', new BufferAttribute(new Float32Array(arcOff), 1));
  const mA = new ShaderMaterial({ vertexShader: VERT_ARC, fragmentShader: FRAG_ARC, uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending });
  mapa.add(new LineSegments(gA, mA));

  // ---- símbolos do Prêmio ----
  scene.add(new AmbientLight(0xffffff, 0.55));
  const dl = new DirectionalLight(0xffffff, 2.2); dl.position.set(3, 4, 5); scene.add(dl);
  const pl = new PointLight(0x8052ff, 30, 12); pl.position.set(2.5, 1, 3); scene.add(pl);
  const pl2 = new PointLight(0xffb829, 10, 8); pl2.position.set(3.5, -2.2, 2.5); scene.add(pl2);

  const simbolos = new Group();
  scene.add(simbolos);
  const gD = new LatheGeometry([new Vector2(0, -0.62), new Vector2(0.5, 0.06), new Vector2(0.36, 0.24), new Vector2(0, 0.24)], 8);
  const mD = new MeshStandardMaterial({ color: 0xb8f0ff, metalness: 0.15, roughness: 0.08, flatShading: true, transparent: true, opacity: 0.88, emissive: 0x123a55 });
  const diamante = new Mesh(gD, mD);
  const eD = new LineSegments(new EdgesGeometry(gD), new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }));
  diamante.add(eD);
  const medalha = (cor: number, emis: number) => {
    const g = new Group();
    const disco = new Mesh(new CylinderGeometry(0.3, 0.3, 0.06, 48), new MeshStandardMaterial({ color: cor, metalness: 0.75, roughness: 0.28, emissive: emis }));
    disco.rotation.x = Math.PI / 2;
    const aro = new Mesh(new TorusGeometry(0.3, 0.035, 12, 48), new MeshStandardMaterial({ color: cor, metalness: 0.9, roughness: 0.2, emissive: emis }));
    const interno = new Mesh(new TorusGeometry(0.18, 0.015, 8, 40), new MeshStandardMaterial({ color: cor, metalness: 0.9, roughness: 0.25, emissive: emis }));
    interno.position.z = 0.035;
    g.add(disco, aro, interno);
    return g;
  };
  const ouro = medalha(0xffb829, 0x3a2400);
  const prata = medalha(0xe4e8f0, 0x2a2e38);
  // a prata não deve refletir a luz âmbar: ajusta a cor percebida
  prata.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m) { m.metalness = 0.55; m.roughness = 0.35; } });
  simbolos.add(diamante, ouro, prata);

  // ---- layout responsivo ----
  let largo = true;
  const layout = () => {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    largo = w / h > 1.15;
    camera.fov = largo ? 38 : 52;
    camera.updateProjectionMatrix();
    // largura visível no plano z=0, para posicionar o mapa na metade direita
    const meiaLarg = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z * camera.aspect;
    const dx = largo ? Math.min(2.3, meiaLarg * 0.42) : 0;
    if (largo) {
      mapa.position.set(dx, 0.1, 0); mapa.scale.setScalar(1.05);
      diamante.position.set(dx + 1.3, 1.45, 0.6); diamante.scale.setScalar(0.62);
      ouro.position.set(dx + 1.45, -1.25, 0.5); ouro.scale.setScalar(0.75);
      prata.position.set(dx - 1.55, -1.5, 0.5); prata.scale.setScalar(0.7);
    } else {
      // retrato: mapa compacto no topo, conteúdo abaixo
      mapa.position.set(0, 1.55, 0); mapa.scale.setScalar(0.8);
      diamante.position.set(1.6, 2.4, 0.5); diamante.scale.setScalar(0.38);
      ouro.position.set(1.72, 0.45, 0.4); ouro.scale.setScalar(0.42);
      prata.position.set(-1.72, 0.7, 0.4); prata.scale.setScalar(0.4);
    }
  };
  layout();
  window.addEventListener('resize', layout);

  // parallax
  const alvo = { x: 0, y: 0 };
  const onMove = (e: PointerEvent) => { alvo.x = (e.clientX / window.innerWidth - 0.5) * 0.35; alvo.y = (e.clientY / window.innerHeight - 0.5) * 0.25; };
  window.addEventListener('pointermove', onMove);

  // destaque de tribunais em ordem aleatória (rótulo HTML com sigla e selo)
  const proximo = sorteador();
  let destaque = proximo(), seq = 0, ultimoDest = 0;
  const v = new Vector3();
  const emitirDestaque = () => {
    if (!opts.onDestaque) return;
    v.copy(nos[destaque.no]).applyMatrix4(mapa.matrixWorld).project(camera);
    const r = canvas.getBoundingClientRect();
    opts.onDestaque(destaque, seq, r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height);
  };

  let raf = 0, t0 = performance.now(), vivo = true;
  const frame = (now: number) => {
    if (!vivo) return;
    const t = (now - t0) / 1000;
    uni.uTime.value = t;
    if (uni.uIntro.value < 1) uni.uIntro.value = Math.min(1, t / 2.6);
    mapa.rotation.y += (alvo.x * 0.6 + Math.sin(t * 0.15) * 0.08 - mapa.rotation.y) * 0.04;
    mapa.rotation.x += (-0.32 + alvo.y * 0.5 - mapa.rotation.x) * 0.04;
    diamante.rotation.y = t * 0.6; diamante.position.y += Math.sin(t * 1.1) * 0.0015;
    ouro.rotation.y = Math.sin(t * 0.7) * 0.9; ouro.position.y += Math.cos(t * 0.9) * 0.0012;
    prata.rotation.y = Math.cos(t * 0.6) * 0.9 + 0.4; prata.position.y += Math.sin(t * 0.8 + 1) * 0.0012;
    if (t > 2.6 && t - ultimoDest > 1.9) { ultimoDest = t; destaque = proximo(); seq++; uni.uDest.value = destaque.no; }
    renderer.render(scene, camera);
    if (t > 2.6) emitirDestaque();
    raf = requestAnimationFrame(frame);
  };
  const onVis = () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else if (!reduzido) raf = requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', onVis);
  if (reduzido) {
    uni.uDest.value = CAPITAIS.findIndex((c) => c[1] === 'DF');
    renderer.render(scene, camera);
  } else raf = requestAnimationFrame(frame);

  return {
    destroy() {
      vivo = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', layout);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('visibilitychange', onVis);
      scene.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as { dispose?: () => void } | { dispose?: () => void }[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose?.()); else mat?.dispose?.();
      });
      renderer.dispose();
    },
  };
}
