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
 *
 * Três modos, conforme os dados do certame:
 * - medicoes: há medições do período (ou mensais) — tudo acima, pela última medição;
 * - oficial: leitura do resultado oficial do CNJ (certame encerrado): nota = atual = expectativa e o que faltou está perdido;
 *   itens com nota publicada só em conjunto ficam fora das listas por item (entram no total);
 * - planejamento: certame sem medição ainda — carga por unidade, prazos de apuração e lacunas para começar o ciclo.
 */
import type { Criterio, Requisito, Selo } from './types';
import { percentual, seloPara, type Resultado, type ResultadoCriterio } from './score';
import { diasEntre } from './format';

export interface RegistroPeriodo { criterio_id: string; data: string; pontuacao: number | null; expectativa_final: number | null }
export interface VinculoStakeholder { criterio_id: string; unidade_id: string }
export interface Preenchimento { criterio_id: string; diagnostico: boolean; plano_acao: boolean }
export interface UnidadeRef { id: string; sigla: string; nome: string }

export type Enfrentamento = 'monitorar' | 'fomentar' | 'atuar';
export type SituacaoExp = 'alcancada' | 'debito' | 'zerada';
export type ModoGestao = 'medicoes' | 'oficial' | 'planejamento';
/** Janela, em dias a partir da data de referência, dos prazos de apuração "próximos". */
export const JANELA_DIAS = 90;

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
  diasParaFim: number | null;    // dias da data de referência até o fim da apuração (negativo = já terminou)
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
  atuar: number;               // itens em Atuar (expectativa ou nota zero)
  semPlano: number;            // itens sem plano de ação registrado
  semStakeholder: number;      // itens sem unidade colaboradora
  proximos: number;            // itens cuja apuração termina na janela (JANELA_DIAS)
  proximosPts: number;
}

export interface Gestao {
  modo: ModoGestao;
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
  conjunto: { linhas: number; max: number; pontos: number };   // resultado oficial publicado só em conjunto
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
  res: Resultado;                        // calcular() sobre as medições (sem o resultado oficial) ou, com `oficial`, sobre ele
  oficial?: boolean;                     // leitura do resultado oficial do CNJ (res.final)
  requisitos: Requisito[];
  periodos: RegistroPeriodo[];           // medições do período (quinzenais); vazio = usa as mensais do painel
  stakeholders: VinculoStakeholder[];
  preenchimento: Preenchimento[] | null;
  unidades: UnidadeRef[];
  hoje: string;                          // AAAA-MM-DD (data de referência quando ainda não há medição)
}

export function calcularGestao(e: EntradaGestao): Gestao {
  const { res } = e;
  const oficial = !!e.oficial && res.final;
  const reqs = new Map(e.requisitos.map((r) => [r.id, r]));
  const base = res.criterios.filter((r) => !r.foraDaBase && r.max > 0 && !(oficial && r.oficial?.conjunto));
  const ids = new Set(base.map((r) => r.criterio.id));
  const grupo = (c: Criterio) => c.requisito_id ?? c.id;
  const teto = (g: string) => reqs.get(g)?.teto ?? null;

  // registros por item: os da medição do período (quinzenais); o item sem nenhum deles usa as medições mensais do painel
  // (ex.: gravadas direto pelo gestor), para a jornada fechar com o total do painel
  const regsPor = new Map<string, RegistroPeriodo[]>();
  const doPeriodo = oficial ? [] : e.periodos.filter((p) => ids.has(p.criterio_id));
  for (const p of doPeriodo) { const l = regsPor.get(p.criterio_id) ?? []; l.push({ ...p, data: p.data.slice(0, 10) }); regsPor.set(p.criterio_id, l); }
  for (const r of base) {
    if (oficial || regsPor.has(r.criterio.id) || !r.medicoes.length) continue;
    regsPor.set(r.criterio.id, r.medicoes.map((m) => ({ criterio_id: r.criterio.id, data: m.competencia.slice(0, 10), pontuacao: m.pontuacao, expectativa_final: m.expectativa_final })));
  }
  for (const l of regsPor.values()) l.sort((a, b) => a.data.localeCompare(b.data));
  const fonte: Gestao['fonteJornada'] = doPeriodo.length ? 'periodo' : regsPor.size ? 'mensal' : 'nenhuma';
  // datas da jornada: as da medição do período; sem nenhuma, as competências mensais
  const periodos = fonte === 'periodo' ? [...new Set(doPeriodo.map((p) => p.data.slice(0, 10)))].sort()
    : [...new Set([...regsPor.values()].flatMap((l) => l.map((p) => p.data)))].sort();
  const ultimo = periodos[periodos.length - 1] ?? null;
  const anterior = periodos.length > 1 ? periodos[periodos.length - 2] : null;

  const modo: ModoGestao = oficial ? 'oficial' : fonte === 'nenhuma' ? 'planejamento' : 'medicoes';
  // data de referência: a última medição (todos os números da página são dessa medição); sem medição, hoje
  const dataRef = ultimo ?? e.hoje;
  // resultado oficial: o certame acabou, todo período de apuração está encerrado
  const encerradoEm = (c: Criterio, d: string) => oficial || (!!c.periodo_fim && c.periodo_fim < d);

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
      diasParaFim: r.criterio.periodo_fim ? diasEntre(dataRef, r.criterio.periodo_fim) : null,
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
  // resultado oficial: o teto é a própria nota (com penalidades, pontos extras e as notas publicadas em conjunto)
  const tetoGeral = oficial ? arred(res.total.atual) : tetoTotal;
  const total = {
    max: arred(res.total.max), atual: arred(res.total.atual), expectativa: arred(res.total.expectativa),
    teto: tetoGeral,
    perdido: pos(res.total.max - tetoGeral),
    vivo: pos(tetoGeral - res.total.expectativa),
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
  // resultado oficial: o selo concedido (colocação, limiar e piso), como no painel
  const seloAtual = oficial ? res.seloAtual : seloPara(res.selos, percentual(total.atual, total.max));
  const seloProjetado = oficial ? res.seloAtual : seloPara(res.selos, percentual(total.expectativa, total.max));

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
  const proximo = (i: ItemGestao) => !i.encerrado && i.diasParaFim != null && i.diasParaFim <= JANELA_DIAS;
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
      semPlano: its.filter((i) => i.plano === false).length,
      semStakeholder: its.filter((i) => !i.stakeholders.length).length,
      proximos: its.filter(proximo).length,
      proximosPts: s((i) => (proximo(i) ? i.max : 0)),
    };
  };
  const porChave = (f: (i: ItemGestao) => string[]) => {
    const m = new Map<string, ItemGestao[]>();
    for (const i of itens) for (const k of f(i)) { const l = m.get(k) ?? []; l.push(i); m.set(k, l); }
    return [...m].map(([k, its]) => agregar(k, its));
  };
  // ordem: pontos a buscar (medições), pontos perdidos (oficial) ou carga (planejamento)
  const peso = (a: Agregado) => (modo === 'oficial' ? a.perdido : modo === 'planejamento' ? a.proximosPts * 1000 + a.max : a.debito + a.vivo);
  const ordem = (a: Agregado, b: Agregado) => peso(b) - peso(a) || b.max - a.max || a.sigla.localeCompare(b.sigla, 'pt-BR');
  const unidades = porChave((i) => [i.unidade ?? '']).sort(ordem);
  const stakeholders = porChave((i) => i.stakeholders).sort(ordem);

  const linhasConj = new Map<string, { max: number; pontos: number }>();
  if (oficial) for (const r of res.criterios) if (r.oficial?.conjunto && !r.foraDaBase) linhasConj.set(r.oficial.linhaId, { max: r.oficial.linhaMaximo, pontos: r.oficial.linhaPontuacao });
  const conjunto = {
    linhas: linhasConj.size,
    max: arred([...linhasConj.values()].reduce((a, l) => a + l.max, 0)),
    pontos: arred([...linhasConj.values()].reduce((a, l) => a + l.pontos, 0)),
  };

  const g: Gestao = {
    modo, dataRef, periodos, fonteJornada: fonte, itens, total, variacaoTotal, selos, seloAtual, seloProjetado, jornada, matriz,
    unidades, stakeholders, conjunto, leitura: [],
  };
  g.leitura = leituraDoGestor(g);
  return g;
}

const fmt = (v: number) => (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const listaSiglas = (as: Agregado[]) => as.map((a) => `${a.sigla} (${fmt(a.debito)})`).join(', ');

/** Frases curtas com o que o gestor precisa decidir: selo garantido, o que recuperar e o que perseguir. */
export function leituraDoGestor(g: Gestao): string[] {
  const { total } = g;
  if (!total.max) return [];
  if (g.modo === 'oficial') return leituraOficial(g);
  if (g.modo === 'planejamento') return leituraPlanejamento(g);
  const out: string[] = [];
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

const nItens = (n: number) => `${n} ${n === 1 ? 'item' : 'itens'}`;
const pctFmt = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';

/** Resultado oficial: o selo, quanto faltou para o próximo e onde se perderam os pontos. */
function leituraOficial(g: Gestao): string[] {
  const { total } = g;
  const out = [`Resultado oficial: ${fmt(total.atual)} de ${fmt(total.max)} pontos (${pctFmt(percentual(total.atual, total.max))}), `
    + (g.seloAtual ? `selo ${g.seloAtual.nome}.` : 'sem selo.')];
  const acima = [...g.selos].reverse().find((m) => m.faltaAtual > 0);
  if (acima) out.push(`Faltaram ${fmt(acima.faltaAtual)} pontos para o limiar do ${acima.selo.nome} (${fmt(acima.limiar)}).`);
  const perdas = g.unidades.filter((u) => u.perdido > 0).slice(0, 3);
  if (total.perdido > 0) {
    out.push(`${fmt(total.perdido)} pontos não obtidos` + (perdas.length ? `; as maiores perdas por unidade: ${perdas.map((u) => `${u.sigla} (${fmt(u.perdido)})`).join(', ')}.` : '.'));
  }
  const zero = g.itens.filter((i) => i.enfrentamento === 'atuar'), parcial = g.itens.filter((i) => i.enfrentamento === 'fomentar');
  out.push(`Por item: ${nItens(zero.length)} com nota zero (${fmt(zero.reduce((a, i) => a + i.max, 0))} pontos) e ${nItens(parcial.length)} com nota parcial `
    + `(${fmt(parcial.reduce((a, i) => a + i.semExpectativa, 0))} pontos não obtidos): ponto de partida para o planejamento do próximo certame.`);
  if (g.conjunto.linhas) out.push(`${g.conjunto.linhas} nota(s) publicada(s) só em conjunto (${fmt(g.conjunto.pontos)} de ${fmt(g.conjunto.max)} pontos) entram no total, mas não nas listas por item.`);
  return out;
}

/** Início do ciclo (sem medição): limiares, prazos que vencem primeiro, carga por unidade e lacunas. */
function leituraPlanejamento(g: Gestao): string[] {
  const { total } = g;
  const out = ['Ainda não há medições neste certame: esta é a visão de planejamento do ciclo.'];
  if (g.selos.length) {
    out.push(`Máximo de ${fmt(total.max)} pontos. Limiares: ${g.selos.map((m) => `${m.selo.nome} ${fmt(m.limiar)} (pode deixar de fazer até ${fmt(total.max - m.limiar)})`).join(' · ')}.`);
  }
  const prox = g.itens.filter((i) => !i.encerrado && i.diasParaFim != null && i.diasParaFim <= JANELA_DIAS);
  if (prox.length) {
    const ate = prox.reduce((a, i) => (i.periodoFim! > a ? i.periodoFim! : a), '');
    out.push(`${nItens(prox.length)} (${fmt(prox.reduce((a, i) => a + i.max, 0))} pontos) ${prox.length === 1 ? 'encerra' : 'encerram'} a apuração até ${ate.split('-').reverse().join('/')}: `
      + 'definir plano e expectativa já, porque o que não for feito nesse prazo vira ponto perdido.');
  }
  const perd = g.itens.filter((i) => i.encerrado && i.perdido > 0);
  if (perd.length) out.push(`${nItens(perd.length)} já ${perd.length === 1 ? 'encerrou' : 'encerraram'} a apuração sem expectativa registrada (${fmt(perd.reduce((a, i) => a + i.perdido, 0))} pontos).`);
  const carga = g.unidades.filter((u) => u.chave).sort((a, b) => b.max - a.max).slice(0, 3);
  if (carga.length) out.push(`Maior carga: ${carga.map((u) => `${u.sigla} (${fmt(u.max)} pontos em ${nItens(u.itens.length)})`).join(', ')}.`);
  const semUnidade = g.itens.filter((i) => !i.unidade).length;
  const semPlano = g.itens.filter((i) => i.plano === false).length;
  const semStk = g.itens.filter((i) => !i.stakeholders.length).length;
  const lacunas = [semUnidade && `${semUnidade} sem unidade responsável`, semPlano && `${semPlano} sem plano de ação`, semStk && `${semStk} sem stakeholder`].filter(Boolean);
  if (lacunas.length) out.push(`Lacunas: ${lacunas.join(', ')} (de ${g.itens.length} itens).`);
  return out;
}
