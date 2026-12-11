import { describe, expect, it } from 'vitest';
import { calcular } from './score';
import { calcularGestao, type RegistroPeriodo } from './gestao';
import type { Criterio, Estrutura, Painel, Requisito, Selo } from './types';

// certame de 1º/1 a 31/3/2024; data de referência do teto = última medição do período (1º/3/2024)
const certame = { id: 'c', ano: 2024, nome: 'Teste', data_inicio: '2024-01-01', data_fim: '2024-03-31', ativo: false };
const crit = (id: string, max: number, extra: Partial<Criterio> = {}): Criterio => ({
  id, certame_id: 'c', eixo_id: 'e1', subpremio_id: null, requisito_id: null, codigo: id, titulo: id, descricao: null, regras: null,
  temporalidade: 'anual', unidade_medida: 'pontos', preenchimento: 'manual', ordem: 0, ativo: true,
  criterio_ramos: [{ criterio_id: id, ramo: 'estadual', pontuacao_maxima: max }], criterio_tribunais: [], periodo_fim: '2024-03-31', ...extra,
} as Criterio);
const requisitos = [{ id: 'R', teto: 15 }] as Requisito[];
const selos = [
  { id: 'ouro', certame_id: 'c', nome: 'Ouro', percentual_minimo: 80, ordem: 1 },
  { id: 'prata', certame_id: 'c', nome: 'Prata', percentual_minimo: 60, ordem: 2 },
] as Selo[];
const est = {
  certame, eixos: [{ id: 'e1', certame_id: 'c', nome: 'Eixo', ordem: 1 }], selos, selo_faixas: [], subpremios: [], requisitos,
  criterios: [
    crit('a', 10),                                   // monitorar, alcançada
    crit('b', 20),                                   // fomentar, em débito
    crit('c', 30, { periodo_fim: '2024-01-31' }),    // atuar, apuração encerrada: perdido
    crit('d', 40),                                   // monitorar, em débito
    crit('e', 10),                                   // não se aplica: fora da base
    crit('f', 10, { requisito_id: 'R' }), crit('g', 10, { requisito_id: 'R' }),   // requisito com teto 15
  ],
} as unknown as Estrutura;
const acomp = (criterio_id: string, unidade: string | null, situacao = 'em_andamento') =>
  ({ criterio_id, meta_pontuacao: null, situacao, unidade_criterio_id: unidade, unidade_informacao_id: null });
const med = (criterio_id: string, competencia: string, pontuacao: number, expectativa_final: number | null) => ({ criterio_id, competencia, pontuacao, expectativa_final });
const painel = {
  acompanhamentos: [acomp('a', 'u1'), acomp('b', 'u1'), acomp('c', 'u2'), acomp('d', 'u2'), acomp('e', 'u1', 'nao_se_aplica'), acomp('f', 'u3'), acomp('g', null)],
  medicoes: [
    med('a', '2024-02-01', 10, 10), med('b', '2024-03-01', 5, 15), med('c', '2024-01-01', 0, 0), med('d', '2024-03-01', 20, 40),
    med('f', '2024-03-01', 10, 10), med('g', '2024-03-01', 10, 10),
  ],
  unidades: [{ id: 'u1', sigla: 'U1', nome: 'Unidade 1' }, { id: 'u2', sigla: 'U2', nome: 'Unidade 2' }, { id: 'u3', sigla: 'U3', nome: 'Unidade 3' }],
  oficiais: [],
} as unknown as Painel;
const reg = (criterio_id: string, data: string, pontuacao: number | null, expectativa_final: number | null): RegistroPeriodo => ({ criterio_id, data, pontuacao, expectativa_final });
const periodos = [
  reg('a', '2024-02-15', 10, 10),
  reg('b', '2024-02-15', 5, 20), reg('b', '2024-03-01', null, 15),   // pontuação vazia mantém a anterior
  reg('c', '2024-02-15', 0, 0), reg('c', '2024-03-01', 0, 0),
  reg('d', '2024-02-15', 10, 40), reg('d', '2024-03-01', 20, 40),
];

const res = calcular(est, { ramo: 'estadual', id: 't', sigla: 'T' }, painel);
const g = calcularGestao({
  res, requisitos, periodos, unidades: painel.unidades, hoje: '2024-03-15',
  stakeholders: [{ criterio_id: 'b', unidade_id: 'u3' }, { criterio_id: 'c', unidade_id: 'u3' }],
  preenchimento: [{ criterio_id: 'c', diagnostico: true, plano_acao: false }, { criterio_id: 'b', diagnostico: true, plano_acao: true }],
});
const item = (id: string) => g.itens.find((i) => i.id === id)!;

describe('gestão do Prêmio', () => {
  it('total igual ao do painel, com teto do requisito e sem os itens fora da base', () => {
    expect(g.itens.map((i) => i.id).sort()).toEqual(['a', 'b', 'c', 'd', 'f', 'g']);
    expect(g.total).toMatchObject({ max: 115, atual: 50, expectativa: 80, debito: 30, semExpectativa: 35 });
  });

  it('teto alcançável: item com apuração encerrada vale a expectativa; o resto, o máximo', () => {
    expect(g.dataRef).toBe('2024-03-01');
    expect(item('c')).toMatchObject({ encerrado: true, perdido: 30, vivo: 0 });
    expect(item('b')).toMatchObject({ encerrado: false, perdido: 0, vivo: 5 });
    expect(g.total).toMatchObject({ teto: 85, perdido: 30, vivo: 5 });
  });

  it('enfrentamento e situação de cada item', () => {
    expect(item('a')).toMatchObject({ enfrentamento: 'monitorar', situacao: 'alcancada', debito: 0 });
    expect(item('b')).toMatchObject({ enfrentamento: 'fomentar', situacao: 'debito', debito: 10, semExpectativa: 5 });
    expect(item('c')).toMatchObject({ enfrentamento: 'atuar', situacao: 'zerada' });
    expect(item('d')).toMatchObject({ enfrentamento: 'monitorar', situacao: 'debito', debito: 20 });
    expect(g.matriz.monitorar.debito).toEqual({ itens: 1, pontos: 40 });
    expect(g.matriz.atuar.zerada).toEqual({ itens: 1, pontos: 30 });
  });

  it('variação entre as duas últimas medições do período', () => {
    expect(item('b')).toMatchObject({ variacaoExpectativa: -5, variacaoAtual: 0 });
    expect(item('d')).toMatchObject({ variacaoExpectativa: 0, variacaoAtual: 10 });
    expect(item('a')).toMatchObject({ variacaoExpectativa: 0, semRegistroNoUltimo: true });
  });

  it('jornada por medição do período; item sem medição do período usa a mensal', () => {
    expect(g.fonteJornada).toBe('periodo');
    expect(g.periodos).toEqual(['2024-02-15', '2024-03-01']);
    // 15/2: a 10/10, b 5/20, c 0/0, d 10/40; f e g (só mensais, de março) ainda zerados
    expect(g.jornada[0]).toMatchObject({ atual: 25, expectativa: 70 });
    // 1º/3: igual ao painel
    expect(g.jornada[1]).toMatchObject({ atual: 50, expectativa: 80 });
    // c encerrou em 31/1: no teto vale a expectativa (0) desde a primeira medição
    expect(g.jornada[0].teto).toBe(85);
    expect(g.variacaoTotal).toEqual({ atual: 25, expectativa: 10 });
  });

  it('selos: limiar em pontos e distância do atual e da expectativa', () => {
    expect(g.selos.map((s) => [s.selo.nome, s.limiar, s.faltaAtual, s.faltaExpectativa, s.alcancavel])).toEqual([
      ['Ouro', 92, 42, 12, false], ['Prata', 69, 19, 0, true]]);
    expect(g.seloAtual).toBeNull();
    expect(g.seloProjetado?.nome).toBe('Prata');
  });

  it('agrega por unidade responsável e por stakeholder', () => {
    const u = (k: string) => g.unidades.find((x) => x.chave === k)!;
    expect(u('u1')).toMatchObject({ max: 30, debito: 10, vivo: 5, emDebito: 1 });
    expect(u('u2')).toMatchObject({ max: 70, debito: 20, perdido: 30, atuar: 1 });
    expect(u('')).toMatchObject({ sigla: 'Sem unidade', max: 10 });
    expect(g.stakeholders.map((s) => [s.sigla, s.itens.length])).toEqual([['U3', 2]]);
    expect(item('c').plano).toBe(false);
  });

  it('leitura do gestor: selo, débito e o próximo selo', () => {
    expect(g.leitura[0]).toContain('Expectativa: 80 pontos (selo Prata, com folga de 11 pontos)');
    expect(g.leitura[1]).toContain('recuperar 19 dos 30 pontos em débito');
    expect(g.leitura.some((l) => l.includes('O Ouro não é mais alcançável'))).toBe(true);
    expect(g.leitura.some((l) => l.includes('30 pontos já estão perdidos'))).toBe(true);
  });

  it('sem medições: sem jornada e leitura explica', () => {
    const vazio = calcular(est, { ramo: 'estadual', id: 't', sigla: 'T' }, { ...painel, medicoes: [] });
    const g0 = calcularGestao({ res: vazio, requisitos, periodos: [], stakeholders: [], preenchimento: null, unidades: [], hoje: '2024-03-15' });
    expect(g0.fonteJornada).toBe('nenhuma');
    expect(g0.modo).toBe('planejamento');
    expect(g0.jornada).toEqual([]);
    expect(g0.leitura[0]).toContain('Ainda não há medições');
  });

  it('resultado oficial: nota = atual = expectativa, o que faltou está perdido e as notas em conjunto ficam fora das listas', () => {
    const linha = (id: string, criterios: string[], pontuacao: number, maximo: number, itens: boolean) => ({
      id, tipo: 'criterio', requisito_id: null, inciso: id, alinea: '-', descricao: null, comentario: null, maximo, pontuacao, criterios,
      itens: itens ? criterios.map((c) => ({ criterio_id: c, pontuacao, maximo, origem: 'ficha' })) : [],
    });
    const oficiais = [linha('L1', ['a'], 10, 10, true), linha('L2', ['b'], 12, 20, true), linha('L3', ['c'], 0, 30, true),
      linha('L4', ['d'], 40, 40, true), linha('L5', ['f', 'g'], 12, 15, false)];
    const resOf = calcular(est, { ramo: 'estadual', id: 't', sigla: 'T' }, { ...painel, oficiais } as unknown as Painel);
    const of = calcularGestao({ res: resOf, oficial: true, requisitos, periodos, stakeholders: [], preenchimento: null, unidades: painel.unidades, hoje: '2025-01-10' });
    expect(of.modo).toBe('oficial');
    expect(of.itens.map((i) => i.id).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(of.total).toMatchObject({ max: 115, atual: 74, expectativa: 74, teto: 74, perdido: 41, debito: 0, vivo: 0 });
    expect(of.conjunto).toEqual({ linhas: 1, max: 15, pontos: 12 });
    expect(of.jornada).toEqual([]);
    expect(of.itens.find((i) => i.id === 'b')).toMatchObject({ enfrentamento: 'fomentar', encerrado: true, perdido: 8 });
    expect(of.unidades.map((u) => [u.sigla, u.perdido])).toEqual([['U2', 30], ['U1', 8]]);
    expect(of.seloAtual?.nome).toBe('Prata');
    expect(of.leitura[0]).toBe('Resultado oficial: 74 de 115 pontos (64,3%), selo Prata.');
    expect(of.leitura.some((l) => l.includes('1 nota(s) publicada(s) só em conjunto'))).toBe(true);
  });

  it('planejamento: sem medição, prazos de apuração próximos e lacunas', () => {
    const vazio = calcular(est, { ramo: 'estadual', id: 't', sigla: 'T' }, { ...painel, medicoes: [] });
    const p = calcularGestao({ res: vazio, requisitos, periodos: [], stakeholders: [], preenchimento: [], unidades: painel.unidades, hoje: '2023-12-01' });
    expect(p.modo).toBe('planejamento');
    expect(p.dataRef).toBe('2023-12-01');
    expect(p.itens.find((i) => i.id === 'c')).toMatchObject({ diasParaFim: 61, encerrado: false });
    expect(p.unidades.find((u) => u.chave === 'u2')).toMatchObject({ proximos: 1, proximosPts: 30 });
    expect(p.leitura.some((l) => l.includes('1 item (30 pontos) encerra a apuração até 31/01/2024'))).toBe(true);
    expect(p.leitura.some((l) => l.includes('Lacunas: 1 sem unidade responsável, 6 sem plano de ação, 6 sem stakeholder'))).toBe(true);
  });
});
