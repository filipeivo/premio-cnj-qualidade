// Dados ILUSTRATIVOS do laboratório (não vêm do banco): pontuação fictícia coerente com o selo oficial de cada TJ.
import { CAPITAIS } from '../data/capitais';
import { TRIBUNAIS, type Selo } from '../landing/destaques';
import { hashTexto, semente } from './base';

export const COR_SELO: Record<Selo | 'Sem selo', string> = {
  Excelência: '#9887ef', Diamante: '#3cc8e8', Ouro: '#ffb829', Prata: '#c9ccd6', 'Sem selo': '#5c5c78',
};
const FAIXA: Record<Selo | 'Sem selo', [number, number]> = {
  Excelência: [0.9, 0.97], Diamante: [0.82, 0.9], Ouro: [0.72, 0.82], Prata: [0.6, 0.72], 'Sem selo': [0.38, 0.6],
};

export interface TJ { sigla: string; uf: string; cidade: string; lat: number; lon: number; selo: Selo | 'Sem selo'; atual: number; expectativa: number }

export const TJS: TJ[] = CAPITAIS.map(([sigla, uf, cidade, lat, lon]) => {
  const selo = TRIBUNAIS.find((t) => t.sigla === sigla)?.selo ?? 'Sem selo';
  const r = semente(hashTexto(sigla));
  const [a, b] = FAIXA[selo];
  const atual = a + (b - a) * r();
  return { sigla, uf, cidade, lat, lon, selo, atual, expectativa: Math.min(0.99, atual + 0.02 + r() * 0.07) };
});

/** Série histórica ilustrativa (2019–2027) de alguns tribunais. */
export const ANOS = [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027];
export function serie(sigla: string): number[] {
  const r = semente(hashTexto(sigla + 'serie'));
  const fim = TJS.find((t) => t.sigla === sigla)?.atual ?? 0.7;
  let v = Math.max(0.3, fim - 0.25 - r() * 0.15);
  return ANOS.map((_, i) => {
    if (i === ANOS.length - 1) return fim;
    v = Math.min(0.98, Math.max(0.25, v + (fim - v) / (ANOS.length - i) + (r() - 0.45) * 0.08));
    return v;
  });
}
