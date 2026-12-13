// 6. Celebração com confete (InstancedMesh: 1 chamada de desenho para 700 peças) ao validar critério ou bater a meta.
import { Color, DoubleSide, DynamicDrawUsage, InstancedMesh, MeshBasicMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Scene, Vector3 } from 'three';
import type { Fabrica } from '../base';

const N = 700;
const CORES = ['#8052ff', '#ffb829', '#3cc8e8', '#ff8a76', '#0aac23', '#ffffff', '#9887ef'];

export const confete: Fabrica = (ctx) => {
  const scene = new Scene();
  const cam = new PerspectiveCamera(50, ctx.largura / ctx.altura, 0.1, 100);
  cam.position.z = 10;
  const geo = new PlaneGeometry(0.16, 0.09);
  const mat = new MeshBasicMaterial({ side: DoubleSide });
  const im = new InstancedMesh(geo, mat, N);
  im.instanceMatrix.setUsage(DynamicDrawUsage);
  const cor = new Color();
  for (let i = 0; i < N; i++) im.setColorAt(i, cor.set(CORES[i % CORES.length]));
  scene.add(im);
  const pos = Array.from({ length: N }, () => new Vector3(0, -99, 0));
  const vel = Array.from({ length: N }, () => new Vector3());
  const rot = Array.from({ length: N }, () => new Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6));
  const giro = Array.from({ length: N }, () => new Vector3(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4));
  const o = new Object3D();
  let prox = 0;

  const mundo = (px: number, py: number) => {
    const v = new Vector3((px / ctx.largura) * 2 - 1, -(py / ctx.altura) * 2 + 1, 0.5).unproject(cam);
    const d = v.sub(cam.position).normalize();
    return cam.position.clone().add(d.multiplyScalar(-cam.position.z / d.z));
  };
  const explodir = (origem: Vector3, n: number, forca = 1, cone = false) => {
    for (let k = 0; k < n; k++) {
      const i = prox++ % N;
      pos[i].copy(origem);
      const a = cone ? Math.PI / 2 + (Math.random() - 0.5) * 1.1 : Math.random() * Math.PI * 2;
      const s = (4 + Math.random() * 7) * forca;
      vel[i].set(Math.cos(a) * s, Math.sin(a) * s + (cone ? 3 : 2), (Math.random() - 0.5) * 4);
    }
  };
  // primeira celebração ao aparecer
  explodir(new Vector3(0, -3.5, 0), 260, 1.1, true);
  let proxRajada = 2.4;

  return {
    quadro(t, dt) {
      if (t > proxRajada) { proxRajada = t + 2.6; const lado = Math.random() < 0.5 ? -1 : 1; explodir(new Vector3(lado * (2 + Math.random() * 3), -3.5, 0), 200, 1.05, true); }
      for (let i = 0; i < N; i++) {
        const p = pos[i], v = vel[i];
        if (p.y < -30) { o.position.set(0, -99, 0); o.scale.setScalar(0); }
        else {
          v.y -= 9.8 * dt * 0.9;
          v.multiplyScalar(1 - dt * 1.6);          // arrasto do ar
          v.x += Math.sin(t * 3 + i) * dt * 2;    // tremulação
          p.addScaledVector(v, dt);
          rot[i].addScaledVector(giro[i], dt);
          o.position.copy(p); o.rotation.set(rot[i].x, rot[i].y, rot[i].z); o.scale.setScalar(1);
        }
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      ctx.renderer.render(scene, cam);
    },
    redimensionar(w, h) { cam.aspect = w / h; cam.updateProjectionMatrix(); },
    clique(x, y) { explodir(mundo(x, y), 120, 0.8); },
    acao(id) {
      if (id === 'validar') explodir(new Vector3(0, -3.5, 0), 320, 1.15, true);
      if (id === 'laterais') { explodir(new Vector3(-6, -3.5, 0), 180, 1.1, true); explodir(new Vector3(6, -3.5, 0), 180, 1.1, true); }
    },
    dispose() { geo.dispose(); mat.dispose(); im.dispose(); },
  };
};
