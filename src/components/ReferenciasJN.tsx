import { useState } from 'preact/hooks';
import { useAsync } from '../lib/app';
import { getReferenciasJN } from '../lib/data';
import { dataBR } from '../lib/format';
import { enquadrar, fmtValor, rotuloFaixa } from '../lib/indicador';
import { anosComuns, dominioY, linhasDasFaixas, linkJusticaEmDados, ticksEntre, type LinhaFaixa } from '../lib/referenciasJN';
import type { Criterio, ReferenciaJNIndicador, Tribunal } from '../lib/types';
import { useWidth } from './charts/base';
import { Icon } from './icons';
import { CardRecolhivel } from './ui';

const fmt = (v: number | null | undefined, i: Pick<ReferenciaJNIndicador, 'unidade' | 'casas'>) =>
  fmtValor(v, { unidade: i.unidade, casas_decimais: i.casas, tipo: 'faixas' });

/** Série histórica do indicador do Justiça em Números (CNJ) ligado ao item, para o tribunal: um gráfico pequeno por
 *  indicador, todos com o mesmo eixo de anos e o ano sob o ponteiro sincronizado; faixas do item como linhas de
 *  referência quando comparáveis; tabela por ano-base; fonte, data da base, link e ressalva.
 *  compacto: versão para o formulário do diagnóstico e do plano de ação (sem a tabela por ano). */
export function ReferenciasJN({ c, tribunal, max, compacto = false }: {
  c: Criterio; tribunal: Tribunal; max: number; compacto?: boolean;
}) {
  const st = useAsync(() => getReferenciasJN(c.id, tribunal.id).catch(() => null), [c.id, tribunal.id]);
  const [ano, setAno] = useState<number | null>(null);
  const [tabela, setTabela] = useState(false);
  const ref = st.data;
  const inds = (ref?.indicadores ?? []).filter((i) => i.valores.length);
  if (!ref || !inds.length) return null; // banco sem a 043, item sem ligação ou tribunal sem dado no JN
  const x = anosComuns(inds)!;
  const ultimoAno = x[1];
  // um aviso por grupo; o grupo mede igual se algum indicador dele mede igual (IPC-Jus do tribunal)
  const grupos = [...new Set(inds.map((i) => i.grupo))].map((g) => {
    const doGrupo = inds.filter((i) => i.grupo === g);
    return { grupo: g, ressalva: doGrupo[0].ressalva, mede_igual: doGrupo.some((i) => i.mede_igual), igual: doGrupo.filter((i) => i.mede_igual).map((i) => i.nome) };
  });
  const igual = inds.some((i) => i.mede_igual);
  const link = linkJusticaEmDados(tribunal);
  const base = ref.base;
  const fonte = (
    <p class="small muted" style={{ margin: '8px 0 0' }}>
      Fonte: {base?.fonte ?? 'Justiça em Números (CNJ)'}{base?.data_base && <> · base de {dataBR(base.data_base)}</>} · ano = ano-base do relatório ·{' '}
      <a href={link} target="_blank" rel="noopener">ver no Justiça em Dados <Icon n="externo" style={{ width: 12, height: 12 }} /></a>
    </p>
  );

  const corpo = (
    <>
      {grupos.map((g) => (
        <div key={g.grupo} class={'alert small ' + (g.mede_igual ? 'info' : 'aviso')} style={{ marginBottom: 10 }}>
          <b>{g.mede_igual ? `Mede igual ao critério: ${g.igual.join(', ')}.` : 'Tendência, não pontuação.'}</b> {maiuscula(g.ressalva?.replace(/^(Tendência, não pontuação\.|Mesmo indicador do critério:)\s*/, '') ?? '')}
        </div>
      ))}
      <div class="grid g3" style={{ gap: '12px' }}>
        {inds.map((i) => (
          <MiniSerie key={i.codigo} i={i} x={x} ano={ano} setAno={setAno} c={c} ramo={tribunal.ramo} max={max} />
        ))}
      </div>
      {!compacto && (
        <div style={{ marginTop: 10 }}>
          <button type="button" class="btn ghost sm" aria-expanded={tabela} onClick={() => setTabela(!tabela)}>
            {tabela ? 'Ocultar tabela por ano-base' : 'Ver tabela por ano-base'}
          </button>
          {tabela && <TabelaAnos inds={inds} x={x} />}
        </div>
      )}
      {fonte}
    </>
  );

  return (
    <CardRecolhivel id={compacto ? 'referencias-jn-form' : 'referencias-jn'} rotulo="referência no Justiça em Números"
      titulo={<h3>Referência no Justiça em Números</h3>}
      sub={`${tribunal.sigla} · ${inds.length} indicador(es), ${x[0]}–${ultimoAno} · ${igual ? 'o IPC-Jus mede igual ao critério' : 'tendência, não pontuação'}`}
      acoes={<span class={'badge' + (igual ? ' accent' : '')}>{igual ? 'mede igual' : 'tendência'}</span>}>
      {corpo}
    </CardRecolhivel>
  );
}

function MiniSerie({ i, x, ano, setAno, c, ramo, max }: {
  i: ReferenciaJNIndicador; x: [number, number]; ano: number | null; setAno: (a: number | null) => void;
  c: Criterio; ramo: string; max: number;
}) {
  const [refW, w] = useWidth<HTMLDivElement>(260);
  const H = 150, m = { t: 10, r: 52, b: 22, l: 40 };
  const iw = Math.max(40, w - m.l - m.r), ih = H - m.t - m.b;
  const linhas: LinhaFaixa[] = linhasDasFaixas(c, ramo, max, i);
  const vals = i.valores.map((v) => Number(v.valor));
  const [y0, y1] = dominioY(vals, linhas, i.unidade);
  const xs = (a: number) => m.l + (x[1] === x[0] ? iw / 2 : ((a - x[0]) / (x[1] - x[0])) * iw);
  const ys = (v: number) => m.t + ih - ((v - y0) / (y1 - y0 || 1)) * ih;
  const tk = ticksEntre(y0, y1, 3);
  const yRotulos = afastar(linhas.map((l) => ys(l.valor)), 11, m.t - 4, m.t + ih + 4);
  const porAno = new Map(i.valores.map((v) => [v.ano, Number(v.valor)]));
  const ultimo = i.valores[i.valores.length - 1];
  const foco = ano != null && porAno.has(ano) ? { ano, valor: porAno.get(ano)! } : null;
  const mostra = foco ?? { ano: ultimo.ano, valor: Number(ultimo.valor) };
  // faixa em que o valor cairia (só quando as faixas são comparáveis)
  const e = linhas.length ? enquadrar(c, ramo, max, mostra.valor) : null;
  // segmentos: interrompe a linha nos anos sem dado
  const segs: string[] = [];
  let atual = '';
  for (let a = x[0]; a <= x[1]; a++) {
    const v = porAno.get(a);
    if (v == null) { if (atual) segs.push(atual); atual = ''; continue; }
    atual += `${atual ? 'L' : 'M'}${xs(a)},${ys(v)}`;
  }
  if (atual) segs.push(atual);
  const passoX = iw / Math.max(1, x[1] - x[0]) < 26 ? Math.ceil(26 / (iw / Math.max(1, x[1] - x[0]))) : 1;
  const anoDoPonteiro = (ev: MouseEvent) => {
    const r = (ev.currentTarget as SVGRectElement).getBoundingClientRect();
    const frac = (ev.clientX - r.left) / Math.max(1, r.width);
    setAno(Math.round(x[0] + frac * (x[1] - x[0])));
  };
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'baseline' }}>
        <span class="small" style={{ fontWeight: 600 }}>{i.nome}</span>
        {i.mede_igual && <span class="badge accent" title="Mesmo indicador que o critério usa">igual ao critério</span>}
      </div>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', margin: '2px 0 4px', flexWrap: 'wrap' }}>
        <b class="num" style={{ fontSize: 18 }}>{fmt(mostra.valor, i)}</b>
        <span class="small muted">{foco ? 'em ' : ''}{mostra.ano}{e ? ` · ${e.faixa ? `faixa ${rotuloFaixa(e.faixa, c.criterio_indicadores)} (${e.pontos} pts)` : 'fora das faixas que pontuam'}${i.mede_igual ? '' : ', só referência'}` : ''}</span>
      </div>
      <div class="chart" ref={refW} onMouseLeave={() => setAno(null)}>
        <svg width={w} height={H} role="img"
          aria-label={`${i.nome}: ${i.valores.map((v) => `${v.ano} ${fmt(Number(v.valor), i)}`).join('; ')}`}>
          {tk.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={m.l + iw} y1={ys(t)} y2={ys(t)} stroke="var(--grid)" />
              <text class="tick" x={m.l - 6} y={ys(t)} text-anchor="end" dominant-baseline="middle">{fmtCurto(t, i.unidade)}</text>
            </g>
          ))}
          {linhas.map((l, k) => (
            <g key={l.valor}>
              <line x1={m.l} x2={m.l + iw} y1={ys(l.valor)} y2={ys(l.valor)} stroke="var(--s2)" stroke-width="1" stroke-dasharray="4 3" />
              <text x={m.l + iw + 4} y={yRotulos[k]} dominant-baseline="middle">{l.rotulo}</text>
            </g>
          ))}
          <line x1={m.l} x2={m.l + iw} y1={ys(Math.max(y0, 0))} y2={ys(Math.max(y0, 0))} stroke="var(--axis)" />
          {Array.from({ length: x[1] - x[0] + 1 }, (_, k) => x[0] + k).filter((a, k) => k % passoX === 0 || a === x[1]).map((a) => (
            <text key={a} x={xs(a)} y={H - 6} text-anchor="middle">{String(a).slice(2)}</text>
          ))}
          {ano != null && ano >= x[0] && ano <= x[1] && <line x1={xs(ano)} x2={xs(ano)} y1={m.t} y2={m.t + ih} stroke="var(--axis)" />}
          {segs.map((d, k) => <path key={k} d={d} fill="none" stroke="var(--s1)" stroke-width="2" />)}
          {i.valores.length === 1 && <circle cx={xs(ultimo.ano)} cy={ys(Number(ultimo.valor))} r="4" fill="var(--s1)" />}
          <circle cx={xs(mostra.ano)} cy={ys(mostra.valor)} r="4" fill="var(--s1)" stroke="var(--chart-surface)" stroke-width="2" />
          <rect x={m.l} y={m.t} width={iw} height={ih} fill="transparent" onMouseMove={anoDoPonteiro} />
        </svg>
      </div>
    </div>
  );
}

/** Afasta rótulos verticais que ficariam a menos de `min` px um do outro, sem sair de [topo, base]. */
function afastar(ys: number[], min: number, topo: number, base: number): number[] {
  const ordem = ys.map((y, k) => ({ y, k })).sort((a, b) => a.y - b.y);
  for (let j = 1; j < ordem.length; j++) ordem[j].y = Math.max(ordem[j].y, ordem[j - 1].y + min);
  const excesso = ordem.length ? ordem[ordem.length - 1].y - base : 0;
  if (excesso > 0) for (const o of ordem) o.y = Math.max(topo, o.y - excesso);
  for (let j = ordem.length - 2; j >= 0; j--) ordem[j].y = Math.min(ordem[j].y, ordem[j + 1].y - min);
  const out: number[] = [];
  for (const o of ordem) out[o.k] = o.y;
  return out;
}

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const fmtCurto = (v: number, unidade: string) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: Math.abs(v) < 10 && v % 1 ? 1 : 0 }).format(v) + (unidade === '%' ? '%' : '');

function TabelaAnos({ inds, x }: { inds: ReferenciaJNIndicador[]; x: [number, number] }) {
  const anos = Array.from({ length: x[1] - x[0] + 1 }, (_, k) => x[1] - k);
  const mapas = inds.map((i) => new Map(i.valores.map((v) => [v.ano, Number(v.valor)])));
  return (
    <div class="table-wrap" style={{ marginTop: 8 }}><table class="t">
      <thead><tr><th>Ano-base</th>{inds.map((i) => <th key={i.codigo} class="n">{i.nome}<span class="sub">{i.variavel}</span></th>)}</tr></thead>
      <tbody>{anos.map((a) => (
        <tr key={a}><td>{a}</td>{inds.map((i, k) => <td key={i.codigo} class="n num">{fmt(mapas[k].get(a), i)}</td>)}</tr>
      ))}</tbody>
    </table></div>
  );
}
