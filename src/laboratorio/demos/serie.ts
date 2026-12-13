// 9. Série histórica 2019–2027 de vários tribunais em fitas 3D (linha + área translúcida), com giro e seleção.
import {
  AmbientLight, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DirectionalLight, DoubleSide, GridHelper, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, TubeGeometry, Vector2, Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { descartar, type Fabrica } from '../base';
import { ANOS, serie } from '../dados';

const SIGLAS = ['TJSC', 'TJSP', 'TJMG', 'TJRJ', 'TJBA', 'TJPA'];
const CORES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'];
const X = (i: number) => -2.4 + (i / (ANOS.length - 1)) * 4.8;
const Y = (v: number) => v * 2.4 - 0.9;

export const serie3d: Fabrica = (ctx) => {
  const scene = new Scene();
  const cam = new PerspectiveCamera(38, ctx.largura / ctx.altura, 0.1, 100);
  cam.position.set(2.6, 1.9, 5.3);
  const controls = new OrbitControls(cam, ctx.canvas);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
  controls.target.set(0, 0.6, 0);
  controls.minAzimuthAngle = -1.1; controls.maxAzimuthAngle = 1.1; controls.maxPolarAngle = 1.5;
  scene.add(new AmbientLight(0xffffff, 0.8));
  const dl = new DirectionalLight(0xffffff, 1.8); dl.position.set(3, 5, 4); scene.add(dl);
  let grid: GridHelper | null = null;

  const g = new Group(); scene.add(g);
  const tubos: Mesh[] = [];
  SIGLAS.forEach((sigla, k) => {
    const vals = serie(sigla), z = -1.5 + k * 0.6;
    const pts = vals.map((v, i) => new Vector3(X(i), Y(v), z));
    const curva = new CatmullRomCurve3(pts);
    const cor = new Color(CORES[k]);
    const tubo = new Mesh(new TubeGeometry(curva, 160, 0.035, 10), new MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: 0.35, roughness: 0.3 }));
    tubo.userData = { sigla, vals, cor: CORES[k] };
    tubo.geometry.setDrawRange(0, 0);
    tubos.push(tubo); g.add(tubo);
    // área sob a curva
    const amostras = curva.getPoints(160), pos: number[] = [];
    for (let i = 0; i < amostras.length - 1; i++) {
      const a = amostras[i], b = amostras[i + 1];
      pos.push(a.x, -0.9, z, a.x, a.y, z, b.x, b.y, z, a.x, -0.9, z, b.x, b.y, z, b.x, -0.9, z);
    }
    const ga = new BufferGeometry(); ga.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    const area = new Mesh(ga, new MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.1, side: DoubleSide, depthWrite: false }));
    area.userData.area = true; ga.setDrawRange(0, 0);
    g.add(area); tubo.userData.areaMesh = area;
  });
  const tema = () => {
    if (grid) { scene.remove(grid); grid.dispose(); }
    grid = ctx.escuro() ? new GridHelper(6, 12, 0x5c5c78, 0x2a2a48) : new GridHelper(6, 12, 0xa9a9c4, 0xd6d6e6);
    grid.position.y = -0.9; scene.add(grid);
  };
  tema();

  let prog = 0;
  const ray = new Raycaster(), v2 = new Vector2();
  let sobre: Mesh | null = null;
  return {
    quadro(_t, dt) {
      controls.update();
      prog = Math.min(1, prog + dt * 0.45);
      for (const tb of tubos) {
        const idx = tb.geometry.index!.count;
        tb.geometry.setDrawRange(0, Math.floor(idx * prog / 6) * 6);
        const ga = (tb.userData.areaMesh as Mesh).geometry;
        ga.setDrawRange(0, Math.floor((ga.getAttribute('position').count / 6) * prog) * 6);
      }
      let novo: Mesh | null = null;
      if (ctx.ponteiro.dentro) { v2.set(ctx.ponteiro.x, ctx.ponteiro.y); ray.setFromCamera(v2, cam); novo = (ray.intersectObjects(tubos, false)[0]?.object as Mesh) ?? null; }
      if (novo !== sobre) {
        sobre = novo;
        for (const tb of tubos) {
          const ativo = !sobre || tb === sobre;
          (tb.material as MeshStandardMaterial).opacity = ativo ? 1 : 0.18; (tb.material as MeshStandardMaterial).transparent = !ativo;
          ((tb.userData.areaMesh as Mesh).material as MeshBasicMaterial).opacity = tb === sobre ? 0.3 : ativo ? 0.1 : 0.03;
        }
      }
      if (sobre) {
        const { sigla, vals } = sobre.userData as { sigla: string; vals: number[] };
        const ult = vals.map((v, i) => `${String(ANOS[i]).slice(2)}: ${Math.round(v * 100)}%`).slice(-4).join(' · ');
        ctx.dica(`<b>${sigla}</b><br>${ult}`, ctx.ponteiro.px, ctx.ponteiro.py);
      } else ctx.dica(null);
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); },
    tema,
    acao(id) { if (id === 'replay') prog = 0; },
    dispose() { controls.dispose(); descartar(scene); },
  };
};
