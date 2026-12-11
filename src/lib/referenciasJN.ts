// Referências do Justiça em Números (043): regras puras usadas pelo componente ReferenciasJN.
import type { Criterio, CriterioFaixa, ReferenciaJNIndicador, Tribunal } from './types';
import { faixasDoRamo, pontosDaFaixa } from './indicador';

/** Página do tribunal no Justiça em Dados: subdomínio da UF para os tribunais de uma UF; senão, a página nacional. */
export function linkJusticaEmDados(t: Pick<Tribunal, 'uf' | 'ramo'> | null | undefined): string {
  const porUF = t?.uf && ['estadual', 'eleitoral', 'militar', 'trabalho'].includes(t.ramo);
  return porUF ? `https://${t!.uf!.toLowerCase()}.justicaemdados.org` : 'https://justicaemdados.org';
}

export interface LinhaFaixa { valor: number; rotulo: string }

/** Limites das faixas do item para o ramo, como linhas de referência no gráfico do indicador do JN.
 *  Só quando o indicador pode ser comparado com as faixas (mesma unidade e medida próxima). Cada limite leva os pontos
 *  da faixa que começa nele (no sentido do indicador). */
export function linhasDasFaixas(c: Pick<Criterio, 'criterio_indicadores' | 'criterio_faixas'>, ramo: string | null | undefined,
  max: number, ind: Pick<ReferenciaJNIndicador, 'unidade' | 'compara_faixas'>): LinhaFaixa[] {
  const ci = c.criterio_indicadores;
  if (!ind.compara_faixas || !ci || ci.tipo !== 'faixas' || ci.unidade !== ind.unidade) return [];
  const menor = ci.sentido === 'menor_melhor';
  const fs = faixasDoRamo(c, ramo);
  const porValor = new Map<number, number>();
  const marca = (v: number | null, f: CriterioFaixa) => {
    if (v == null) return;
    const p = pontosDaFaixa(f, max);
    porValor.set(v, Math.max(porValor.get(v) ?? 0, p));
  };
  for (const f of fs) marca(menor ? f.maximo : f.minimo, f);
  const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  return [...porValor.entries()].sort((a, b) => a[0] - b[0]).map(([valor, p]) => ({ valor, rotulo: `${nf.format(p)} pts` }));
}

/** Domínio do eixo y: começa em zero (ou no menor valor negativo) e inclui os valores e as linhas das faixas. */
export function dominioY(valores: number[], linhas: LinhaFaixa[], unidade: string): [number, number] {
  const todos = [...valores, ...linhas.map((l) => l.valor)];
  if (!todos.length) return [0, 1];
  const min = Math.min(0, ...todos), max = Math.max(...todos);
  if (unidade === '%' && max <= 100 && max > 60) return [min, 100];
  if (min === max) return [min, min + 1];
  return [min, max];
}

/** Anos de todos os indicadores, para o eixo x comum entre os gráficos. */
export function anosComuns(inds: Pick<ReferenciaJNIndicador, 'valores'>[]): [number, number] | null {
  const anos = inds.flatMap((i) => i.valores.map((v) => v.ano));
  return anos.length ? [Math.min(...anos), Math.max(...anos)] : null;
}

/** Ticks "redondos" entre y0 e y1 (aceita negativos; inclui o zero quando o domínio passa por ele). */
export function ticksEntre(y0: number, y1: number, n = 3): number[] {
  const bruto = (y1 - y0) / n || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto) ?? bruto;
  const out: number[] = [];
  for (let v = Math.ceil(y0 / passo - 1e-9) * passo; v <= y1 + passo * 1e-6; v += passo) out.push(Math.round(v * 1e6) / 1e6 + 0);
  return out;
}
