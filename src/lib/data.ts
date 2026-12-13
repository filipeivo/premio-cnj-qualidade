import { sb } from './supabase';
import type { IndicadorFicha, Certame, CicloResumo, Criterio, Eixo, Estrutura, MedicaoConfig, Painel, Ramo, ReferenciasJN, Requisito, Selo, SeloConcedido, SeloFaixa, SubPremio, SubpremioEdicao, SubpremioResultado, Tribunal, TribunalPorte, Unidade } from './types';

const cache = new Map<string, Promise<unknown>>();
function memo<T>(k: string, f: () => Promise<T>): Promise<T> {
  if (!cache.has(k)) cache.set(k, f().catch((e) => { cache.delete(k); throw e; }));
  return cache.get(k) as Promise<T>;
}
export const invalidar = (prefixo = '') => { for (const k of [...cache.keys()]) if (k.startsWith(prefixo)) cache.delete(k); };

async function q<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export const getRamos = () => memo('ramos', () => q<Ramo[]>(sb.from('ramos').select('*').order('ordem')));
export const getTribunais = () => memo('tribunais', () => q<Tribunal[]>(sb.from('tribunais').select('*').order('sigla')));
export const getCertames = () => memo('certames', () => q<Certame[]>(sb.from('certames').select('*').order('ano', { ascending: false })));
/** Certames do CNJ acompanhados (página de entrada): o Prêmio CNJ de Qualidade mais os subprêmios do certame ativo. */
export const getTotalCertames = () => memo('total-certames', async () => {
  const ativos = await q<{ id: string }[]>(sb.from('certames').select('id').eq('ativo', true));
  const subs = ativos.length ? await q<{ nome: string }[]>(sb.from('subpremios').select('nome').in('certame_id', ativos.map((c) => c.id))) : [];
  return 1 + new Set(subs.map((s) => s.nome)).size;
});

export const getEstrutura = (certameId: string) => memo('estrutura:' + certameId, async (): Promise<Estrutura> => {
  const [certame, eixos, selos, subpremios, requisitos, criterios, portes] = await Promise.all([
    q<Certame>(sb.from('certames').select('*').eq('id', certameId).single()),
    q<Eixo[]>(sb.from('eixos').select('*').eq('certame_id', certameId).order('ordem')),
    q<Selo[]>(sb.from('selos').select('*').eq('certame_id', certameId).order('ordem')),
    q<SubPremio[]>(sb.from('subpremios').select('*').eq('certame_id', certameId).order('nome')),
    q<Requisito[]>(sb.from('requisitos').select('*').eq('certame_id', certameId).order('ordem')),
    getCriterios(certameId),
    q<TribunalPorte[]>(sb.from('tribunal_portes').select('*').eq('certame_id', certameId)),
  ]);
  const faixas = selos.length ? await q<SeloFaixa[]>(sb.from('selo_faixas').select('*').in('selo_id', selos.map((s) => s.id))) : [];
  return {
    certame, eixos, subpremios, criterios, portes,
    selos: selos.map((s) => ({ ...s, percentual_minimo: Number(s.percentual_minimo) })),
    selo_faixas: faixas.map((f) => ({ ...f, acima_de: Number(f.acima_de), piso: f.piso == null ? null : Number(f.piso) })),
    requisitos: requisitos.map((r) => ({ ...r, teto: r.teto == null ? null : Number(r.teto) })),
  };
});

/** Critérios com ramos, exceções, indicador e faixas. Banco sem a migração 025: carrega sem o indicador. */
async function getCriterios(certameId: string): Promise<Criterio[]> {
  const base = '*, criterio_ramos(*), criterio_tribunais(*)';
  const consulta = (sel: string) => sb.from('criterios').select(sel).eq('certame_id', certameId).order('ordem').order('codigo');
  const r = await consulta(base + ', criterio_indicadores(*), criterio_faixas(*)');
  const lista = (r.error ? await q<Criterio[]>(consulta(base) as never) : (r.data as unknown as Criterio[])) ?? [];
  return lista.map((c) => {
    const ind = c.criterio_indicadores as unknown;
    return {
      ...c,
      criterio_indicadores: Array.isArray(ind) ? (ind[0] ?? null) : ((ind as Criterio['criterio_indicadores']) ?? null),
      criterio_faixas: (c.criterio_faixas ?? []).map((f) => ({
        ...f, minimo: f.minimo == null ? null : Number(f.minimo), maximo: f.maximo == null ? null : Number(f.maximo),
        pontos: f.pontos == null ? null : Number(f.pontos),
      })),
    };
  });
}

/** Resultados do tribunal nas edições publicadas de um sub-prêmio (039), da mais recente para a mais antiga. */
export const getHistoricoSubpremio = (sigla: string, tribunalId: string) =>
  memo(`hist-sub:${sigla}:${tribunalId}`, async () => {
    const eds = await q<SubpremioEdicao[]>(sb.from('subpremio_edicoes').select('*').eq('sigla', sigla).order('ano', { ascending: false }));
    if (!eds.length) return [] as { edicao: SubpremioEdicao; resultado: SubpremioResultado | null }[];
    const rs = await q<SubpremioResultado[]>(sb.from('subpremio_resultados').select('*').eq('tribunal_id', tribunalId).in('edicao_id', eds.map((e) => e.id)));
    const por = new Map(rs.map((r) => [r.edicao_id, r]));
    return eds.map((e) => ({ edicao: e, resultado: por.get(e.id) ?? null }));
  });

/** Série do indicador do Justiça em Números ligada ao item (043), para o tribunal; null = item sem referência no JN. */
export const getReferenciasJN = (criterioId: string, tribunalId: string) =>
  memo(`ref-jn:${criterioId}:${tribunalId}`, () =>
    q<ReferenciasJN | null>(sb.rpc('referencias_jn', { p_criterio: criterioId, p_tribunal: tribunalId })));

/** Valor do indicador do item nas fichas do CNJ das edições anteriores (045), para o tribunal; [] = sem valor extraído. */
export const getIndicadorFichas = (criterioId: string, tribunalId: string) =>
  memo(`ind-fichas:${criterioId}:${tribunalId}`, () =>
    q<IndicadorFicha[]>(sb.rpc('indicador_fichas', { p_criterio: criterioId, p_tribunal: tribunalId })));

/** Quantos tribunais têm resultado em cada edição publicada dos sub-prêmios (tela do admin). */
export const getEdicoesSubpremios = () =>
  memo('edicoes-sub', async () => {
    const eds = await q<(SubpremioEdicao & { subpremio_resultados: { count: number }[] })[]>(
      sb.from('subpremio_edicoes').select('*, subpremio_resultados(count)').order('ano'));
    return eds.map((e) => ({ ...e, tribunais: e.subpremio_resultados?.[0]?.count ?? 0 }));
  });

export const getPainel = (certameId: string, tribunalId: string) =>
  memo(`painel:${certameId}:${tribunalId}`, () =>
    q<Painel>(sb.rpc('painel', { p_certame: certameId, p_tribunal: tribunalId })));

/** Selo concedido ao tribunal no resultado final oficial (null se o certame ainda não foi apurado). */
export const getSeloConcedido = (certameId: string, tribunalId: string) =>
  memo(`painel:selo:${certameId}:${tribunalId}`, async () => {
    const r = await q<SeloConcedido | null>(sb.from('selos_concedidos').select('*')
      .eq('certame_id', certameId).eq('tribunal_id', tribunalId).maybeSingle());
    return r ? { ...r, percentual: Number(r.percentual) } : null;
  });

/** Se diagnóstico e plano de ação de cada critério foram preenchidos (sem o texto). */
export const getPreenchimento = (certameId: string, tribunalId: string) =>
  memo(`painel:preenchimento:${certameId}:${tribunalId}`, () =>
    q<{ criterio_id: string; diagnostico: boolean; plano_acao: boolean }[]>(
      sb.rpc('preenchimento_criterios', { p_certame: certameId, p_tribunal: tribunalId })));

/** Sigla e nome de todas as unidades do tribunal (para escolher stakeholders; também para o usuário de unidade). */
export const getUnidadesTribunal = (tribunalId: string) =>
  memo('unidades-lista:' + tribunalId, () =>
    q<{ id: string; sigla: string; nome: string }[]>(sb.rpc('unidades_do_tribunal', { p_tribunal: tribunalId })));

export const getUnidades = (tribunalId: string) =>
  memo('unidades:' + tribunalId, () => q<Unidade[]>(sb.from('unidades').select('*').eq('tribunal_id', tribunalId).order('sigla')));

/** Períodos de medição do certame com a situação no tribunal (gestor: envios das unidades; unidade: o seu). */
export const getCiclosTribunal = (certameId: string, tribunalId: string) =>
  memo(`painel:ciclos:${certameId}:${tribunalId}`, () =>
    q<{ hoje: string; config: MedicaoConfig | null; ciclos: CicloResumo[] }>(sb.rpc('ciclos_tribunal', { p_certame: certameId, p_tribunal: tribunalId })));

export { q };

/** Relatório analítico do Prêmio publicado para o tribunal e o certame (null se ainda não foi gerado). */
export interface RelatorioPremio { arquivo_pdf: string; arquivo_html: string | null; paginas: number | null; gerado_em: string }
export const getRelatorioPremio = (certameId: string, tribunalId: string) =>
  q<RelatorioPremio | null>(sb.from('relatorios_premio').select('arquivo_pdf, arquivo_html, paginas, gerado_em')
    .eq('certame_id', certameId).eq('tribunal_id', tribunalId).maybeSingle());

/** Baixa um arquivo do bucket privado de relatórios (a RLS do storage limita ao tribunal do gestor). */
export async function baixarRelatorio(caminho: string): Promise<Blob> {
  const { data, error } = await sb.storage.from('relatorios').download(caminho);
  if (error || !data) throw error ?? new Error('Arquivo não encontrado.');
  return data;
}
