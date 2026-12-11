/**
 * Gestão do Prêmio (somente gestor): leitura gerencial do acompanhamento a partir das medições.
 * Cálculo puro, sem acesso ao banco, para poder ser testado com dados de exemplo.
 *
 * Definições (por item da base do tribunal, isto é, ativo, aplicável e com máximo > 0):
 * - Débito = expectativa − atual: o que já está planejado e ainda não foi pontuado.
 * - Sem expectativa = máximo − expectativa: o que nem está planejado.
 * - Enfrentamento: Monitorar (expectativa = máximo) · Fomentar (0 < expectativa < máximo) · Atuar (expectativa = 0).
 * - Situação: Alcançada (atual ≥ expectativa) · Em débito (atual < expectativa) · Zerada (expectativa = 0).
 * - Período de apuração encerrado (periodo_fim anterior à data de referência = última medição): o que está sem expectativa
 *   já foi perdido.
 *   Teto alcançável = máximo − perdidos (com o teto de cada requisito, como no total do painel).
 */
import type { Criterio, Requisito, Selo } from './types';
import { percentual, seloPara, type Resultado, type ResultadoCriterio } from './score';

export interface RegistroPeriodo { criterio_id: string; data: string; pontuacao: number | null; expectativa_final: number | null }
export interface VinculoStakeholder { criterio_id: string; unidade_id: string }
export interface Preenchimento { criterio_id: string; diagnostico: boolean; plano_acao: boolean }
export interface UnidadeRef { id: string; sigla: string; nome: string }

export type Enfrentamento = 'monitorar' | 'fomentar' | 'atuar';
export type SituacaoExp = 'alcancada' | 'debito' | 'zerada';

export const ENFRENTAMENTO: Record<Enfrentamento, { nome: string; regra: string }> = {
  monitorar: { nome: 'Monitorar', regra: 'expectativa igual ao máximo' },
  fomentar: { nome: 'Fomentar', regra: 'expectativa acima de zero e abaixo do máximo' },
  atuar: { nome: 'Atuar', regra: 'expectativa zero' },
};
export const SITUACAO_EXP: Record<SituacaoExp, { nome: string; regra: string }> = {
  alcancada: { nome: 'Expectativa alcançada', regra: 'atual maior ou igual à expectativa' },
  debito: { nome: 'Em débito', regra: 'atual abaixo da expectativa' },
  zerada: { nome: 'Expectativa zerada', regra: 'expectativa zero' },
};

export interface ItemGestao {
  r: ResultadoCriterio;
  id: string;
  max: number;
  atual: number;
  expectativa: number;
  debito: number;
  semExpectativa: number;
  enfrentamento: Enfrentamento;
  situacao: SituacaoExp;
  periodoFim: string | null;
  encerrado: boolean;
  perdido: number;
  vivo: number;
  unidade: string | null;
  stakeholders: string[];
  diagnostico: boolean | null;   // null = preenchimento não carregado
  plano: boolean | null;
  variacaoExpectativa: number | null;   // último período − período anterior (null = sem dois períodos)
  variacaoAtual: number | null;
  semExpectativaInformada: boolean;
  semRegistroNoUltimo: boolean;
  acimaDoMaximo: boolean;
}

export interface PontoJornada { data: string; atual: number; expectativa: number; teto: number }

export interface MarcoSelo {
  selo: Selo;
  limiar: number;              // pontos do limiar (percentual × máximo); faixas exigem pontuação acima dele
  faltaAtual: number;          // pontos que faltam a partir do atual (0 = já atingido)
  faltaExpectativa: number;    // pontos que faltam a partir da expectativa
  alcancavel: boolean;         // o teto alcançável ainda chega ao limiar
}

export interface Agregado {
  chave: string;               // id da unidade ('' = sem unidade)
  sigla: string;
  nome: string;
  itens: ItemGestao[];
  max: number; atual: number; expectativa: number;
  debito: number; semExpectativa: number; perdido: number; vivo: number;
  variacaoExpectativa: number;
  emDebito: number;            // itens em débito
  atuar: number;               // itens em Atuar
}

export interface Gestao {
  dataRef: string;
  periodos: string[];          // datas das medições (do período; sem elas, as competências mensais)
  fonteJornada: 'periodo' | 'mensal' | 'nenhuma';
  itens: ItemGestao[];
  total: { max: number; atual: number; expectativa: number; teto: number; perdido: number; vivo: number; debito: number; semExpectativa: number };
  variacaoTotal: { atual: number; expectativa: number } | null;
  selos: MarcoSelo[];          // do maior limiar para o menor
  seloAtual: Selo | null;
  seloProjetado: Selo | null;
  jornada: PontoJornada[];
  matriz: Record<Enfrentamento, Record<SituacaoExp, { itens: number; pontos: number }>>;
  unidades: Agregado[];
  stakeholders: Agregado[];
  leitura: string[];
}

const arred = (v: number) => Math.round(v * 100) / 100;
const pos = (v: number) => Math.max(0, arred(v));

/** Soma por requisito com o teto do requisito (mesma regra do total do painel). */
function somaComTeto<T>(itens: T[], grupo: (x: T) => string, teto: (g: string) => number | null, valor: (x: T) => number): number {
  const por = new Map<string, number>();
  for (const x of itens) { const g = grupo(x); por.set(g, (por.get(g) ?? 0) + valor(x)); }
  let t = 0;
  for (const [g, v] of por) { const lim = teto(g); t += lim == null ? v : Math.min(v, lim); }
  return arred(t);
}

/** Última pontuação e última expectativa de cada item até a data (os campos vazios não apagam o valor anterior). */
function valoresAte(regs: RegistroPeriodo[], data: string): { pontuacao: number; expectativa: number } | null {
  let p: number | null = null, e: number | null = null, achou = false;
  for (const r of regs) {
    if (r.data > data) break;
    achou = true;
    if (r.pontuacao != null) p = Number(r.pontuacao);
    if (r.expectativa_final != null) e = Number(r.expectativa_final);
  }
  if (!achou) return null;
  return { pontuacao: p ?? 0, expectativa: e ?? p ?? 0 };
}

export interface EntradaGestao {
  res: Resultado;                        // calcular() sobre as medições (sem o resultado oficial)
  requisitos: Requisito[];
  periodos: RegistroPeriodo[];           // medições do período (quinzenais); vazio = usa as mensais do painel
  stakeholders: VinculoStakeholder[];
  preenchimento: Preenchimento[] | null;
  unidades: UnidadeRef[];
  hoje: string;                          // AAAA-MM-DD (data de referência quando ainda não há medição)
}

export function calcularGestao(e: EntradaGestao): Gestao {
  const { res } = e;
  const reqs = new Map(e.requisitos.map((r) => [r.id, r]));
  const base = res.criterios.filter((r) => !r.foraDaBase && r.max > 0);
  const ids = new Set(base.map((r) => r.criterio.id));
  const grupo = (c: Criterio) => c.requisito_id ?? c.id;
  const teto = (g: string) => reqs.get(g)?.teto ?? null;

  // registros por item: os da medição do período (quinzenais); o item sem nenhum deles usa as medições mensais do painel
  // (ex.: gravadas direto pelo gestor), para a jornada fechar com o total do painel
  const regsPor = new Map<string, RegistroPeriodo[]>();
  const doPeriodo = e.periodos.filter((p) => ids.has(p.criterio_id));
  for (const p of doPeriodo) { const l = regsPor.get(p.criterio_id) ?? []; l.push({ ...p, data: p.data.slice(0, 10) }); regsPor.set(p.criterio_id, l); }
  for (const r of base) {
    if (regsPor.has(r.criterio.id) || !r.medicoes.length) continue;
    regsPor.set(r.criterio.id, r.medicoes.map((m) => ({ criterio_id: r.criterio.id, data: m.competencia.slice(0, 10), pontuacao: m.pontuacao, expectativa_final: m.expectativa_final })));
  }
  for (const l of regsPor.values()) l.sort((a, b) => a.data.localeCompare(b.data));
  const fonte: Gestao['fonteJornada'] = doPeriodo.length ? 'periodo' : regsPor.size ? 'mensal' : 'nenhuma';
  // datas da jornada: as da medição do período; sem nenhuma, as competências mensais
  const periodos = fonte === 'periodo' ? [...new Set(doPeriodo.map((p) => p.data.slice(0, 10)))].sort()
    : [...new Set([...regsPor.values()].flatMap((l) => l.map((p) => p.data)))].sort();
  const ultimo = periodos[periodos.length - 1] ?? null;
  const anterior = periodos.length > 1 ? periodos[periodos.length - 2] : null;

  // data de referência: a última medição (todos os números da página são dessa medição); sem medição, hoje
  const dataRef = ultimo ?? e.hoje;
  const encerradoEm = (c: Criterio, d: string) => !!c.periodo_fim && c.periodo_fim < d;

  const stk = new Map<string, string[]>();
  for (const s of e.stakeholders) if (ids.has(s.criterio_id)) { const l = stk.get(s.criterio_id) ?? []; l.push(s.unidade_id); stk.set(s.criterio_id, l); }
  const pre = e.preenchimento ? new Map(e.preenchimento.map((p) => [p.criterio_id, p])) : null;

  const itens: ItemGestao[] = base.map((r) => {
    const max = Number(r.max), atual = Number(r.atual), expectativa = Number(r.expectativa);
    const semExpectativa = pos(max - expectativa);
    const encerrado = encerradoEm(r.criterio, dataRef);
    const regs = regsPor.get(r.criterio.id) ?? [];
    const vU = ultimo ? valoresAte(regs, ultimo) : null;
    const vA = anterior ? valoresAte(regs, anterior) : null;
    const p = pre?.get(r.criterio.id);
    return {
      r, id: r.criterio.id, max, atual, expectativa,
      debito: pos(expectativa - atual),
      semExpectativa,
      enfrentamento: expectativa <= 0 ? 'atuar' : expectativa >= max ? 'monitorar' : 'fomentar',
      situacao: expectativa <= 0 ? 'zerada' : atual < expectativa ? 'debito' : 'alcancada',
      periodoFim: r.criterio.periodo_fim ?? null,
      encerrado,
      perdido: encerrado ? semExpectativa : 0,
      vivo: encerrado ? 0 : semExpectativa,
      unidade: r.unidadeCriterio,
      stakeholders: stk.get(r.criterio.id) ?? [],
      diagnostico: pre ? !!p?.diagnostico : null,
      plano: pre ? !!p?.plano_acao : null,
      variacaoExpectativa: vU && vA ? arred(vU.expectativa - vA.expectativa) : null,
      variacaoAtual: vU && vA ? arred(vU.pontuacao - vA.pontuacao) : null,
      semExpectativaInformada: !r.medicoes.some((m) => m.expectativa_final != null) && !regs.some((x) => x.expectativa_final != null),
      semRegistroNoUltimo: !!ultimo && !regs.some((x) => x.data === ultimo),
      acimaDoMaximo: atual > max || expectativa > max,
    };
  });

  const somaItens = (v: (i: ItemGestao) => number) => somaComTeto(itens, (i) => grupo(i.r.criterio), teto, v);
  const tetoTotal = somaItens((i) => (i.encerrado ? Math.min(i.expectativa, i.max) : i.max));
  const total = {
    max: arred(res.total.max), atual: arred(res.total.atual), expectativa: arred(res.total.expectativa),
    teto: tetoTotal,
    perdido: pos(res.total.max - tetoTotal),
    vivo: pos(tetoTotal - res.total.expectativa),
    debito: pos(res.total.expectativa - res.total.atual),
    semExpectativa: pos(res.total.max - res.total.expectativa),
  };

  // jornada: pontuação, expectativa e teto alcançável em cada data de medição
  const jornada: PontoJornada[] = periodos.map((d) => {
    const vs = itens.map((i) => ({ i, v: valoresAte(regsPor.get(i.id) ?? [], d) }));
    const g = (x: { i: ItemGestao }) => grupo(x.i.r.criterio);
    return {
      data: d,
      atual: somaComTeto(vs, g, teto, (x) => x.v?.pontuacao ?? 0),
      expectativa: somaComTeto(vs, g, teto, (x) => x.v?.expectativa ?? 0),
      teto: somaComTeto(vs, g, teto, (x) => (encerradoEm(x.i.r.criterio, d) ? Math.min(x.v?.expectativa ?? 0, x.i.max) : x.i.max)),
    };
  });
  const variacaoTotal = jornada.length > 1
    ? { atual: arred(jornada[jornada.length - 1].atual - jornada[jornada.length - 2].atual),
        expectativa: arred(jornada[jornada.length - 1].expectativa - jornada[jornada.length - 2].expectativa) }
    : null;

  const selos: MarcoSelo[] = [...res.selos].sort((a, b) => b.percentual_minimo - a.percentual_minimo).map((s) => {
    const limiar = arred((Number(s.percentual_minimo) / 100) * total.max);
    return {
      selo: s, limiar,
      faltaAtual: pos(limiar - total.atual),
      faltaExpectativa: pos(limiar - total.expectativa),
      alcancavel: s.faixa ? total.teto > limiar : total.teto >= limiar,
    };
  });
  const seloAtual = seloPara(res.selos, percentual(total.atual, total.max));
  const seloProjetado = seloPara(res.selos, percentual(total.expectativa, total.max));

  const vazio = () => ({ itens: 0, pontos: 0 });
  const matriz = {
    monitorar: { alcancada: vazio(), debito: vazio(), zerada: vazio() },
    fomentar: { alcancada: vazio(), debito: vazio(), zerada: vazio() },
    atuar: { alcancada: vazio(), debito: vazio(), zerada: vazio() },
  } as Gestao['matriz'];
  for (const i of itens) {
    const c = matriz[i.enfrentamento][i.situacao];
    c.itens++;
    c.pontos = arred(c.pontos + i.max);
  }

  const unidadesPor = new Map(e.unidades.map((u) => [u.id, u]));
  const agregar = (chave: string, its: ItemGestao[]): Agregado => {
    const u = unidadesPor.get(chave);
    const s = (v: (i: ItemGestao) => number) => arred(its.reduce((t, i) => t + v(i), 0));
    return {
      chave, sigla: u?.sigla ?? (chave ? 'Unidade removida' : 'Sem unidade'), nome: u?.nome ?? '', itens: its,
      max: s((i) => i.max), atual: s((i) => i.atual), expectativa: s((i) => i.expectativa),
      debito: s((i) => i.debito), semExpectativa: s((i) => i.semExpectativa), perdido: s((i) => i.perdido), vivo: s((i) => i.vivo),
      variacaoExpectativa: s((i) => i.variacaoExpectativa ?? 0),
      emDebito: its.filter((i) => i.situacao === 'debito').length,
      atuar: its.filter((i) => i.enfrentamento === 'atuar').length,
    };
  };
  const porChave = (f: (i: ItemGestao) => string[]) => {
    const m = new Map<string, ItemGestao[]>();
    for (const i of itens) for (const k of f(i)) { const l = m.get(k) ?? []; l.push(i); m.set(k, l); }
    return [...m].map(([k, its]) => agregar(k, its));
  };
  const ordem = (a: Agregado, b: Agregado) => (b.debito + b.vivo) - (a.debito + a.vivo) || b.max - a.max || a.sigla.localeCompare(b.sigla, 'pt-BR');
  const unidades = porChave((i) => [i.unidade ?? '']).sort(ordem);
  const stakeholders = porChave((i) => i.stakeholders).sort(ordem);

  const g: Gestao = {
    dataRef, periodos, fonteJornada: fonte, itens, total, variacaoTotal, selos, seloAtual, seloProjetado, jornada, matriz,
    unidades, stakeholders, leitura: [],
  };
  g.leitura = leituraDoGestor(g);
  return g;
}

const fmt = (v: number) => (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const listaSiglas = (as: Agregado[]) => as.map((a) => `${a.sigla} (${fmt(a.debito)})`).join(', ');

/** Frases curtas com o que o gestor precisa decidir: selo garantido, o que recuperar e o que perseguir. */
export function leituraDoGestor(g: Gestao): string[] {
  const out: string[] = [];
  const { total } = g;
  if (!total.max) return out;
  if (!g.itens.some((i) => i.r.medicoes.length) && g.fonteJornada === 'nenhuma') {
    return ['Ainda não há medições neste certame: a leitura aparece a partir da primeira medição do período.'];
  }
  const nomeSelo = (s: Selo | null) => (s ? `selo ${s.nome}` : 'sem selo');
  const proj = g.selos.find((m) => m.selo.id === g.seloProjetado?.id) ?? null;
  out.push(`Hoje: ${fmt(total.atual)} pontos (${nomeSelo(g.seloAtual)}). Expectativa: ${fmt(total.expectativa)} pontos (${nomeSelo(g.seloProjetado)}`
    + (proj ? `, com folga de ${fmt(Math.max(0, total.expectativa - proj.limiar))} pontos).` : ').'));

  if (proj && proj.faltaAtual > 0) {
    const devedoras = g.unidades.filter((u) => u.debito > 0).slice(0, 3);
    out.push(total.debito >= proj.faltaAtual
      ? `Para garantir o ${proj.selo.nome}, é preciso recuperar ${fmt(proj.faltaAtual)} dos ${fmt(total.debito)} pontos em débito`
        + (devedoras.length ? `; o débito está em ${listaSiglas(devedoras)}.` : '.')
      : `O débito (${fmt(total.debito)} pontos) não basta para o ${proj.selo.nome}: faltam ${fmt(proj.faltaAtual)} a partir do atual.`);
  } else if (total.debito > 0) {
    out.push(`Há ${fmt(total.debito)} pontos em débito (planejados e ainda não pontuados): é a cobrança mais barata.`);
  }

  const acima = [...g.selos].reverse().find((m) => m.faltaExpectativa > 0);
  if (acima) {
    out.push(acima.alcancavel
      ? `O ${acima.selo.nome} exige ${fmt(acima.faltaExpectativa)} pontos acima da expectativa; ainda há ${fmt(total.vivo)} pontos em jogo fora dela`
        + ` (${fmt(total.vivo > 0 ? (acima.faltaExpectativa / total.vivo) * 100 : 0)}% deles).`
      : `O ${acima.selo.nome} não é mais alcançável: o teto (${fmt(total.teto)}) está abaixo do limiar (${fmt(acima.limiar)}).`);
  }
  if (total.perdido > 0) out.push(`${fmt(total.perdido)} pontos já estão perdidos (período de apuração encerrado sem expectativa).`);

  const quedas = g.unidades.filter((u) => u.variacaoExpectativa < 0).sort((a, b) => a.variacaoExpectativa - b.variacaoExpectativa).slice(0, 3);
  if (quedas.length) {
    out.push(`A expectativa caiu na última medição em ${quedas.map((u) => `${u.sigla} (${fmt(u.variacaoExpectativa)})`).join(', ')}.`);
  }
  return out;
}
