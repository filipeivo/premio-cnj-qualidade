import type { Criterio, Eixo, Estrutura, Painel, PainelMed, Requisito, Selo, SeloConcedido, Situacao } from './types';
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
  validadoEm: string | null;          // validado pelo gestor do Prêmio (data e hora)
  validadoPor: string | null;
  requisito: Requisito | null;
  parametros: string | null;          // regra específica do ramo do tribunal
  foraDaBase: boolean;                // "não se aplica" (ou não avaliado no resultado oficial): sai da pontuação máxima
  oficial: OficialCriterio | null;     // resultado final oficial do CNJ, quando o certame já foi apurado
}
/** Resultado oficial de um item. `conjunto` = a ficha publicou a nota só para o grupo (requisito/alínea). */
export interface OficialCriterio {
  linhaId: string; inciso: string; alinea: string; descricao: string | null; comentario: string | null;
  pontuacao: number; maximo: number; conjunto: boolean; origem: 'ficha' | 'comentario' | 'inferencia' | null;
  linhaPontuacao: number; linhaMaximo: number; itensNaLinha: number;
}
export interface ResultadoGrupo { max: number; atual: number; expectativa: number; meta: number }
export interface ResultadoEixo extends ResultadoGrupo { eixo: Eixo | null; criterios: ResultadoCriterio[] }
export interface PontoSerie { mes: string; atual: number; expectativa: number }

export interface Resultado {
  final: boolean;                      // true = resultado final oficial (fichas do CNJ), não medições mensais
  ajustesOficiais: { tipo: 'penalidade' | 'bonus'; descricao: string | null; comentario: string | null; pontuacao: number }[]; // art. 13 e pontos extras: só no total
  criterios: ResultadoCriterio[];      // critérios principais do ramo
  subpremios: { id: string; nome: string; criterios: ResultadoCriterio[]; total: ResultadoGrupo }[];
  total: ResultadoGrupo;
  eixos: ResultadoEixo[];
  meses: string[];                     // competências do certame até hoje
  serie: PontoSerie[];
  selos: Selo[];                       // limiares do tribunal (faixas por ramo e porte da edição)
  seloAtual: Selo | null;              // resultado final: o selo concedido (colocação + limiar + piso); senão, pelo limiar
  seloProjetado: Selo | null;
  concedido: SeloConcedido | null;     // apuração do resultado final oficial (colocação, concorrentes, regra aplicada)
  situacoes: Record<Situacao, number>;
}

export const percentual = (v: number, max: number) => (max > 0 ? (v / max) * 100 : 0);

/** Selo pelo limiar: maior percentual mínimo atendido (faixas exigem "acima de").
 *  Não considera colocação: até 2023 a colocação no ramo também era exigida, e de 2024 em diante ela é uma
 *  alternativa a quem não supera o limiar. O selo efetivamente concedido vem de `selos_concedidos`. */
export function seloPara(selos: Selo[], p: number): Selo | null {
  const ord = [...selos].sort((a, b) => b.percentual_minimo - a.percentual_minimo);
  return ord.find((s) => (s.faixa ? p > Number(s.percentual_minimo) : p >= Number(s.percentual_minimo))) ?? null;
}

export interface TribunalRef { ramo: string; id?: string | null; sigla?: string | null; porte?: string | null }

/** Porte do tribunal na edição (tribunal_portes); sem registro, o porte cadastrado no tribunal. */
export function porteNaEdicao(est: Pick<Estrutura, 'portes'>, tribunalId: string | undefined, porteAtual?: string | null): string | null {
  return est.portes?.find((p) => p.tribunal_id === tribunalId)?.porte ?? porteAtual ?? null;
}

/** Selos com o limiar da categoria do tribunal (ramo + porte da edição). Sem faixa, mantém o percentual padrão.
 *  Porte desconhecido em ramo dividido por porte: usa a faixa de maior limiar (os limiares de 2024 a 2027 não variam
 *  com o porte, só a colocação alternativa e o piso). */
export function selosDoTribunal(est: Pick<Estrutura, 'selos' | 'selo_faixas'>, t: TribunalRef): Selo[] {
  return est.selos.map((s) => {
    const fs = (est.selo_faixas ?? []).filter((f) => f.selo_id === s.id && f.ramo === t.ramo);
    const f = fs.find((x) => x.porte != null && x.porte === t.porte) ?? fs.find((x) => x.porte == null)
      ?? [...fs].sort((a, b) => Number(b.acima_de) - Number(a.acima_de))[0];
    return f ? { ...s, percentual_minimo: Number(f.acima_de), faixa: f } : s;
  });
}

/** Pontuação máxima do critério para o tribunal: exceção por sigla prevalece sobre o ramo (null = não se aplica). */
export function maxCriterio(c: Criterio, t: TribunalRef): number | null {
  // exceção do tribunal: pelo id (032); a sigla só vale para banco ainda sem a 032
  const exc = c.criterio_tribunais?.find((x) => (t.id && x.tribunal_id === t.id) || (t.sigla && x.tribunal_sigla === t.sigla));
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

export function calcular(est: Estrutura, tribunal: TribunalRef | string, painel: Painel, concedido: SeloConcedido | null = null): Resultado {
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

  // resultado final oficial: por item quando desdobrado; senão, a nota vale para o conjunto de itens da linha da ficha
  const oficiais = painel.oficiais ?? [];
  const final = oficiais.length > 0;
  const ofItem = new Map<string, OficialCriterio>();
  for (const l of oficiais) {
    const base = { linhaId: l.id, inciso: l.inciso, alinea: l.alinea, descricao: l.descricao, comentario: l.comentario,
      linhaPontuacao: Number(l.pontuacao), linhaMaximo: Number(l.maximo), itensNaLinha: l.criterios.length };
    if (l.itens.length) for (const i of l.itens) ofItem.set(i.criterio_id, { ...base, pontuacao: Number(i.pontuacao), maximo: Number(i.maximo), conjunto: false, origem: i.origem });
    else for (const cid of l.criterios) ofItem.set(cid, { ...base, pontuacao: Number(l.pontuacao), maximo: Number(l.maximo), conjunto: true, origem: null });
  }

  const montar = (c: Criterio): ResultadoCriterio | null => {
    const of = final ? ofItem.get(c.id) ?? null : null;
    const maxModelo = maxCriterio(c, t);
    if ((maxModelo == null && !of) || !c.ativo) return null;
    const meds = medsPor.get(c.id) ?? [];
    const ult = meds.length ? meds[meds.length - 1] : null;
    const a = acomp.get(c.id);
    const individual = of && !of.conjunto;
    const max = individual ? of.maximo : (maxModelo ?? 0);
    const pts = final ? (individual ? of.pontuacao : 0) : (ult ? ult.pontuacao : 0);
    return {
      criterio: c, max,
      atual: pts,
      expectativa: final ? pts : (ult ? (ult.expectativa_final ?? ult.pontuacao) : 0),
      meta: a?.meta_pontuacao == null ? null : Number(a.meta_pontuacao),
      situacao: a?.situacao ?? 'nao_iniciado',
      ultima: ult?.competencia ?? null,
      medicoes: meds,
      unidadeCriterio: a?.unidade_criterio_id ?? null,
      unidadeInformacao: a?.unidade_informacao_id ?? null,
      validadoEm: a?.validado_em ?? null,
      validadoPor: a?.validado_por_nome ?? null,
      requisito: c.requisito_id ? reqs.get(c.requisito_id) ?? null : null,
      parametros: c.criterio_ramos.find((x) => x.ramo === t.ramo)?.parametros ?? null,
      foraDaBase: final ? (!of || (of.conjunto ? of.linhaMaximo === 0 : of.maximo === 0)) : a?.situacao === 'nao_se_aplica',
      oficial: of,
    };
  };

  const ordenar = (a: Criterio, b: Criterio) => a.ordem - b.ordem || a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true });
  const principais = est.criterios.filter((c) => !c.subpremio_id).sort(ordenar).map(montar).filter(Boolean) as ResultadoCriterio[];

  const grupo = (r: ResultadoCriterio) => r.criterio.requisito_id ?? r.criterio.id;
  const teto = (g: string) => reqs.get(g)?.teto ?? null;
  const naBase = (rs: ResultadoCriterio[]) => rs.filter((r) => !r.foraDaBase);
  const somar = (rs: ResultadoCriterio[]): ResultadoGrupo => {
    const b = naBase(rs);
    const ind = b.filter((r) => !r.oficial?.conjunto);
    const s = {
      max: somaComTeto(ind, grupo, teto, (r) => r.max),
      atual: somaComTeto(ind, grupo, teto, (r) => r.atual),
      expectativa: somaComTeto(ind, grupo, teto, (r) => r.expectativa),
      meta: somaComTeto(ind, grupo, teto, (r) => r.meta ?? 0),
    };
    // linhas da ficha publicadas só em conjunto: entram uma vez, com a nota e o máximo oficiais
    const conj = new Map<string, OficialCriterio>();
    for (const r of b) if (r.oficial?.conjunto) conj.set(r.oficial.linhaId, r.oficial);
    for (const o of conj.values()) { s.max += o.linhaMaximo; s.atual += o.linhaPontuacao; s.expectativa += o.linhaPontuacao; }
    return s;
  };

  const eixosOrd = [...est.eixos].sort((a, b) => a.ordem - b.ordem);
  const eixos: ResultadoEixo[] = eixosOrd.map((e) => {
    const cs = principais.filter((r) => r.criterio.eixo_id === e.id);
    return { eixo: e, criterios: cs, ...somar(cs) };
  }).filter((e) => e.criterios.length);
  const semEixo = principais.filter((r) => !r.criterio.eixo_id || !est.eixos.some((e) => e.id === r.criterio.eixo_id));
  if (semEixo.length) eixos.push({ eixo: null, criterios: semEixo, ...somar(semEixo) });

  const serie: PontoSerie[] = final ? [] : meses.map((mes) => {
    const us = naBase(principais).map((r) => ({ r, u: ultimaAte(r.medicoes, mes) }));
    return {
      mes,
      atual: somaComTeto(us, (x) => grupo(x.r), teto, (x) => x.u?.pontuacao ?? 0),
      expectativa: somaComTeto(us, (x) => grupo(x.r), teto, (x) => (x.u ? x.u.expectativa_final ?? x.u.pontuacao : 0)),
    };
  });

  const total = somar(principais);
  const ajustesOficiais = oficiais.filter((l) => l.tipo === 'penalidade' || l.tipo === 'bonus')
    .map((l) => ({ tipo: l.tipo as 'penalidade' | 'bonus', descricao: l.descricao, comentario: l.comentario, pontuacao: Number(l.pontuacao) }));
  for (const a of ajustesOficiais) { total.atual += a.pontuacao; total.expectativa += a.pontuacao; }
  const subpremios = est.subpremios.map((s) => {
    const cs = est.criterios.filter((c) => c.subpremio_id === s.id).sort(ordenar).map(montar).filter(Boolean) as ResultadoCriterio[];
    return { id: s.id, nome: s.nome, criterios: cs, total: somar(cs) };
  });

  const situacoes = { nao_iniciado: 0, em_andamento: 0, em_risco: 0, concluido: 0, nao_se_aplica: 0 } as Record<Situacao, number>;
  for (const r of principais) situacoes[r.situacao]++;

  const selos = selosDoTribunal(est, t);
  const oficial = final && concedido ? concedido : null;
  return {
    final, ajustesOficiais, criterios: principais, subpremios, total, eixos, meses, serie, selos,
    seloAtual: oficial ? selos.find((s) => s.id === oficial.selo_id) ?? null : seloPara(selos, percentual(total.atual, total.max)),
    seloProjetado: seloPara(selos, percentual(total.expectativa, total.max)),
    concedido: oficial,
    situacoes,
  };
}

/** Rótulo da pontuação de um item: no resultado oficial publicado em conjunto, mostra a nota do grupo. */
export function rotuloPontuacao(r: ResultadoCriterio, num: (v: number) => string): { valor: string; sub: string | null } {
  if (r.oficial?.conjunto) {
    return { valor: '—', sub: `conjunto ${r.oficial.alinea !== '-' ? r.oficial.alinea : r.oficial.inciso}: ${num(r.oficial.linhaPontuacao)} / ${num(r.oficial.linhaMaximo)}` };
  }
  return { valor: `${num(r.atual)} / ${num(r.max)}`, sub: r.foraDaBase ? 'fora da base' : null };
}
