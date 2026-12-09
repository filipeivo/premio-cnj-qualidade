import type { Criterio, Eixo, Estrutura, Painel, PainelMed, Selo, Situacao } from './types';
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
  seloAtual: Selo | null;
  seloProjetado: Selo | null;
  situacoes: Record<Situacao, number>;
}

export const percentual = (v: number, max: number) => (max > 0 ? (v / max) * 100 : 0);

/** Selo alcançado para um percentual (maior percentual mínimo atendido). */
export function seloPara(selos: Selo[], p: number): Selo | null {
  const ord = [...selos].sort((a, b) => b.percentual_minimo - a.percentual_minimo);
  return ord.find((s) => p >= Number(s.percentual_minimo)) ?? null;
}

export function maxNoRamo(c: Criterio, ramo: string): number | null {
  const r = c.criterio_ramos.find((x) => x.ramo === ramo);
  return r ? Number(r.pontuacao_maxima) : null;
}

/** Última medição com competência <= mes. Lista deve estar ordenada por competência. */
function ultimaAte(meds: PainelMed[], mes: string): PainelMed | null {
  let u: PainelMed | null = null;
  for (const m of meds) { if (m.competencia <= mes) u = m; else break; }
  return u;
}

export function calcular(est: Estrutura, ramo: string, painel: Painel): Resultado {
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
    const max = maxNoRamo(c, ramo);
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
    };
  };

  const ordenar = (a: Criterio, b: Criterio) => a.ordem - b.ordem || a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true });
  const principais = est.criterios.filter((c) => !c.subpremio_id).sort(ordenar).map(montar).filter(Boolean) as ResultadoCriterio[];

  const somar = (rs: ResultadoCriterio[]): ResultadoGrupo => rs.reduce(
    (acc, r) => ({ max: acc.max + r.max, atual: acc.atual + r.atual, expectativa: acc.expectativa + r.expectativa, meta: acc.meta + (r.meta ?? 0) }),
    { max: 0, atual: 0, expectativa: 0, meta: 0 });

  const eixosOrd = [...est.eixos].sort((a, b) => a.ordem - b.ordem);
  const eixos: ResultadoEixo[] = eixosOrd.map((e) => {
    const cs = principais.filter((r) => r.criterio.eixo_id === e.id);
    return { eixo: e, criterios: cs, ...somar(cs) };
  }).filter((e) => e.criterios.length);
  const semEixo = principais.filter((r) => !r.criterio.eixo_id || !est.eixos.some((e) => e.id === r.criterio.eixo_id));
  if (semEixo.length) eixos.push({ eixo: null, criterios: semEixo, ...somar(semEixo) });

  const serie: PontoSerie[] = meses.map((mes) => {
    let atual = 0, expectativa = 0;
    for (const r of principais) {
      const u = ultimaAte(r.medicoes, mes);
      if (u) { atual += u.pontuacao; expectativa += u.expectativa_final ?? u.pontuacao; }
    }
    return { mes, atual, expectativa };
  });

  const total = somar(principais);
  const subpremios = est.subpremios.map((s) => {
    const cs = est.criterios.filter((c) => c.subpremio_id === s.id).sort(ordenar).map(montar).filter(Boolean) as ResultadoCriterio[];
    return { id: s.id, nome: s.nome, criterios: cs, total: somar(cs) };
  });

  const situacoes = { nao_iniciado: 0, em_andamento: 0, em_risco: 0, concluido: 0, nao_se_aplica: 0 } as Record<Situacao, number>;
  for (const r of principais) situacoes[r.situacao]++;

  return {
    criterios: principais, subpremios, total, eixos, meses, serie,
    seloAtual: seloPara(est.selos, percentual(total.atual, total.max)),
    seloProjetado: seloPara(est.selos, percentual(total.expectativa, total.max)),
    situacoes,
  };
}
