// Regras do sub-prêmio: quebra o texto corrido (gerado por scripts/gerar-subpremios.py) em seções e listas legíveis.
// Formato do texto: uma linha por seção ("Cálculo: …", "No Prêmio 2027: …", "Normas: …", "Pendências do levantamento: …").

export interface ItemRegra { marcador?: string; titulo?: string; texto: string; extra?: string }
export type TipoSecao = 'calculo' | 'premio' | 'normas' | 'pendencias' | 'texto';
export interface SecaoRegras { tipo: TipoSecao; titulo: string; intro?: string; itens: ItemRegra[] }

const TITULOS: [RegExp, TipoSecao][] = [
  [/^Cálculo$/i, 'calculo'],
  [/^No Prêmio \d{4}$/i, 'premio'],
  [/^Normas$/i, 'normas'],
  [/^Pendências( do levantamento)?$/i, 'pendencias'],
];

/** Divide em `sep` só fora de parênteses e aspas. */
function dividirFora(t: string, sep: string): string[] {
  const out: string[] = [];
  let nivel = 0, aspas = false, ini = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '(' || ch === '[') nivel++;
    else if ((ch === ')' || ch === ']') && nivel > 0) nivel--;
    else if (ch === "'" && (i === 0 || /[\s(]/.test(t[i - 1]) || aspas)) aspas = !aspas;
    if (!nivel && !aspas && t.startsWith(sep, i)) { out.push(t.slice(ini, i)); ini = i + sep.length; i += sep.length - 1; }
  }
  out.push(t.slice(ini));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Etapas numeradas em sequência: "(A) … (B) …", "(1) … (2) …" ou "1) … 2) …". null se não houver ao menos duas. */
function etapas(t: string): { intro: string; itens: ItemRegra[] } | null {
  const formas: { re: RegExp; seq: (k: number) => string; rotulo: (s: string) => string }[] = [
    { re: /(^|\s)\(([A-H])\)\s/g, seq: (k) => String.fromCharCode(65 + k), rotulo: (s) => s },
    { re: /(^|\s)\((\d{1,2})\)\s/g, seq: (k) => String(k + 1), rotulo: (s) => s },
    { re: /(^|\s)(\d{1,2})\)\s/g, seq: (k) => String(k + 1), rotulo: (s) => s },
  ];
  for (const f of formas) {
    const cortes: { pos: number; fim: number; rotulo: string }[] = [];
    for (const m of t.matchAll(f.re)) {
      if (m[2] !== f.seq(cortes.length)) continue;
      const pos = m.index! + m[1].length;
      cortes.push({ pos, fim: m.index! + m[0].length, rotulo: f.rotulo(m[2]) });
    }
    if (cortes.length < 2) continue;
    const itens = cortes.map((c, k) => {
      const bruto = t.slice(c.fim, k + 1 < cortes.length ? cortes[k + 1].pos : undefined).trim();
      return { marcador: c.rotulo, ...rotulado(bruto, true) };
    });
    return { intro: t.slice(0, cortes[0].pos).trim().replace(/:$/, ''), itens };
  }
  return null;
}

/** "BOAS PRÁTICAS (…): texto" ou "Desempate: texto" -> título em destaque + texto. */
function rotulado(s: string, maiusculas = false): ItemRegra {
  const m = maiusculas ? s.match(/^([A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9 ]{3,}(?:\([^)]*\))?)\s*:\s+(.+)$/s) : null;
  if (m && m[1].trim().length <= 100) return { titulo: m[1].trim(), texto: m[2].trim() };
  const r = s.match(/^([^:.;()]{2,45}(?:\([^)]{1,40}\))?):\s+(.+)$/s);
  if (r && !/\d$/.test(r[1].trim())) return { titulo: r[1].trim(), texto: r[2].trim() };
  return { texto: s };
}

const ABREV = /(?:\b(?:art|arts|Art|Arts|Res|Port|Portaria|p|pp|n|nº|ex|cf|inc|Inc|Anexo|item|fl|fls|v|vs|aprox|Lei|Dec|Sr|Sra|p\.ú|p\.u)|\b[A-Z])$/;

/** Frases, sem cortar em abreviações ("art.", "Res.", "p.u."). */
export function frases(t: string): string[] {
  const partes = t.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ(])/);
  const out: string[] = [];
  for (const p of partes) {
    const ant = out[out.length - 1];
    if (ant && ABREV.test(ant.replace(/\.$/, ''))) out[out.length - 1] = ant + ' ' + p;
    else out.push(p);
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

const CODIGO = /\b\d{4}\.[A-Z]{3}\.\d{2}\.[IVXL]+(?:\.[a-z0-9]+)?\s+[–-]\s+/;

function premio(t: string): { intro: string; itens: ItemRegra[] } {
  const i = t.search(CODIGO);
  if (i < 0) return { intro: '', itens: [{ texto: t }] };
  const itens = dividirFora(t.slice(i), ' | ').map((parte): ItemRegra => {
    const cod = parte.match(CODIGO)!;
    let resto = parte.slice(cod.index! + cod[0].length);
    let extra: string | undefined;
    const mx = resto.match(/\s*\((máximo:[^)]*)\)\s*$/);
    if (mx) { extra = mx[1]; resto = resto.slice(0, mx.index); }
    const dois = resto.indexOf(': ');
    return { marcador: cod[0].replace(/\s+[–-]\s+$/, ''), titulo: dois > 0 ? resto.slice(0, dois) : undefined, texto: dois > 0 ? resto.slice(dois + 2) : resto, extra };
  });
  return { intro: t.slice(0, i).trim().replace(/\.$/, ''), itens };
}

function norma(s: string): ItemRegra {
  const m = s.match(/^(.{6,160}?)\s+[–-]\s+(.+)$/s);
  // não corta dentro de aspas ("seção 'Art. 9º - IPopRuaJud'") nem de parênteses
  const conta = (t: string, c: string) => t.split(c).length - 1;
  const ok = m && conta(m[1], "'") % 2 === 0 && conta(m[1], '(') === conta(m[1], ')');
  return ok ? { titulo: m![1], texto: m![2] } : { texto: s };
}

/** Normas vêm separadas por "; ", mas um ato pode ter "; " no meio: junta ao anterior o que é continuação dele. */
function normas(t: string): ItemRegra[] {
  const out: string[] = [];
  for (const p of dividirFora(t, '; ')) {
    if (out.length && /^(?:[a-zà-ú]|DJe|Anexo\s|\d+\s(?!º))/.test(p)) out[out.length - 1] += '; ' + p;
    else out.push(p);
  }
  return out.map(norma);
}

/** Seções das regras do sub-prêmio, na ordem de leitura: uso no Prêmio, cálculo, normas, pendências. */
export function secoesRegras(texto: string | null | undefined): SecaoRegras[] {
  if (!texto?.trim()) return [];
  const secoes: SecaoRegras[] = [];
  for (const linha of texto.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const m = linha.match(/^([^:]{3,40}):\s*(.*)$/s);
    const tipo = m ? TITULOS.find(([re]) => re.test(m[1].trim()))?.[1] : undefined;
    const corpo = tipo ? m![2] : linha;
    if (tipo === 'premio') secoes.push({ tipo, titulo: m![1].trim(), ...premio(corpo) });
    else if (tipo === 'calculo') {
      const e = etapas(corpo);
      secoes.push(e ? { tipo, titulo: 'Como é calculado', ...e } : { tipo, titulo: 'Como é calculado', itens: frases(corpo).map((f) => rotulado(f)) });
    } else if (tipo === 'normas') secoes.push({ tipo, titulo: 'Normas', itens: normas(corpo) });
    else if (tipo === 'pendencias') secoes.push({ tipo, titulo: 'Pendências do levantamento', itens: dividirFora(corpo, ' | ').map((s) => ({ texto: s })) });
    else secoes.push({ tipo: 'texto', titulo: '', itens: [{ texto: linha }] });
  }
  const ordem: TipoSecao[] = ['premio', 'calculo', 'texto', 'normas', 'pendencias'];
  return secoes.sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo));
}
