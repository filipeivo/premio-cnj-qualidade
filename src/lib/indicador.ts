// Indicador do item: enquadramento do valor nas faixas de pontuação.
// Espelha a função pontuar_indicador do banco (025_indicadores.sql), que é quem grava a pontuação; aqui serve para a prévia.
import type { Criterio, CriterioFaixa, CriterioIndicador } from './types';

export const TIPO_INDICADOR: Record<string, string> = {
  faixas: 'Valor enquadrado em faixas', sim_nao: 'Atendido / não atendido', manual: 'Regra composta (pontuação informada)',
};

/** Indicador que calcula a pontuação (tem faixas e não é manual). */
export function indicadorCalcula(c: Pick<Criterio, 'criterio_indicadores' | 'criterio_faixas'>): boolean {
  const i = c.criterio_indicadores;
  return !!i && i.tipo !== 'manual' && (c.criterio_faixas?.length ?? 0) > 0;
}

/** Faixas que valem para o ramo: as do ramo; sem elas, as gerais. */
export function faixasDoRamo(c: Pick<Criterio, 'criterio_faixas'>, ramo: string | null | undefined): CriterioFaixa[] {
  const fs = c.criterio_faixas ?? [];
  const doRamo = ramo ? fs.filter((f) => f.ramo === ramo) : [];
  return (doRamo.length ? doRamo : fs.filter((f) => f.ramo == null)).slice().sort((a, b) => a.ordem - b.ordem);
}

/** Arredonda como o numeric do Postgres (meio para longe do zero). */
export function arredondar(v: number, casas: number): number {
  const p = 10 ** casas;
  return (Math.sign(v) * Math.round(Math.abs(v) * p + 1e-9)) / p;
}

export const naFaixa = (f: CriterioFaixa, x: number) =>
  (f.minimo == null || x > f.minimo || (f.minimo_incluso && x === f.minimo)) &&
  (f.maximo == null || x < f.maximo || (f.maximo_incluso && x === f.maximo));

export const pontosDaFaixa = (f: CriterioFaixa, max: number) => Math.min(f.pontos ?? max, max);

export interface Enquadramento {
  pontos: number;                       // pontuação pelo valor (0 fora das faixas)
  faixa: CriterioFaixa | null;          // faixa em que o valor caiu
  proxima: { faixa: CriterioFaixa; pontos: number; delta: number } | null; // próxima faixa e quanto falta (delta > 0 = aumentar)
}

/** Pontuação de um valor do indicador para o tribunal (ramo e máximo do item). null = indicador não calcula. */
export function enquadrar(c: Pick<Criterio, 'criterio_indicadores' | 'criterio_faixas'>, ramo: string | null | undefined,
  max: number | null, valor: number | null | undefined): Enquadramento | null {
  const ind = c.criterio_indicadores;
  if (!ind || ind.tipo === 'manual' || valor == null || Number.isNaN(valor) || max == null) return null;
  const fs = faixasDoRamo(c, ramo);
  if (!fs.length) return null;
  const x = arredondar(valor, ind.casas_decimais);
  const dentro = fs.filter((f) => naFaixa(f, x)).sort((a, b) => pontosDaFaixa(b, max) - pontosDaFaixa(a, max));
  const faixa = dentro[0] ?? null;
  const pontos = faixa ? pontosDaFaixa(faixa, max) : 0;
  // próxima faixa: a de menor pontuação acima da atual
  const acima = fs.filter((f) => pontosDaFaixa(f, max) > pontos).sort((a, b) => pontosDaFaixa(a, max) - pontosDaFaixa(b, max));
  const alvo = acima[0];
  let proxima: Enquadramento['proxima'] = null;
  if (alvo) {
    let delta = 0;
    if (alvo.minimo != null && (x < alvo.minimo || (x === alvo.minimo && !alvo.minimo_incluso))) delta = alvo.minimo - x;
    else if (alvo.maximo != null && (x > alvo.maximo || (x === alvo.maximo && !alvo.maximo_incluso))) delta = alvo.maximo - x;
    proxima = { faixa: alvo, pontos: pontosDaFaixa(alvo, max), delta: arredondar(delta, ind.casas_decimais) };
  }
  return { pontos, faixa, proxima };
}

const SUFIXO: Record<string, string> = { '%': '%', dias: ' dias', minutos: ' min', 'p.p.': ' p.p.' };

/** Número com a precisão do indicador e a unidade: "412 dias", "97,35%". */
export function fmtValor(v: number | null | undefined, ind: Pick<CriterioIndicador, 'unidade' | 'casas_decimais' | 'tipo'> | null | undefined): string {
  if (v == null || Number.isNaN(v)) return '—';
  if (ind?.tipo === 'sim_nao') return v >= 1 ? 'Atendido' : 'Não atendido';
  const casas = Math.max(ind?.casas_decimais ?? 2, 0);
  const n = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: casas }).format(v);
  return n + (ind ? SUFIXO[ind.unidade] ?? (ind.unidade && !['quantidade', 'índice', 'sim/não'].includes(ind.unidade) ? ' ' + ind.unidade : '') : '');
}

/** Condição da faixa em texto: "≤ 400 dias", "401 a 500 dias", "≥ 60% e < 70%", "Atendido". */
export function rotuloFaixa(f: CriterioFaixa, ind: Pick<CriterioIndicador, 'unidade' | 'casas_decimais' | 'tipo'> | null | undefined): string {
  if (ind?.tipo === 'sim_nao') return 'Atendido';
  const v = (x: number) => fmtValor(x, ind ? { ...ind, tipo: 'faixas' } : ind);
  if (f.minimo != null && f.maximo != null) {
    if (f.minimo === f.maximo) return v(f.minimo);
    if (f.minimo_incluso && f.maximo_incluso) return `${fmtValor(f.minimo, ind ? { ...ind, unidade: 'quantidade', tipo: 'faixas' } : ind)} a ${v(f.maximo)}`;
    return `${f.minimo_incluso ? '≥' : '>'} ${v(f.minimo)} e ${f.maximo_incluso ? '≤' : '<'} ${v(f.maximo)}`;
  }
  if (f.minimo != null) return `${f.minimo_incluso ? '≥' : '>'} ${v(f.minimo)}`;
  if (f.maximo != null) return `${f.maximo_incluso ? '≤' : '<'} ${v(f.maximo)}`;
  return '—';
}

/** "Para 70 pts: ≤ 400 dias (reduzir 12 dias)". */
export function textoProxima(e: Enquadramento | null, ind: CriterioIndicador | null | undefined): string | null {
  if (!e?.proxima || !ind) return null;
  const { faixa, pontos, delta } = e.proxima;
  const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  if (ind.tipo === 'sim_nao') return `Para ${nf.format(pontos)} pts: requisito atendido`;
  const passo = ind.unidade === '%' ? ' p.p.' : ind.unidade === 'dias' && Math.abs(delta) === 1 ? ' dia' : SUFIXO[ind.unidade] ?? '';
  const quanto = delta === 0 ? '' : ` (${delta > 0 ? 'aumentar' : 'reduzir'} ${nf.format(Math.abs(delta))}${passo})`;
  return `Para ${nf.format(pontos)} pts: ${rotuloFaixa(faixa, ind)}${quanto}`;
}
