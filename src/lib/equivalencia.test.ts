import { describe, expect, it } from 'vitest';
import { calcular } from './score';
import type { Estrutura, Painel } from './types';

/**
 * D10 · O mesmo resultado no app (score.ts) e no banco (resultados_publicos), sobre os mesmos dados.
 * A fixture é gerada pelo banco de teste (supabase/tests/equivalencia.sql, rodado por supabase/tests/rodar.sh e pelo CI);
 * sem ela, o teste é pulado.
 */
const arquivos = import.meta.glob<{ default: Fixture }>('../../supabase/tests/fixtures/equivalencia*.json', { eager: true });
const fixtures = Object.values(arquivos).map((a) => a.default);

interface Linha { maximo: number; atual: number; expectativa: number; eixos: { eixo_id: string | null; maximo: number; atual: number; expectativa: number }[]; serie: { mes: string; atual: number }[] }
interface Fixture { tribunal: { id: string; ramo: string; sigla: string; porte: string | null }; estrutura: Estrutura; painel: Painel; publico: Linha }

const n = (v: unknown) => Number(v);

describe.skipIf(!fixtures.length)('pontuação: app (score.ts) = banco (resultados_publicos)', () => {
  it.each(fixtures.map((f) => [f.tribunal.sigla, f] as const))('total, eixos e série mensal do %s no certame 2027', (_sigla, f) => {
    const r = calcular(f.estrutura, f.tribunal, f.painel);
    expect(r.criterios.length).toBeGreaterThan(50);
    expect(r.total.max).toBeCloseTo(n(f.publico.maximo), 2);
    expect(r.total.atual).toBeCloseTo(n(f.publico.atual), 2);
    expect(r.total.expectativa).toBeCloseTo(n(f.publico.expectativa), 2);
    for (const e of f.publico.eixos) {
      const app = r.eixos.find((x) => (x.eixo?.id ?? null) === e.eixo_id);
      expect(app, `eixo ${e.eixo_id}`).toBeTruthy();
      expect(app!.max).toBeCloseTo(n(e.maximo), 2);
      expect(app!.atual).toBeCloseTo(n(e.atual), 2);
      expect(app!.expectativa).toBeCloseTo(n(e.expectativa), 2);
    }
    expect(r.serie.map((s) => s.mes)).toEqual(f.publico.serie.map((s) => s.mes.slice(0, 10)));
    r.serie.forEach((s, i) => expect(s.atual).toBeCloseTo(n(f.publico.serie[i].atual), 2));
  });
});
