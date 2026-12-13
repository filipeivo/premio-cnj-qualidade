// 3. Selo do Prêmio em 3D com material físico (metal, reflexos de ambiente e gema com refração).
import {
  CanvasTexture, CircleGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, Scene, Shape, SRGBColorSpace, TorusGeometry, Vector2, BoxGeometry,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { descartar, type Fabrica } from '../base';

type Tipo = 'ouro' | 'prata' | 'diamante' | 'excelencia';
const METAL: Record<Tipo, { cor: number; rugo: number; texto: string; fita: [string, string] }> = {
  ouro: { cor: 0xffc23d, rugo: 0.22, texto: 'OURO', fita: ['#5b52f0', '#ffb829'] },
  prata: { cor: 0xdfe3ec, rugo: 0.18, texto: 'PRATA', fita: ['#5b52f0', '#c9ccd6'] },
  diamante: { cor: 0xcfe9f5, rugo: 0.12, texto: 'DIAMANTE', fita: ['#1757ac', '#3cc8e8'] },
  excelencia: { cor: 0xc9b8ff, rugo: 0.15, texto: 'EXCELÊNCIA', fita: ['#6a4ce2', '#ff8a76'] },
};

function estrela(r1: number, r2: number, n = 5) {
  const s = new Shape();
  for (let i = 0; i <= n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i) s.lineTo(x, y); else s.moveTo(x, y);
  }
  return s;
}

function texturaFace(texto: string) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.translate(256, 256);
  g.fillStyle = 'rgba(40,24,0,0.55)';
  g.font = '600 34px "Inter Variable", Inter, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const frase = `PRÊMIO CNJ DE QUALIDADE · SELO ${texto} · `;
  const passo = (Math.PI * 2) / frase.length;
  for (let i = 0; i < frase.length; i++) {
    g.save(); g.rotate(i * passo); g.translate(0, -200); g.fillText(frase[i], 0, 0); g.restore();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export const selo: Fabrica = (ctx) => {
  const scene = new Scene();
  const pmrem = new PMREMGenerator(ctx.renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const cam = new PerspectiveCamera(35, ctx.largura / ctx.altura, 0.1, 50);
  cam.position.set(0, 0.15, 5.2);

  const raiz = new Group(); scene.add(raiz);
  let tipo: Tipo = 'ouro';
  let medalha = new Group();
  const montarMedalha = () => {
    raiz.remove(medalha); descartar(medalha);
    medalha = new Group();
    const m = METAL[tipo];
    const metal = new MeshStandardMaterial({ color: m.cor, metalness: 1, roughness: m.rugo, envMapIntensity: 1.2 });
    const disco = new Mesh(new CylinderGeometry(1, 1, 0.14, 96), metal); disco.rotation.x = Math.PI / 2;
    const aro = new Mesh(new TorusGeometry(1, 0.07, 24, 120), metal);
    const aroIn = new Mesh(new TorusGeometry(0.62, 0.025, 16, 100), metal); aroIn.position.z = 0.075;
    const face = new Mesh(new CircleGeometry(0.98, 96), new MeshStandardMaterial({ map: texturaFace(m.texto), transparent: true, metalness: 0.6, roughness: 0.4 }));
    face.position.z = 0.0715;
    const verso = face.clone(); verso.rotation.y = Math.PI; verso.position.z = -0.0715;
    medalha.add(disco, aro, aroIn, face, verso);
    if (tipo === 'diamante' || tipo === 'excelencia') {
      // gema com refração no centro
      const gema = new MeshPhysicalMaterial({
        color: tipo === 'diamante' ? 0xbfefff : 0xd2c2ff, metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.6, ior: 2.2,
        iridescence: 0.6, clearcoat: 1, side: DoubleSide,
      });
      const geo = tipo === 'diamante'
        ? new LatheGeometry([new Vector2(0, -0.5), new Vector2(0.48, 0.05), new Vector2(0.34, 0.22), new Vector2(0, 0.22)], 8)
        : new ExtrudeGeometry(estrela(0.5, 0.22), { depth: 0.18, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2 });
      const g = new Mesh(geo, gema);
      if (tipo === 'diamante') { g.rotation.x = Math.PI / 2; g.position.z = 0.32; } else g.position.z = 0.02;
      medalha.add(g);
    } else {
      const est = new Mesh(new ExtrudeGeometry(estrela(0.45, 0.19), { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 3 }), metal);
      est.position.z = 0.05;
      medalha.add(est);
    }
    // fita
    const [c1, c2] = m.fita;
    const fitaMat = (c: string) => new MeshStandardMaterial({ color: new Color(c), roughness: 0.55, metalness: 0.05 });
    const f1 = new Mesh(new BoxGeometry(0.38, 1.3, 0.03), fitaMat(c1)); f1.position.set(-0.22, 1.55, -0.05); f1.rotation.z = -0.32;
    const f2 = new Mesh(new BoxGeometry(0.38, 1.3, 0.03), fitaMat(c2)); f2.position.set(0.22, 1.55, -0.06); f2.rotation.z = 0.32;
    medalha.add(f1, f2);
    medalha.position.y = -0.35;
    raiz.add(medalha);
  };
  montarMedalha();

  // arrastar para girar, com inércia
  let vel = 0.6, arrastando = false, ultX = 0;
  const down = (e: PointerEvent) => { arrastando = true; ultX = e.clientX; ctx.canvas.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { if (!arrastando) return; vel = (e.clientX - ultX) * 0.6; raiz.rotation.y += (e.clientX - ultX) * 0.012; ultX = e.clientX; };
  const up = () => { arrastando = false; };
  ctx.canvas.addEventListener('pointerdown', down);
  ctx.canvas.addEventListener('pointermove', move);
  ctx.canvas.addEventListener('pointerup', up);
  ctx.canvas.style.cursor = 'grab';

  return {
    quadro(t, dt) {
      if (!arrastando) { vel += (0.6 - vel) * dt * 0.8; raiz.rotation.y += vel * dt; }
      raiz.rotation.x = Math.sin(t * 0.7) * 0.08;
      raiz.position.y = Math.sin(t * 1.2) * 0.05;
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); },
    acao(id) { if (id in METAL) { tipo = id as Tipo; montarMedalha(); vel = 6; } },
    dispose() {
      ctx.canvas.removeEventListener('pointerdown', down);
      ctx.canvas.removeEventListener('pointermove', move);
      ctx.canvas.removeEventListener('pointerup', up);
      descartar(scene); env.dispose(); pmrem.dispose();
    },
  };
};
