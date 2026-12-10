import { describe, expect, it } from 'vitest';
import { calcular, maxCriterio, seloPara } from './score';
import type { Criterio, Estrutura, Painel, Selo } from './types';

// certame encerrado (a série não depende da data em que o teste roda)
const certame = { id: 'c', ano: 2024, nome: 'Teste', data_inicio: '2024-01-01', data_fim: '2024-03-31', ativo: false };
const crit = (id: string, extra: Partial<Criterio> & { maximos?: Record<string, number> } = {}): Criterio => {
  const { maximos = { estadual: 10 }, ...resto } = extra;
  return {
    id, certame_id: 'c', eixo_id: 'e1', subpremio_id: null, requisito_id: null, codigo: id, titulo: id, descricao: null, regras: null,
    temporalidade: 'anual', unidade_medida: 'pontos', preenchimento: 'manual', ordem: 0, ativo: true,
    criterio_ramos: Object.entries(maximos).map(([ramo, pontuacao_maxima]) => ({ criterio_id: id, ramo, pontuacao_maxima })),
    criterio_tribunais: [], ...resto,
  } as Criterio;
};
const estrutura = (criterios: Criterio[], extra: Partial<Estrutura> = {}): Estrutura => ({
  certame, eixos: [{ id: 'e1', certame_id: 'c', nome: 'Governança', ordem: 1 }], selos: [], selo_faixas: [], subpremios: [],
  requisitos: [], criterios, ...extra,
} as unknown as Estrutura);
const med = (criterio_id: string, competencia: string, pontuacao: number, expectativa_final: number | null = null) =>
  ({ criterio_id, competencia, pontuacao, expectativa_final });

describe('máximo do item para o tribunal', () => {
  const c = crit('a', { maximos: { estadual: 10, superiores: 6 }, criterio_tribunais: [
    { criterio_id: 'a', tribunal_id: 'stj', pontuacao_maxima: 4, motivo: null },
    { criterio_id: 'a', tribunal_id: 'tse', pontuacao_maxima: null, motivo: 'não se aplica' }] } as never);
  it('exceção do tribunal (pelo id) prevalece sobre o ramo; exceção vazia = não se aplica', () => {
    expect(maxCriterio(c, { ramo: 'estadual', id: 'tjsc', sigla: 'TJSC' })).toBe(10);
    expect(maxCriterio(c, { ramo: 'superiores', id: 'stj', sigla: 'STJ' })).toBe(4);
    expect(maxCriterio(c, { ramo: 'superiores', id: 'tse', sigla: 'TSE' })).toBeNull();
    expect(maxCriterio(c, { ramo: 'superiores', id: 'tst', sigla: 'TST' })).toBe(6);
    expect(maxCriterio(c, { ramo: 'trabalho', id: 'trt1', sigla: 'TRT1' })).toBeNull();
  });
  it('banco ainda sem a 032: exceção pela sigla', () => {
    const antigo = crit('b', { maximos: { superiores: 6 }, criterio_tribunais: [{ criterio_id: 'b', tribunal_sigla: 'STJ', pontuacao_maxima: 4, motivo: null }] } as never);
    expect(maxCriterio(antigo, { ramo: 'superiores', id: 'stj', sigla: 'STJ' })).toBe(4);
  });
});

describe('selo pelo limiar', () => {
  const selos = [
    { id: 's1', nome: 'Diamante', percentual_minimo: 80, ordem: 1 },
    { id: 's2', nome: 'Ouro', percentual_minimo: 70, ordem: 2, faixa: { acima_de: 70 } },
  ] as Selo[];
  it('faixa do Art. 14 exige "acima de"; sem faixa, "a partir de"', () => {
    expect(seloPara(selos, 80)?.nome).toBe('Diamante');
    expect(seloPara(selos, 70)).toBeNull();
    expect(seloPara(selos, 70.01)?.nome).toBe('Ouro');
  });
});

describe('cálculo do painel', () => {
  const painel = (medicoes: ReturnType<typeof med>[], acomp: Painel['acompanhamentos'] = []): Painel =>
    ({ acompanhamentos: acomp, medicoes, unidades: [] }) as unknown as Painel;

  it('última medição vale; expectativa cai para a pontuação quando ausente', () => {
    const r = calcular(estrutura([crit('a'), crit('b')]), { ramo: 'estadual' }, painel([med('a', '2024-01-01', 2, 8), med('a', '2024-02-01', 4), med('b', '2024-01-01', 5, 9)]));
    expect(r.total).toMatchObject({ max: 20, atual: 9, expectativa: 13 });
  });

  it('série mensal repete a última medição até a próxima', () => {
    const r = calcular(estrutura([crit('a'), crit('b')]), { ramo: 'estadual' }, painel([med('a', '2024-01-01', 2), med('a', '2024-03-01', 7), med('b', '2024-02-01', 5)]));
    expect(r.serie.map((s) => s.atual)).toEqual([2, 7, 12]);
  });

  it('teto do requisito limita a soma dos itens', () => {
    const est = estrutura([crit('a', { requisito_id: 'r' }), crit('b', { requisito_id: 'r' })],
      { requisitos: [{ id: 'r', certame_id: 'c', eixo_id: 'e1', codigo: 'R', titulo: 'R', teto: 12 }] as never });
    const r = calcular(est, { ramo: 'estadual' }, painel([med('a', '2024-01-01', 10), med('b', '2024-01-01', 9)]));
    expect(r.total).toMatchObject({ max: 12, atual: 12 });
  });

  it('item "não se aplica" sai da pontuação máxima; item inativo e de outro ramo não entram', () => {
    const r = calcular(estrutura([crit('a'), crit('b'), crit('c', { ativo: false }), crit('d', { maximos: { federal: 10 } })]), { ramo: 'estadual' },
      painel([med('a', '2024-01-01', 3)], [{ criterio_id: 'b', situacao: 'nao_se_aplica' }] as never));
    expect(r.criterios.map((x) => x.criterio.id)).toEqual(['a', 'b']);
    expect(r.total).toMatchObject({ max: 10, atual: 3 });
  });

  it('itens de sub-prêmio ficam fora do total principal', () => {
    const est = estrutura([crit('a'), crit('x', { subpremio_id: 'sp' })], { subpremios: [{ id: 'sp', certame_id: 'c', nome: 'Sub', criterio_id: null }] as never });
    const r = calcular(est, { ramo: 'estadual' }, painel([med('x', '2024-01-01', 10)]));
    expect(r.total.atual).toBe(0);
    expect(r.subpremios[0].total.atual).toBe(10);
  });

  it('resultado oficial: nota da linha publicada em conjunto entra uma vez; penalidade só no total', () => {
    const est = estrutura([crit('a'), crit('b')]);
    const p = {
      acompanhamentos: [], medicoes: [], unidades: [],
      oficiais: [
        { id: 'l1', tipo: 'criterio', requisito_id: null, inciso: 'I', alinea: '-', descricao: null, maximo: 20, pontuacao: 15, comentario: null, criterios: ['a', 'b'], itens: [] },
        { id: 'l2', tipo: 'penalidade', requisito_id: null, inciso: 'Art. 13', alinea: '-', descricao: 'atraso', maximo: 0, pontuacao: -2, comentario: null, criterios: [], itens: [] },
      ],
    } as unknown as Painel;
    const r = calcular(est, { ramo: 'estadual' }, p);
    expect(r.final).toBe(true);
    expect(r.total).toMatchObject({ max: 20, atual: 13 });
  });
});
