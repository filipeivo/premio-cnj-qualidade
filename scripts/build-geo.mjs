// Gera src/data/brasil.json (contorno simplificado do Brasil) a partir do world-atlas (Natural Earth 1:50m).
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-50m.json', import.meta.url)));
const br = feature(topo, topo.objects.countries).features.find((f) => f.id === '076');
if (!br) throw new Error('Brasil não encontrado');

// Douglas-Peucker simples para reduzir pontos
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const sq = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
  const segDist = (p, a, b) => {
    const l = sq(a, b);
    if (!l) return sq(p, a);
    let t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l;
    t = Math.max(0, Math.min(1, t));
    return sq(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  };
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let max = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = segDist(pts[i], pts[s], pts[e]);
      if (d > max) { max = d; idx = i; }
    }
    if (max > tol * tol) { keep[idx] = 1; stack.push([s, idx], [idx, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const polys = br.geometry.type === 'MultiPolygon' ? br.geometry.coordinates : [br.geometry.coordinates];
const rings = polys
  .map((p) => p[0])
  .filter((r) => r.length > 30) // descarta ilhotas
  .map((r) => simplify(r, 0.12).map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]));
writeFileSync(new URL('../src/data/brasil.json', import.meta.url), JSON.stringify(rings));
console.log('anéis:', rings.length, 'pontos:', rings.reduce((a, r) => a + r.length, 0));
