// Leitura da tabela padronizada do tribunal: CSV, JSON ou planilha (matriz), colunas com nomes livres
// (mapeamento sugerido por sinônimos ou definido pelo gestor) e normalização de números e datas.
// Sem dependências do Deno: também roda no Node (testes).

export const CAMPOS = ['tribunal', 'criterio', 'data_referencia', 'valor_indicador', 'pontuacao',
  'valor_esperado', 'expectativa_final', 'feedback', 'atualizado_em'] as const;
export type Campo = typeof CAMPOS[number];
export type Mapeamento = Partial<Record<Campo, string>>;
export type Tabela = { colunas: string[]; linhas: Record<string, unknown>[] };

export interface LinhaPadrao {
  linha: number; tribunal: string | null; criterio: string | null; data_referencia: string | null;
  valor_indicador: number | null; pontuacao: number | null; valor_esperado: number | null; expectativa_final: number | null;
  feedback: string | null; atualizado_em: string | null; erro?: string;
}

/** Nome de coluna normalizado: minúsculas, sem acento, só letras/números e "_". */
export function normCol(s: unknown): string {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export const SINONIMOS: Record<Campo, string[]> = {
  tribunal: ['tribunal', 'sigla', 'sigla_tribunal', 'tribunal_sigla', 'orgao', 'sg_tribunal'],
  criterio: ['criterio', 'id_criterio', 'codigo', 'cod_criterio', 'codigo_criterio', 'id', 'item', 'id_item', 'cod_item', 'referencia', 'criterio_id'],
  data_referencia: ['data_referencia', 'dt_referencia', 'data', 'data_medicao', 'dt_medicao', 'data_apuracao', 'dt_apuracao', 'competencia', 'referencia_data', 'dt_ref'],
  valor_indicador: ['valor_indicador', 'valor', 'vl_indicador', 'indicador', 'resultado', 'valor_apurado', 'vl_apurado', 'percentual'],
  pontuacao: ['pontuacao', 'pontos', 'nota', 'pontuacao_atual', 'pts'],
  valor_esperado: ['valor_esperado', 'vl_esperado', 'meta', 'valor_meta', 'esperado'],
  expectativa_final: ['expectativa_final', 'expectativa', 'pontuacao_esperada', 'expectativa_pontuacao'],
  feedback: ['feedback', 'observacao', 'observacoes', 'comentario', 'obs', 'analise'],
  atualizado_em: ['atualizado_em', 'data_atualizacao', 'dt_atualizacao', 'updated_at', 'ultima_atualizacao', 'dt_carga', 'data_carga'],
};

/** Sugere a coluna de cada campo padrão pelos sinônimos (cada coluna usada uma vez). */
export function sugerirMapeamento(colunas: string[]): Mapeamento {
  const out: Mapeamento = {};
  const usadas = new Set<string>();
  for (const campo of CAMPOS) {
    const c = SINONIMOS[campo].find((s) => colunas.includes(s) && !usadas.has(s));
    if (c) { out[campo] = c; usadas.add(c); }
  }
  return out;
}

/** CSV com separador detectado (; , tab |), aspas e quebras de linha dentro de aspas. */
export function parseCSV(texto: string): string[][] {
  const t = texto.replace(/^﻿/, '');
  const primeira = t.split(/\r?\n/, 1)[0] ?? '';
  const cands = [';', ',', '\t', '|'];
  const sep = cands.reduce((m, c) => (primeira.split(c).length > primeira.split(m).length ? c : m), ';');
  const out: string[][] = [];
  let linha: string[] = [], campo = '', aspas = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (aspas) {
      if (ch === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); out.push(linha); linha = []; campo = '';
    } else campo += ch;
  }
  if (campo !== '' || linha.length) { linha.push(campo); out.push(linha); }
  return out.filter((l) => l.some((c) => c.trim() !== ''));
}

/** Primeira linha = cabeçalho. */
export function tabelaDeMatriz(m: unknown[][]): Tabela {
  const linhasNaoVazias = m.filter((l) => Array.isArray(l) && l.some((c) => c != null && String(c).trim() !== ''));
  if (!linhasNaoVazias.length) return { colunas: [], linhas: [] };
  const colunas = linhasNaoVazias[0].map(normCol);
  const linhas = linhasNaoVazias.slice(1).map((l) => Object.fromEntries(colunas.map((c, i) => [c, l[i] ?? null])));
  return { colunas: colunas.filter(Boolean), linhas };
}

/** JSON: lista de objetos, ou objeto com a lista (ex.: OData "value", "registros", "data", "items"). */
export function tabelaDeJSON(dados: unknown): Tabela {
  let lista: unknown = dados;
  if (lista && !Array.isArray(lista) && typeof lista === 'object') {
    const o = lista as Record<string, unknown>;
    lista = o.registros ?? o.value ?? o.data ?? o.items ?? o.rows ?? o.medicoes ?? Object.values(o).find(Array.isArray) ?? [o];
  }
  if (!Array.isArray(lista)) throw new Error('JSON sem lista de registros.');
  if (lista.length && Array.isArray(lista[0])) return tabelaDeMatriz(lista as unknown[][]);
  const linhas = (lista as Record<string, unknown>[]).filter((x) => x && typeof x === 'object')
    .map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [normCol(k), v])));
  const colunas = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
  return { colunas, linhas };
}

/** Número em formato brasileiro ou internacional ("97,35", "1.234,5", "97.35", "97,35%"). undefined = inválido. */
export function numero(v: unknown): number | null | undefined {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const bruto = String(v).trim();
  if (/^(sim|s|atendido|true|verdadeiro)$/i.test(bruto)) return 1;
  if (/^(n[aã]o|n|n[aã]o[ _]atendido|false|falso)$/i.test(bruto)) return 0;
  let s = bruto.replace(/\s|%/g, '');
  if (!s || s === '-' || /^(null|nan|na|n\/a)$/i.test(s)) return null;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

const iso = (a: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** Data: AAAA-MM-DD (com ou sem hora), DD/MM/AAAA, AAAAMMDD, data do Excel (número) ou Date. undefined = inválida. */
export function dataISO(v: unknown): string | null | undefined {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) { // série do Excel (dias desde 30/12/1899)
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    if (v > 19000101 && v < 21001231) return dataISO(String(v));
    return undefined;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  return undefined;
}

/** Data e hora em ISO; texto não reconhecido vira null (o campo é opcional). */
export function dataHoraISO(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}T${(m[4] ?? '00').padStart(2, '0')}:${m[5] ?? '00'}:${m[6] ?? '00'}-03:00`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Mapeamento efetivo: o do gestor (se a coluna existir) e, no resto, a sugestão. */
export function mapeamentoEfetivo(colunas: string[], doGestor: Mapeamento | null | undefined): Mapeamento {
  const sug = sugerirMapeamento(colunas);
  const out: Mapeamento = {};
  for (const campo of CAMPOS) {
    const g = doGestor?.[campo];
    if (g === '') continue;                         // gestor marcou "não usar"
    if (g && colunas.includes(g)) out[campo] = g;
    else if (sug[campo]) out[campo] = sug[campo];
  }
  return out;
}

/** Converte a tabela nas linhas do contrato. Lança erro se faltar coluna obrigatória. */
export function normalizarLinhas(t: Tabela, mapa: Mapeamento): LinhaPadrao[] {
  const faltam = (['criterio', 'data_referencia'] as Campo[]).filter((c) => !mapa[c]);
  if (!mapa.valor_indicador && !mapa.pontuacao) faltam.push('valor_indicador');
  if (faltam.length) {
    throw new Error(`Coluna(s) obrigatória(s) não encontrada(s): ${faltam.join(', ')}. Colunas da view: ${t.colunas.join(', ') || '(nenhuma)'}.`);
  }
  const pega = (l: Record<string, unknown>, c: Campo) => (mapa[c] ? l[mapa[c]!] : null);
  const out: LinhaPadrao[] = [];
  t.linhas.forEach((l, i) => {
    if (!Object.values(l).some((v) => v != null && String(v).trim() !== '')) return;
    const erros: string[] = [];
    const num = (c: Campo) => {
      const v = numero(pega(l, c));
      if (v === undefined) { erros.push(`${c} inválido (“${String(pega(l, c)).slice(0, 30)}”)`); return null; }
      return v;
    };
    const data = dataISO(pega(l, 'data_referencia'));
    if (data === undefined) erros.push(`data_referencia inválida (“${String(pega(l, 'data_referencia')).slice(0, 30)}”)`);
    const texto = (c: Campo) => { const v = pega(l, c); return v == null || String(v).trim() === '' ? null : String(v).trim(); };
    const linha: LinhaPadrao = {
      linha: i + 2, // linha da planilha (1 = cabeçalho)
      tribunal: texto('tribunal'), criterio: texto('criterio'), data_referencia: data ?? null,
      valor_indicador: num('valor_indicador'), pontuacao: num('pontuacao'), valor_esperado: num('valor_esperado'),
      expectativa_final: num('expectativa_final'), feedback: texto('feedback')?.slice(0, 1000) ?? null,
      atualizado_em: dataHoraISO(pega(l, 'atualizado_em')),
    };
    if (erros.length) linha.erro = erros.join('; ');
    out.push(linha);
  });
  return out;
}

/** Texto do arquivo: UTF-8; se não for UTF-8 válido, Windows-1252 (comum em exportações de bancos legados). */
export function decodificar(buf: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

/** Formato pelo conteúdo: XLSX (zip), JSON ou CSV. */
export function detectarFormato(buf: Uint8Array): 'xlsx' | 'json' | 'csv' {
  if (buf[0] === 0x50 && buf[1] === 0x4b) return 'xlsx';
  const ini = decodificar(buf.slice(0, 200)).replace(/^﻿/, '').trimStart();
  return ini.startsWith('[') || ini.startsWith('{') ? 'json' : 'csv';
}
