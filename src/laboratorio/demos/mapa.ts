// 2. Mapa 3D do Brasil com uma coluna por TJ (altura = pontuação; cor = selo) e brilho (bloom) opcional.
import {
  AmbientLight, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, LineBasicMaterial, LineLoop, BufferGeometry,
  Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Shape, Vector2, Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import brasil from '../../data/brasil.json';
import { descartar, type Fabrica } from '../base';
import { COR_SELO, TJS } from '../dados';

const K = 0.11;
const proj = (lon: number, lat: number) => new Vector2((lon + 52.5) * K, (lat + 15) * K);
const pct = (v: number) => (v * 100).toFixed(1).replace('.', ',') + '%';

export const mapa: Fabrica = (ctx) => {
  const scene = new Scene();
  const cam = new PerspectiveCamera(40, ctx.largura / ctx.altura, 0.1, 100);
  cam.position.set(0, 5.2, 4.6);
  const controls = new OrbitControls(cam, ctx.canvas);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
  controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.3;
  controls.autoRotate = true; controls.autoRotateSpeed = 0.6;

  const g = new Group();
  g.rotation.x = -Math.PI / 2; // mapa no chão; colunas para cima
  scene.add(g);
  const aneis = brasil as number[][][];
  const matTerra = new MeshStandardMaterial({ color: 0x1a1840, roughness: 0.85, metalness: 0.1 });
  const matLinha = new LineBasicMaterial({ color: 0x8f88ff, transparent: true, opacity: 0.6 });
  for (const anel of aneis) {
    if (anel.length < 12) continue;
    const pts = anel.map(([lo, la]) => proj(lo, la));
    const geo = new ExtrudeGeometry(new Shape(pts), { depth: 0.06, bevelEnabled: false });
    geo.translate(0, 0, -0.06);
    g.add(new Mesh(geo, matTerra));
    g.add(new LineLoop(new BufferGeometry().setFromPoints(pts.map((p) => new Vector3(p.x, p.y, 0.002))), matLinha));
  }

  const geoCol = new CylinderGeometry(0.075, 0.075, 1, 6);
  geoCol.rotateX(Math.PI / 2); geoCol.translate(0, 0, 0.5);
  let modo: 'atual' | 'expectativa' = 'atual';
  const colunas = TJS.map((tj) => {
    const cor = new Color(COR_SELO[tj.selo]);
    const m = new Mesh(geoCol, new MeshStandardMaterial({ color: cor, emissive: cor, emissiveIntensity: 0.25, roughness: 0.35, metalness: 0.3 }));
    const p = proj(tj.lon, tj.lat);
    m.position.set(p.x, p.y, 0);
    m.scale.set(1, 1, 0.001);
    m.userData = { tj, alvo: tj.atual * 1.4 };
    g.add(m);
    return m;
  });
  scene.add(new AmbientLight(0xffffff, 0.7));
  const dl = new DirectionalLight(0xffffff, 2.2); dl.position.set(3, 6, 2); scene.add(dl);

  const fundo = () => { scene.background = new Color(ctx.escuro() ? '#04061c' : '#eef0f8'); matTerra.color.set(ctx.escuro() ? 0x1a1840 : 0xd9dcf2); };
  fundo();

  let bloom = true;
  const composer = new EffectComposer(ctx.renderer);
  composer.addPass(new RenderPass(scene, cam));
  const bp = new UnrealBloomPass(new Vector2(ctx.largura, ctx.altura), 0.55, 0.45, 0.4);
  composer.addPass(bp);
  composer.addPass(new OutputPass());

  const ray = new Raycaster(), v2 = new Vector2();
  let sobre: Mesh | null = null;
  return {
    quadro(_t, dt) {
      controls.update();
      for (const c of colunas) {
        const z = c.scale.z + (c.userData.alvo - c.scale.z) * Math.min(1, dt * 3);
        c.scale.z = Math.max(0.001, z);
      }
      // seleção pelo ponteiro
      let novo: Mesh | null = null;
      if (ctx.ponteiro.dentro) {
        v2.set(ctx.ponteiro.x, ctx.ponteiro.y);
        ray.setFromCamera(v2, cam);
        novo = (ray.intersectObjects(colunas, false)[0]?.object as Mesh) ?? null;
      }
      if (novo !== sobre) {
        if (sobre) (sobre.material as MeshStandardMaterial).emissiveIntensity = 0.25;
        sobre = novo;
        if (sobre) (sobre.material as MeshStandardMaterial).emissiveIntensity = 1.2;
        controls.autoRotate = !sobre;
      }
      if (sobre) {
        const tj = sobre.userData.tj as (typeof TJS)[number];
        ctx.dica(`<b>${tj.sigla}</b> · ${tj.cidade}<br>Selo ${tj.selo} · ${modo === 'atual' ? 'Atual' : 'Expectativa'} <b>${pct(tj[modo])}</b>`, ctx.ponteiro.px, ctx.ponteiro.py);
      } else ctx.dica(null);
      // no tema claro o fundo é quase branco e o brilho estoura: renderiza sem bloom
      if (bloom && ctx.escuro()) composer.render(); else ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) {
      cam.aspect = w / h; cam.updateProjectionMatrix(); composer.setSize(w, h);
      // tela estreita (celular): afasta a câmera para o mapa inteiro caber
      cam.position.setLength(6.94 * Math.max(1, 1.35 / cam.aspect));
    },
    tema: fundo,
    acao(id) {
      if (id === 'bloom') bloom = !bloom;
      if (id === 'atual' || id === 'expectativa') { modo = id; for (const c of colunas) c.userData.alvo = c.userData.tj[modo] * 1.4; }
      if (id === 'replay') for (const c of colunas) c.scale.z = 0.001;
    },
    dispose() { controls.dispose(); composer.dispose(); descartar(scene); },
  };
};
