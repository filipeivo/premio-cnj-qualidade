const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const num = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? '—' : nf.format(v));
export const pct = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : nf1.format(v) + '%');

/** Rótulo do critério em texto: "Apelido (código)"; sem apelido, só o código. */
export const rotuloCriterio = (c: { apelido?: string | null; codigo: string }) =>
  c.apelido?.trim() ? `${c.apelido.trim()} (${c.codigo})` : c.codigo;
/** Nome curto do critério: apelido ou, na falta dele, o código. */
export const nomeCurtoCriterio = (c: { apelido?: string | null; codigo: string }) => c.apelido?.trim() || c.codigo;

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** '2026-03-01' -> 'mar' / 'mar/26' */
export const mesCurto = (iso: string, comAno = false) => {
  const [a, m] = iso.split('-');
  return MESES[+m - 1] + (comAno ? '/' + a.slice(2) : '');
};
export const mesLongo = (iso: string) => {
  const [a, m] = iso.split('-');
  return MESES_LONGOS[+m - 1] + ' de ' + a;
};
export const dataBR = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};
export const dataLocalBR = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');
export const dataHoraBR = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

/** Lista de competências (YYYY-MM-01) entre duas datas, inclusive. */
export function mesesEntre(inicio: string, fim: string): string[] {
  const out: string[] = [];
  let [a, m] = inicio.split('-').map(Number);
  const [af, mf] = fim.split('-').map(Number);
  while (a < af || (a === af && m <= mf)) {
    out.push(`${a}-${String(m).padStart(2, '0')}-01`);
    m++; if (m > 12) { m = 1; a++; }
  }
  return out;
}
export const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const competenciaAtual = () => hojeISO().slice(0, 8) + '01';
/** Soma dias a uma data ISO (AAAA-MM-DD), sem efeito de fuso horário. */
export const somarDias = (iso: string, dias: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const TEMPORALIDADE: Record<string, string> = {
  mensal: 'Mensal', bimestral: 'Bimestral', trimestral: 'Trimestral',
  semestral: 'Semestral', anual: 'Anual', unica: 'Aferição única',
};
export const SITUACAO: Record<string, string> = {
  nao_iniciado: 'Não iniciado', em_andamento: 'Em andamento', em_risco: 'Em risco',
  concluido: 'Concluído', nao_se_aplica: 'Não se aplica',
};
export const PAPEL: Record<string, string> = { admin: 'Administrador', gestor: 'Gestor do Prêmio', usuario: 'Usuário de unidade' };

/** Fonte da pontuação na medição do período. */
export const FONTE: Record<string, string> = { manual: 'Manual (unidade)', datajud: 'DataJud', tribunal: 'Sistema do tribunal' };
export const FONTE_CURTA: Record<string, string> = { manual: 'Manual', datajud: 'DataJud', tribunal: 'Sistema do tribunal' };
/** Situação do período em relação a hoje (AAAA-MM-DD). */
export const situacaoCiclo = (c: { abre_em: string; fecha_em: string }, hoje: string, reabertoAte?: string | null): 'agendado' | 'aberto' | 'encerrado' =>
  c.abre_em > hoje ? 'agendado' : (c.fecha_em >= hoje || (reabertoAte && reabertoAte >= hoje)) ? 'aberto' : 'encerrado';
/** Dias entre duas datas ISO (b - a). */
export const diasEntre = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000);
