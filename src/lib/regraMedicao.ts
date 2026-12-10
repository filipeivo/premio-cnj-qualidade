/** Regras de data da medição do período (espelho de validar_regra_medicao, data_medicao_no_mes e datas_medicao da migração 033).
 *  Mensal = 1 medição por mês; quinzenal = 2. Cada uma por dia fixo do mês (31 = último dia) ou por dia da semana
 *  (1ª a 4ª ocorrência no mês; 5 = última). */
import type { MedicaoConfig } from './types';

export type Periodicidade = 'quinzenal' | 'mensal';
export type RegraMedicao = 'dia_fixo' | 'dia_semana';
export interface RegraDatas {
  periodicidade: Periodicidade;
  regra: RegraMedicao;
  dias: number[] | null;        // dia_fixo: dias do mês (1–31; 31 = último dia)
  semanas: number[] | null;     // dia_semana: ocorrências no mês (1–4; 5 = última)
  dia_semana: number | null;    // dia_semana: 0 = domingo … 6 = sábado
}

export const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
export const DIAS_SEMANA_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const ULTIMO_DIA = 31;
export const ULTIMA_SEMANA = 5;

/** "1ª", "2ª", …, "última". */
export const rotuloSemana = (s: number) => (s === ULTIMA_SEMANA ? 'última' : `${s}ª`);
/** "dia 10", "último dia". */
export const rotuloDia = (d: number) => (d >= ULTIMO_DIA ? 'último dia' : `dia ${d}`);

const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (a: number, m: number, d: number) => `${a}-${p2(m)}-${p2(d)}`;
const diasNoMes = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();
const diaDaSemana = (a: number, m: number, d: number) => new Date(Date.UTC(a, m - 1, d)).getUTCDay();

/** Configuração gravada → regra completa. Sem os campos da 033 (banco antigo), vale a regra de antes:
 *  quinzenal = dia 15 e último dia; mensal = dia da primeira medição. */
export function regraDaConfig(c: Pick<MedicaoConfig, 'periodicidade' | 'inicio'> & Partial<RegraDatas>): RegraDatas {
  const periodicidade: Periodicidade = c.periodicidade === 'mensal' ? 'mensal' : 'quinzenal';
  if (c.regra === 'dia_semana') {
    return { periodicidade, regra: 'dia_semana', dias: null, semanas: c.semanas ?? null, dia_semana: c.dia_semana ?? null };
  }
  const dias = c.dias?.length ? c.dias : periodicidade === 'quinzenal' ? [15, ULTIMO_DIA] : [Number(c.inicio.slice(8, 10))];
  return { periodicidade, regra: 'dia_fixo', dias, semanas: null, dia_semana: null };
}

/** Data da medição no mês (m = 1 a 12). valor: dia do mês (dia_fixo) ou ocorrência 1–5 (dia_semana). */
export function dataNoMes(a: number, m: number, regra: RegraMedicao, valor: number, diaSemana: number | null): string {
  const ult = diasNoMes(a, m);
  if (regra === 'dia_fixo') return iso(a, m, Math.min(valor, ult));
  const ds = diaSemana ?? 0;
  if (valor >= ULTIMA_SEMANA) return iso(a, m, ult - ((diaDaSemana(a, m, ult) - ds + 7) % 7));
  return iso(a, m, 1 + ((ds - diaDaSemana(a, m, 1) + 7) % 7) + 7 * (valor - 1));
}

/** Datas de medição da regra entre `de` e `ate` (ISO, inclusive), em ordem e sem repetição. */
export function datasMedicao(r: RegraDatas, de: string, ate: string): string[] {
  const valores = (r.regra === 'dia_fixo' ? r.dias : r.semanas) ?? [];
  if (!valores.length || !de || !ate || de > ate) return [];
  let [a, m] = de.split('-').map(Number);
  const [aFim, mFim] = ate.split('-').map(Number);
  const out = new Set<string>();
  while (a < aFim || (a === aFim && m <= mFim)) {
    for (const v of valores) {
      const d = dataNoMes(a, m, r.regra, v, r.dia_semana);
      if (d >= de && d <= ate) out.add(d);
    }
    m++; if (m > 12) { m = 1; a++; }
  }
  return [...out].sort();
}

/** Mesmas mensagens do banco (validar_regra_medicao); null = regra válida. Espera os valores em ordem crescente. */
export function validarRegra(r: RegraDatas): string | null {
  const n = r.periodicidade === 'quinzenal' ? 2 : 1;
  if (r.regra === 'dia_fixo') {
    const d = r.dias ?? [];
    if (d.length !== n) return n === 2 ? 'Informe os dois dias do mês da medição quinzenal.' : 'Informe o dia do mês da medição mensal.';
    if (d.some((x) => !Number.isInteger(x) || x < 1 || x > 31)) return 'O dia do mês vai de 1 a 31 (último dia).';
    if (n === 2 && d[1] - d[0] < 7) return 'Na medição quinzenal, os dois dias do mês precisam ter pelo menos 7 dias de distância.';
    return null;
  }
  if (r.dia_semana == null || r.dia_semana < 0 || r.dia_semana > 6) return 'Escolha o dia da semana.';
  const s = r.semanas ?? [];
  if (s.length !== n) return n === 2 ? 'Escolha as duas semanas do mês da medição quinzenal.' : 'Escolha a semana do mês da medição mensal.';
  if (s.some((x) => !Number.isInteger(x) || x < 1 || x > 5)) return 'A semana do mês vai da 1ª à 4ª, ou a última.';
  if (n === 2 && s[0] >= s[1]) return 'Escolha duas semanas diferentes do mês.';
  if (n === 2 && s[0] === 4 && s[1] === 5) return 'A 4ª e a última ocorrência caem no mesmo dia nos meses com só 4 ocorrências: escolha outra combinação.';
  return null;
}

/** "dia 15 e último dia de cada mês", "todo dia 10", "1ª e 3ª quarta-feira de cada mês", "última sexta-feira de cada mês". */
export function descreverRegra(r: RegraDatas): string {
  if (r.regra === 'dia_fixo') {
    const d = r.dias ?? [];
    if (d.length === 1) return d[0] >= ULTIMO_DIA ? 'último dia de cada mês' : `todo dia ${d[0]}`;
    return `${d.map(rotuloDia).join(' e ')} de cada mês`;
  }
  const s = (r.semanas ?? []).map(rotuloSemana).join(' e ');
  return `${s} ${DIAS_SEMANA[r.dia_semana ?? 0] ?? ''} de cada mês`;
}

/** Períodos que ficam abertos ao mesmo tempo com o prazo dado: pares [data, próxima data]. */
export function sobreposicoes(datas: string[], prazoDias: number): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 1; i < datas.length; i++) {
    const fim = new Date(datas[i - 1] + 'T12:00:00Z');
    fim.setUTCDate(fim.getUTCDate() + prazoDias - 1);
    if (fim.toISOString().slice(0, 10) >= datas[i]) out.push([datas[i - 1], datas[i]]);
  }
  return out;
}
