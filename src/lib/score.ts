import type { Criterio, Eixo, Estrutura, Painel, PainelMed, Requisito, Selo, Situacao } from './types';
import { hojeISO, mesesEntre } from './format';

export interface ResultadoCriterio {
  criterio: Criterio;
  max: number;
  atual: number;
  expectativa: number;
  meta: number | null;
  situacao: Situacao;
  ultima: string | null; // competência da última medição
  medicoes: PainelMed[];
  unidadeCriterio: string | null;
  unidadeInformacao: string | null;
  requisito: Requisito | null;
  parametros: string | null;          // regra específica do ramo do tribunal
  foraDaBase: boolean;                // marcado como "não se aplica": sai da pontuação máxima (Art. 7º e 14, § 1º)
}
export interface ResultadoGrupo { max: number; atual: number; expectativa: number; meta: number }
export interface ResultadoEixo extends ResultadoGrupo { eixo: Eixo | null; criterios: ResultadoCriterio[] }
export interface PontoSerie { mes: string; atual: number; expectativa: number }

export interface Resultado {
  criterios: ResultadoCriterio[];      // critérios principais do ramo
  subpremios: { id: string; nome: string; criterios: ResultadoCriterio[]; total: ResultadoGrupo }[];
  total: ResultadoGrupo;
  eixos: ResultadoEixo[];
  meses: string[];                     // competências do certame até hoje
  serie: PontoSerie[];
  selos: Selo[];                       // limiares do tribunal (faixas do Art. 14 por ramo/porte, se houver)
  seloAtual: Selo | null;
  seloProjetado: Selo | null;
  situacoes: Record<Situacao, number>;
}

export const percentual = (v: number, max: number) => (max > 0 ? (v / max) * 100 : 0);

/** Selo alcançado para um percentual (maior percentual mínimo atendido; faixas do Art. 14 exigem "acima de"). */
export function seloPara(selos: Selo[], p: number): Selo | null {
  const ord = [...selos].sort((a, b) => b.percentual_minimo - a.percentual_minimo);
  return ord.find((s) => (s.faixa ? p > Number(s.percentual_minimo) : p >= Number(s.percentual_minimo))) ?? null;
}

export interface TribunalRef { ramo: string; sigla?: string | null; porte?: string | null }

/** Selos com o limiar da categoria do tribunal (Art. 14: ramo + porte). Sem faixa, mantém o percentual padrão. */
export function selosDoTribunal(est: Pick<Estrutura, 'selos' | 'selo_faixas'>, t: TribunalRef): Selo[] {
  return est.selos.map((s) => {
    const fs = (est.selo_faixas ?? []).filter((f) => f.selo_id === s.id && f.ramo === t.ramo);
    const f = fs.find((x) => (x.porte ?? null) === (t.porte ?? null)) ?? fs.find((x) => x.porte == null) ?? fs[0];
    return f ? { ...s, percentual_minimo: Number(f.acima_de), faixa: f } : s;
  });
}

/** Pontuação máxima do critério para o tribunal: exceção por sigla prevalece sobre o ramo (null = não se aplica). */
export function maxCriterio(c: Criterio, t: TribunalRef): number | null {
  const exc = t.sigla ? c.criterio_tribunais?.find((x) => x.tribunal_sigla === t.sigla) : undefined;
  if (exc) return exc.pontuacao_maxima == null ? null : Number(exc.pontuacao_maxima);
  const r = c.criterio_ramos.find((x) => x.ramo === t.ramo);
  return r ? Number(r.pontuacao_maxima) : null;
}
export const maxNoRamo = (c: Criterio, ramo: string) => maxCriterio(c, { ramo });

/** Soma valores por requisito aplicando o teto do requisito (ex.: art. 12, VIII limitado a 30). */
function somaComTeto<T>(itens: T[], grupo: (x: T) => string, teto: (g: string) => number | null, valor: (x: T) => number): number {
  const por = new Map<string, number>();
  for (const x of itens) { const g = grupo(x); por.set(g, (por.get(g) ?? 0) + valor(x)); }
  let t = 0;
  for (const [g, v] of por) { const lim = teto(g); t += lim == null ? v : Math.min(v, lim); }
  return t;
}

/** Última medição com competência <= mes. Lista deve estar ordenada por competência. */
function ultimaAte(meds: PainelMed[], mes: string): PainelMed | null {
  let u: PainelMed | null = null;
  for (const m of meds) { if (m.competencia <= mes) u = m; else break; }
  return u;
}

export function calcular(est: Estrutura, tribunal: TribunalRef | string, painel: Painel): Resultado {
  const t: TribunalRef = typeof tribunal === 'string' ? { ramo: tribunal } : tribunal;
  const reqs = new Map((est.requisitos ?? []).map((r) => [r.id, r]));
  const fim = est.certame.data_fim < hojeISO() ? est.certame.data_fim : hojeISO();
  const meses = est.certame.data_inicio <= fim ? mesesEntre(est.certame.data_inicio, fim) : [];
  const acomp = new Map(painel.acompanhamentos.map((a) => [a.criterio_id, a]));
  const medsPor = new Map<string, PainelMed[]>();
  for (const m of painel.medicoes) {
    const l = medsPor.get(m.criterio_id) ?? [];
    l.push({ ...m, pontuacao: Number(m.pontuacao), expectativa_final: m.expectativa_final == null ? null : Number(m.expectativa_final) });
    medsPor.set(m.criterio_id, l);
  }
  for (const l of medsPor.values()) l.sort((a, b) => a.competencia.localeCompare(b.competencia));

  const montar = (c: Criterio): ResultadoCriterio | null => {
    const max = maxCriterio(c, t);
    if (max == null || !c.ativo) return null;
    const meds = medsPor.get(c.id) ?? [];
    const ult = meds.length ? meds[meds.length - 1] : null;
    const a = acomp.get(c.id);
    return {
      criterio: c, max,
      atual: ult ? ult.pontuacao : 0,
      expectativa: ult ? (ult.expectativa_final ?? ult.pontuacao) : 0,
      meta: a?.meta_pontuacao == null ? null : Number(a.meta_pontuacao),
      situacao: a?.situacao ?? 'nao_iniciado',
      ultima: ult?.competencia ?? null,
      medicoes: meds,
      unidadeCriterio: a?.unidade_criterio_id ?? null,
      unidadeInformacao: a?.unidade_informacao_id ?? null,
      requisito: c.requisito_id ? reqs.get(c.requisito_id) ?? null : null,
      parametros: c.criterio_ramos.find((x) => x.ramo === t.ramo)?.parametros ?? null,
      foraDaBase: a?.situacao === 'nao_se_aplica',
    };
  };

  const ordenar = (a: Criterio, b: Criterio) => a.ordem - b.ordem || a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true });
  const principais = est.criterios.filter((c) => !c.subpremio_id).sort(ordenar).map(montar).filter(Boolean) as ResultadoCriterio[];

  const grupo = (r: ResultadoCriterio) => r.criterio.requisito_id ?? r.criterio.id;
  const teto = (g: string) => reqs.get(g)?.teto ?? null;
  const naBase = (rs: ResultadoCriterio[]) => rs.filter((r) => !r.foraDaBase);
  const somar = (rs: ResultadoCriterio[]): ResultadoGrupo => {
    const b = naBase(rs);
    return {
      max: somaComTeto(b, grupo, teto, (r) => r.max),
      atual: somaComTeto(b, grupo, teto, (r) => r.atual),
      expectativa: somaComTeto(b, grupo, teto, (r) => r.expectativa),
      meta: somaComTeto(b, grupo, teto, (r) => r.meta ?? 0),
    };
  };

  const eixosOrd = [...est.eixos].sort((a, b) => a.ordem - b.ordem);
  const eixos: ResultadoEixo[] = eixosOrd.map((e) => {
    const cs = principais.filter((r) => r.criterio.eixo_id === e.id);
    return { eixo: e, criterios: cs, ...somar(cs) };
  }).filter((e) => e.criterios.length);
  const semEixo = principais.filter((r) => !r.criterio.eixo_id || !est.eixos.some((e) => e.id === r.criterio.eixo_id));
  if (semEixo.length) eixos.push({ eixo: null, criterios: semEixo, ...somar(semEixo) });

  const serie: PontoSerie[] = meses.map((mes) => {
    const us = naBase(principais).map((r) => ({ r, u: ultimaAte(r.medicoes, mes) }));
    return {
      mes,
      atual: somaComTeto(us, (x) => grupo(x.r), teto, (x) => x.u?.pontuacao ?? 0),
      expectativa: somaComTeto(us, (x) => grupo(x.r), teto, (x) => (x.u ? x.u.expectativa_final ?? x.u.pontuacao : 0)),
    };
  });

  const total = somar(principais);
  const subpremios = est.subpremios.map((s) => {
    const cs = est.criterios.filter((c) => c.subpremio_id === s.id).sort(ordenar).map(montar).filter(Boolean) as ResultadoCriterio[];
    return { id: s.id, nome: s.nome, criterios: cs, total: somar(cs) };
  });

  const situacoes = { nao_iniciado: 0, em_andamento: 0, em_risco: 0, concluido: 0, nao_se_aplica: 0 } as Record<Situacao, number>;
  for (const r of principais) situacoes[r.situacao]++;

  const selos = selosDoTribunal(est, t);
  return {
    criterios: principais, subpremios, total, eixos, meses, serie, selos,
    seloAtual: seloPara(selos, percentual(total.atual, total.max)),
    seloProjetado: seloPara(selos, percentual(total.expectativa, total.max)),
    situacoes,
  };
}
