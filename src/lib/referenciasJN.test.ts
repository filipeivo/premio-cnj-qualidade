import { describe, expect, it } from 'vitest';
import { anosComuns, dominioY, linhasDasFaixas, linkJusticaEmDados, ticksEntre } from './referenciasJN';
import { enquadrar } from './indicador';
import type { Criterio, CriterioFaixa, CriterioIndicador } from './types';

interface RetratoJN {
  series: Record<string, Record<string, [number, number][]>>;
  ligacoes: { indicador: string; itens: string[] }[];
  indicadores: { codigo: string; mede_igual: boolean }[];
}
const retrato = Object.values(import.meta.glob<{ default: RetratoJN }>('../../supabase/data/referencias_jn.json', { eager: true }))[0].default;

const ind = (o: Partial<CriterioIndicador> = {}): CriterioIndicador => ({
  criterio_id: 'c', nome: 'IPC-Jus', unidade: '%', tipo: 'faixas', sentido: 'maior_melhor', casas_decimais: 2,
  formula: null, fonte: null, observacao: null, revisado_em: null, revisado_por: null, updated_at: '', ...o,
});
const faixa = (minimo: number | null, maximo: number | null, pontos: number, ramo: string | null = null, maximo_incluso = false): CriterioFaixa =>
  ({ id: `${minimo}-${maximo}`, criterio_id: 'c', ramo, minimo, minimo_incluso: true, maximo, maximo_incluso, pontos, ordem: 0 });
// IPC-Jus 2027 (026): 60–70 = 15, 70–80 = 30, 80–90 = 50, 90–100 = 70, ≥ 100 = 90
const ipc = {
  criterio_indicadores: ind(),
  criterio_faixas: [faixa(60, 70, 15), faixa(70, 80, 30), faixa(80, 90, 50), faixa(90, 100, 70), faixa(100, null, 90)],
} as Pick<Criterio, 'criterio_indicadores' | 'criterio_faixas'>;

describe('referências do Justiça em Números', () => {
  it('IPC-Jus: uma linha por limite inferior, com os pontos da faixa', () => {
    const l = linhasDasFaixas(ipc, 'estadual', 90, { unidade: '%', compara_faixas: true });
    expect(l.map((x) => x.valor)).toEqual([60, 70, 80, 90, 100]);
    expect(l.map((x) => x.rotulo)).toEqual(['15 pts', '30 pts', '50 pts', '70 pts', '90 pts']);
  });

  it('não desenha faixas quando o indicador não é comparável ou a unidade difere', () => {
    expect(linhasDasFaixas(ipc, 'estadual', 90, { unidade: '%', compara_faixas: false })).toEqual([]);
    expect(linhasDasFaixas(ipc, 'estadual', 90, { unidade: 'dias', compara_faixas: true })).toEqual([]);
  });

  it('menor é melhor: as linhas ficam nos limites superiores', () => {
    const tempo = { criterio_indicadores: ind({ unidade: 'dias', sentido: 'menor_melhor', casas_decimais: 0 }),
      criterio_faixas: [faixa(null, 400, 70, null, true), faixa(400, 500, 35, null, true)] };
    expect(linhasDasFaixas(tempo, 'estadual', 70, { unidade: 'dias', compara_faixas: true }).map((x) => [x.valor, x.rotulo]))
      .toEqual([[400, '70 pts'], [500, '35 pts']]);
  });

  it('teste de aceitação: TJSC no IPC-Jus 2027 (Art. 10, I) pela série gravada', () => {
    const d = retrato;
    const serie = (cod: string) => new Map<number, number>(d.series[cod].TJSC);
    const um = (v: number | undefined) => Math.round((v ?? NaN) * 10) / 10;
    const eff = serie('eff');
    expect([2025, 2024, 2023, 2022, 2021, 2020].map((a) => um(eff.get(a)))).toEqual([85.5, 79.2, 72.8, 100, 100, 100]);
    expect(um(serie('eff1').get(2025))).toBe(81.6);
    expect(um(serie('eff2').get(2025))).toBe(78.8);
    // o item 2027.PRO.10.I está ligado ao IPC-Jus pela série estável e só o IPC-Jus do tribunal mede igual
    expect(d.ligacoes.filter((l) => l.itens.includes('2027.PRO.10.I')).map((l) => l.indicador)).toEqual(['eff', 'eff1', 'eff2']);
    expect(d.indicadores.filter((i) => i.mede_igual).map((i) => i.codigo)).toEqual(['eff']);
    // 85,5% cai na faixa de 80 a 90 (50 pts)
    expect(enquadrar(ipc, 'estadual', 90, eff.get(2025))?.pontos).toBe(50);
  });

  it('eixo y em % vai até 100 quando os valores estão perto disso', () => {
    expect(dominioY([72.8, 85.5], [], '%')).toEqual([0, 100]);
    expect(dominioY([1203, 822], [{ valor: 400, rotulo: '' }], 'dias')).toEqual([0, 1203]);
    expect(dominioY([-1.07, 0.06], [], 'p.p.')).toEqual([-1.07, 0.06]);
  });

  it('eixo x comum a todos os indicadores', () => {
    expect(anosComuns([{ valores: [{ ano: 2015, valor: 1 }] }, { valores: [{ ano: 2009, valor: 1 }, { ano: 2025, valor: 1 }] }])).toEqual([2009, 2025]);
    expect(anosComuns([])).toBeNull();
  });

  it('link para o Justiça em Dados pela UF do tribunal', () => {
    expect(linkJusticaEmDados({ uf: 'SC', ramo: 'estadual' })).toBe('https://sc.justicaemdados.org');
    expect(linkJusticaEmDados({ uf: 'RS', ramo: 'federal' })).toBe('https://justicaemdados.org');
    expect(linkJusticaEmDados({ uf: null, ramo: 'superiores' })).toBe('https://justicaemdados.org');
  });

  it('ticks redondos, com negativos e o zero', () => {
    expect(ticksEntre(0, 100, 3)).toEqual([0, 50, 100]);
    expect(ticksEntre(-7.8, 3.4, 3)).toEqual([-5, 0]);
    expect(ticksEntre(-7.8, 3.4, 6)).toEqual([-6, -4, -2, 0, 2]);
  });
});
