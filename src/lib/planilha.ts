// Leitura de tabelas (CSV/TSV/colado do Excel/XLSX) para importação.
export type Celula = string | number | boolean | Date | null;

/** Parser CSV simples com detecção de separador (; , ou tab) e aspas. */
export function parseCSV(txt: string): string[][] {
  txt = txt.replace(/^﻿/, '');
  const primeira = txt.split(/\r?\n/, 1)[0] ?? '';
  const cont = (c: string) => primeira.split(c).length - 1;
  const sep = cont('\t') > 0 ? '\t' : cont(';') >= cont(',') ? ';' : ',';
  const linhas: string[][] = [];
  let campo = '', linha: string[] = [], aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (aspas) {
      if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && txt[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.some((c) => c.trim() !== '')) linhas.push(linha);
      linha = [];
    } else campo += ch;
  }
  linha.push(campo);
  if (linha.some((c) => c.trim() !== '')) linhas.push(linha);
  return linhas;
}

export async function lerArquivo(f: File): Promise<Celula[][]> {
  if (/\.xlsx$/i.test(f.name)) {
    const { readSheet } = await import('read-excel-file/browser');
    return (await readSheet(f)) as unknown as Celula[][];
  }
  if (/\.xls$/i.test(f.name)) throw new Error('Formato .xls antigo não suportado. Salve a planilha como .xlsx ou .csv.');
  return parseCSV(await f.text());
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIAS: Record<string, string[]> = {
  codigo: ['codigo', 'id', 'idcriterio', 'criterio', 'codigocriterio', 'referencia', 'item', 'artigo'],
  competencia: ['competencia', 'mes', 'mesreferencia', 'referencia', 'periodo', 'data'],
  pontuacao: ['pontuacao', 'pontos', 'nota', 'resultado', 'pontuacaomes'],
  expectativa_final: ['expectativa', 'expectativafinal', 'expectativadepontuacaofinal', 'pontuacaoesperada', 'projecao'],
  feedback: ['feedback', 'observacao', 'observacoes', 'comentario'],
  valor_indicador: ['valorindicador', 'valordoindicador', 'resultadoindicador', 'resultadodoindicador', 'valor', 'valormes'],
  valor_esperado: ['valoresperado', 'valoresperadoindicador', 'indicadoresperado', 'esperado', 'valorfinalesperado'],
};
/** Mapeia cabeçalhos para campos conhecidos. */
export function mapearCabecalho(cab: Celula[]): Record<string, number> {
  const out: Record<string, number> = {};
  cab.forEach((c, i) => {
    const n = norm(String(c ?? ''));
    for (const [campo, al] of Object.entries(ALIAS)) if (!(campo in out) && al.includes(n)) out[campo] = i;
  });
  return out;
}

/** Converte competência em YYYY-MM-01. Aceita 2026-03, 2026-03-15, 03/2026, 15/03/2026, mar/2026, Date. */
export function normCompetencia(v: Celula): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, '0')}-01`;
  if (typeof v === 'number' && v > 20000 && v < 80000) { // serial do Excel
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return normCompetencia(d);
  }
  const s = String(v).trim().toLowerCase();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-01`;
  m = s.match(/^(?:\d{1,2}[-/.])?(\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, '0')}-01`;
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  m = s.match(/^([a-zç]{3})[a-zç]*[\s/.-]*(?:de\s*)?(\d{2,4})$/);
  if (m) {
    const i = MES.indexOf(m[1]);
    if (i >= 0) return `${m[2].length === 2 ? '20' + m[2] : m[2]}-${String(i + 1).padStart(2, '0')}-01`;
  }
  return null;
}

/** Número em formato brasileiro ou internacional. */
export function normNumero(v: Celula): number | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  let s = String(v).trim().replace(/\s|%/g, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function baixarCSV(nome: string, linhas: (string | number | null)[][]) {
  const esc = (c: string | number | null) => {
    const s = c == null ? '' : String(c);
    return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const blob = new Blob(['﻿' + linhas.map((l) => l.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
