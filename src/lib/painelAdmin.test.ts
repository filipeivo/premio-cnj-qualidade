import { describe, expect, it } from 'vitest';
import { estagio, qualidade, taxaEnvio, mediana, requisitosNoFiltro, passaFiltro, normalizar, type PATribunal, type PARequisito, type PainelAdmin } from './painelAdmin';

const trib = (extra: { pessoas?: Partial<PATribunal['pessoas']>; itens?: Partial<PATribunal['itens']>; medicoes?: Partial<PATribunal['medicoes']>;
  ciclos?: Partial<PATribunal['ciclos']>; unidades?: Partial<PATribunal['unidades']> } = {}): PATribunal => ({
  id: 't', sigla: 'TJX', nome: 'Tribunal X', ramo: 'estadual', uf: 'SC', porte: 'medio', pagina_publica: false,
  pessoas: { gestores: 1, usuarios: 3, pendentes: 0, inativos: 0, ultimo_acesso: null, acessos_30d: 0, ...extra.pessoas },
  unidades: { total: 4, com_ponto_focal: 3, com_itens: 4, ...extra.unidades },
  itens: { total: 10, com_unidade: 10, com_meta: 5, com_diagnostico: 8, com_plano: 6, validados: 0, nao_iniciados: 0, em_andamento: 10,
    em_risco: 0, concluidos: 0, automaticos: 0, nao_se_aplica: 0, com_medicao: 4, ...extra.itens },
  medicoes: { registros: 20, completos: 15, ajustes_manuais: 0, ultimo_registro: null, ...extra.medicoes },
  config: null,
  ciclos: { total: 4, encerrados: 2, abertos: 0, proxima: null, ultima_encerrada: null, enviados: 6, no_prazo: 4, reaberturas: 0, ...extra.ciclos },
  integracao: null, atividade: { alteracoes_30d: 0, ultima_alteracao: null }, relatorio: false, resultado: null,
});

describe('estágio de adesão', () => {
  it('sem gestor ativo prevalece sobre tudo', () => expect(estagio(trib({ pessoas: { gestores: 0 } }))).toBe('sem_gestor'));
  it('com medição = medindo', () => expect(estagio(trib())).toBe('medindo'));
  it('sem medição: estruturado com metade ou mais dos itens atribuídos, senão em cadastro', () => {
    expect(estagio(trib({ itens: { com_medicao: 0, com_unidade: 5 } }))).toBe('estruturado');
    expect(estagio(trib({ itens: { com_medicao: 0, com_unidade: 4 } }))).toBe('cadastro');
    expect(estagio(trib({ itens: { com_medicao: 0, total: 0, com_unidade: 0 } }))).toBe('cadastro');
  });
});

describe('envio da medição', () => {
  it('envios ÷ (períodos encerrados × unidades com itens), limitado a 100%', () => {
    expect(taxaEnvio(trib())).toBeCloseTo(6 / 8);
    expect(taxaEnvio(trib(), true)).toBeCloseTo(4 / 8);
    expect(taxaEnvio(trib({ ciclos: { enviados: 12 } }))).toBe(1);
  });
  it('sem período encerrado ou sem unidade com itens: não se aplica', () => {
    expect(taxaEnvio(trib({ ciclos: { encerrados: 0 } }))).toBeNull();
    expect(taxaEnvio(trib({ unidades: { com_itens: 0 } }))).toBeNull();
  });
});

describe('qualidade dos dados', () => {
  it('índice = média dos componentes disponíveis', () => {
    const q = qualidade(trib());
    expect(q.componentes).toEqual({ responsavel: 1, meta: 0.5, diagnostico: 0.8, plano: 0.6, medicao: 0.4, completude: 0.75, envio: 0.75 });
    expect(q.indice).toBeCloseTo(((1 + 0.5 + 0.8 + 0.6 + 0.4 + 0.75 + 0.75) / 7) * 100);
  });
  it('componente que ainda não se aplica fica fora da média', () => {
    const q = qualidade(trib({ medicoes: { registros: 0, completos: 0 }, ciclos: { encerrados: 0 } }));
    expect(q.componentes.completude).toBeNull();
    expect(q.componentes.envio).toBeNull();
    expect(q.indice).toBeCloseTo(((1 + 0.5 + 0.8 + 0.6 + 0.4) / 5) * 100);
  });
  it('sem gestor ou sem itens: sem índice', () => {
    expect(qualidade(trib({ pessoas: { gestores: 0 } })).indice).toBeNull();
    expect(qualidade(trib({ itens: { total: 0 } })).indice).toBeNull();
  });
});

describe('recorte e agregação', () => {
  it('filtro por ramo e porte', () => {
    expect(passaFiltro({ ramo: '', porte: '' }, 'estadual', null)).toBe(true);
    expect(passaFiltro({ ramo: 'estadual', porte: 'medio' }, 'estadual', 'medio')).toBe(true);
    expect(passaFiltro({ ramo: 'estadual', porte: 'medio' }, 'estadual', 'grande')).toBe(false);
    expect(passaFiltro({ ramo: 'trabalho', porte: '' }, 'estadual', 'grande')).toBe(false);
  });
  it('requisitos: soma os grupos de ramo e porte do recorte e descarta os sem dado', () => {
    const g = (ramo: string, porte: string | null, atual: number, maximo: number, com_dado = 1): PARequisito =>
      ({ requisito_id: 'r1', ramo, porte, tribunais: 1, com_dado, oficiais: 0, atual, expectativa: atual, maximo, cheios: 0, zerados: 0 });
    const lista = [g('estadual', 'grande', 30, 40), g('estadual', 'pequeno', 10, 40), g('trabalho', 'grande', 40, 40),
      { ...g('federal', 'grande', 0, 0, 0), requisito_id: 'r2' }];
    const todos = requisitosNoFiltro(lista, { ramo: '', porte: '' });
    expect(todos).toHaveLength(1);
    expect(todos[0].pct).toBeCloseTo(80 / 120 * 100);
    expect(requisitosNoFiltro(lista, { ramo: 'estadual', porte: '' })[0].pct).toBeCloseTo(50);
    expect(requisitosNoFiltro(lista, { ramo: '', porte: 'grande' })[0].pct).toBeCloseTo(70 / 80 * 100);
  });
  it('mediana', () => {
    expect(mediana([])).toBeNull();
    expect(mediana([3, 1, 2])).toBe(2);
    expect(mediana([4, 1, 3, 2])).toBe(2.5);
  });
  it('normaliza números que chegam como texto', () => {
    const d = normalizar({
      certame_id: 'c', gerado_em: '', agenda: [], sistema: {} as PainelAdmin['sistema'],
      tribunais: [{ ...trib(), resultado: { maximo: '100' as never, atual: '50.5' as never, expectativa: '60' as never, final: false, selo_id: null,
        eixos: [{ eixo_id: 'e', maximo: '10' as never, atual: '5' as never, expectativa: '6' as never }] } }],
      requisitos: [], historico: [{ id: 'c', ano: 2025, nome: '', ativo: false, selos: [], portes: {}, resultados: [{ t: 't', p: '71.2' as never }] }],
    });
    expect(d.tribunais[0].resultado!.atual).toBe(50.5);
    expect(d.tribunais[0].resultado!.eixos[0].maximo).toBe(10);
    expect(d.historico[0].resultados[0].p).toBe(71.2);
  });
});
