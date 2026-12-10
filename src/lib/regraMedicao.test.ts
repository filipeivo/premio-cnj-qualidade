import { describe, expect, it } from 'vitest';
import { datasMedicao, descreverRegra, regraDaConfig, sobreposicoes, validarRegra, type RegraDatas } from './regraMedicao';

// Os mesmos casos de supabase/tests/rls_test.sql (seção 032): app e banco têm de gerar as mesmas datas.
const fixo = (periodicidade: RegraDatas['periodicidade'], dias: number[]): RegraDatas => ({ periodicidade, regra: 'dia_fixo', dias, semanas: null, dia_semana: null });
const semana = (periodicidade: RegraDatas['periodicidade'], semanas: number[], dia_semana: number | null): RegraDatas => ({ periodicidade, regra: 'dia_semana', dias: null, semanas, dia_semana });

describe('datasMedicao (igual a datas_medicao no banco)', () => {
  it('dia fixo: último dia e dia que o mês não tem', () => {
    expect(datasMedicao(fixo('mensal', [31]), '2027-01-01', '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(datasMedicao(fixo('mensal', [30]), '2027-02-01', '2027-02-28')).toEqual(['2027-02-28']);
    expect(datasMedicao(fixo('quinzenal', [15, 31]), '2028-02-01', '2028-02-29')).toEqual(['2028-02-15', '2028-02-29']);
  });
  it('dia da semana: 1ª, 1ª e 3ª, última, 2ª e 4ª', () => {
    expect(datasMedicao(semana('mensal', [1], 3), '2027-01-01', '2027-03-31')).toEqual(['2027-01-06', '2027-02-03', '2027-03-03']);
    expect(datasMedicao(semana('quinzenal', [1, 3], 3), '2027-01-01', '2027-01-31')).toEqual(['2027-01-06', '2027-01-20']);
    expect(datasMedicao(semana('mensal', [5], 5), '2027-01-01', '2027-03-31')).toEqual(['2027-01-29', '2027-02-26', '2027-03-26']);
    expect(datasMedicao(semana('quinzenal', [2, 4], 1), '2027-03-01', '2027-03-31')).toEqual(['2027-03-08', '2027-03-22']);
  });
  it('só datas dentro do intervalo', () => {
    expect(datasMedicao(semana('mensal', [1], 3), '2027-01-07', '2027-02-10')).toEqual(['2027-02-03']);
    expect(datasMedicao(semana('mensal', [1], 3), '2098-01-10', '2098-06-30')).toEqual(['2098-02-05', '2098-03-05', '2098-04-02', '2098-05-07', '2098-06-04']);
  });
  it('geração do certame de teste 2098 (mesma contagem do banco)', () => {
    const seg = datasMedicao(semana('quinzenal', [1, 3], 1), '2098-01-01', '2098-06-30');
    expect([seg.length, seg[0], seg[seg.length - 1]]).toEqual([12, '2098-01-06', '2098-06-16']);
    const d = datasMedicao(fixo('quinzenal', [10, 25]), '2098-01-01', '2098-06-30');
    expect([d.length, d[0], d[d.length - 1]]).toEqual([12, '2098-01-10', '2098-06-25']);
  });
  it('virada de ano', () => {
    expect(datasMedicao(fixo('mensal', [5]), '2026-11-01', '2027-02-28')).toEqual(['2026-11-05', '2026-12-05', '2027-01-05', '2027-02-05']);
  });
});

describe('validarRegra (mesmas mensagens de validar_regra_medicao)', () => {
  it('aceita regras válidas', () => {
    expect(validarRegra(fixo('quinzenal', [15, 31]))).toBeNull();
    expect(validarRegra(fixo('mensal', [10]))).toBeNull();
    expect(validarRegra(semana('quinzenal', [1, 3], 3))).toBeNull();
    expect(validarRegra(semana('mensal', [5], 5))).toBeNull();
  });
  it('recusa as combinações que o banco recusa', () => {
    expect(validarRegra(fixo('quinzenal', [15, 18]))).toMatch(/7 dias/);
    expect(validarRegra(semana('quinzenal', [4, 5], 3))).toMatch(/mesmo dia/);
    expect(validarRegra(semana('quinzenal', [2, 2], 3))).toMatch(/diferentes/);
    expect(validarRegra(semana('mensal', [1], null))).toMatch(/dia da semana/);
    expect(validarRegra(fixo('mensal', [5, 20]))).toMatch(/dia do mês da medição mensal/);
  });
});

describe('descrição e configuração antiga', () => {
  it('descreve a regra', () => {
    expect(descreverRegra(fixo('quinzenal', [15, 31]))).toBe('dia 15 e último dia de cada mês');
    expect(descreverRegra(fixo('mensal', [10]))).toBe('todo dia 10');
    expect(descreverRegra(fixo('mensal', [31]))).toBe('último dia de cada mês');
    expect(descreverRegra(semana('quinzenal', [1, 3], 3))).toBe('1ª e 3ª quarta-feira de cada mês');
    expect(descreverRegra(semana('mensal', [5], 5))).toBe('última sexta-feira de cada mês');
  });
  it('config sem os campos da 032 segue a regra de antes', () => {
    expect(regraDaConfig({ periodicidade: 'quinzenal', inicio: '2027-01-15' }).dias).toEqual([15, 31]);
    expect(regraDaConfig({ periodicidade: 'mensal', inicio: '2027-01-20' }).dias).toEqual([20]);
  });
  it('aponta períodos abertos ao mesmo tempo', () => {
    expect(sobreposicoes(['2027-01-06', '2027-01-20'], 15)).toEqual([['2027-01-06', '2027-01-20']]);
    expect(sobreposicoes(['2027-01-06', '2027-01-20'], 14)).toEqual([]);
  });
});
