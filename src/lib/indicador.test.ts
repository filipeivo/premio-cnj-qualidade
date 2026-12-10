import { describe, expect, it } from 'vitest';
import { arredondar, enquadrar, faixasDoRamo, indicadorCalcula } from './indicador';
import type { Criterio, CriterioFaixa, CriterioIndicador } from './types';

const faixa = (f: Partial<CriterioFaixa>): CriterioFaixa =>
  ({ id: 'f', criterio_id: 'c', ramo: null, minimo: null, minimo_incluso: true, maximo: null, maximo_incluso: true, pontos: null, ordem: 0, ...f }) as CriterioFaixa;
const ind = (i: Partial<CriterioIndicador>): CriterioIndicador =>
  ({ criterio_id: 'c', nome: 'Indicador', unidade: '%', tipo: 'faixas', sentido: 'maior_melhor', casas_decimais: 2, ...i }) as CriterioIndicador;
const crit = (i: Partial<CriterioIndicador> | null, fs: Partial<CriterioFaixa>[]) =>
  ({ criterio_indicadores: i ? ind(i) : null, criterio_faixas: fs.map(faixa) }) as Pick<Criterio, 'criterio_indicadores' | 'criterio_faixas'>;

describe('arredondar (como o numeric do Postgres)', () => {
  it('meio para longe do zero', () => {
    expect(arredondar(2.345, 2)).toBe(2.35);
    expect(arredondar(-2.345, 2)).toBe(-2.35);
    expect(arredondar(97.344999, 2)).toBe(97.34);
  });
});

describe('faixas e enquadramento', () => {
  const c = crit({}, [
    { ramo: null, minimo: 90, pontos: 10, ordem: 1 },
    { ramo: null, minimo: 80, maximo: 90, maximo_incluso: false, pontos: 5, ordem: 2 },
    { ramo: 'federal', minimo: 50, pontos: null, ordem: 1 },
  ]);

  it('faixas do ramo têm prioridade; sem elas valem as gerais', () => {
    expect(faixasDoRamo(c, 'federal')).toHaveLength(1);
    expect(faixasDoRamo(c, 'estadual')).toHaveLength(2);
  });

  it('limites incluídos e excluídos', () => {
    expect(enquadrar(c, 'estadual', 10, 90)?.pontos).toBe(10);     // 90 está na faixa "90 ou mais"
    expect(enquadrar(c, 'estadual', 10, 89.99)?.pontos).toBe(5);   // abaixo de 90 (excluído)
    expect(enquadrar(c, 'estadual', 10, 79.99)?.pontos).toBe(0);   // fora de todas as faixas
  });

  it('faixa sem pontos vale o máximo do item; pontos nunca passam do máximo', () => {
    expect(enquadrar(c, 'federal', 8, 70)?.pontos).toBe(8);
    expect(enquadrar(c, 'estadual', 6, 95)?.pontos).toBe(6);
  });

  it('próxima faixa e quanto falta', () => {
    const e = enquadrar(c, 'estadual', 10, 85);
    expect(e?.pontos).toBe(5);
    expect(e?.proxima?.pontos).toBe(10);
    expect(e?.proxima?.delta).toBe(5);
  });

  it('indicador manual ou sem faixas não calcula', () => {
    expect(indicadorCalcula(crit({ tipo: 'manual' }, [{ minimo: 1 }]))).toBe(false);
    expect(indicadorCalcula(crit({}, []))).toBe(false);
    expect(enquadrar(crit({ tipo: 'manual' }, [{ minimo: 1 }]), 'estadual', 10, 5)).toBeNull();
    expect(enquadrar(c, 'estadual', null, 95)).toBeNull();
  });

  it('sim/não: 1 atende, 0 não', () => {
    const s = crit({ tipo: 'sim_nao', casas_decimais: 0 }, [{ minimo: 1, maximo: 1, pontos: null }]);
    expect(enquadrar(s, 'estadual', 20, 1)?.pontos).toBe(20);
    expect(enquadrar(s, 'estadual', 20, 0)?.pontos).toBe(0);
  });
});
