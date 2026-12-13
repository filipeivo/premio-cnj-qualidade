import { useState } from 'preact/hooks';
import { useAsync } from '../lib/app';
import { getIndicadorFichas } from '../lib/data';
import { num } from '../lib/format';
import type { IndicadorFicha } from '../lib/types';
import { useWidth } from './charts/base';
import { CardRecolhivel } from './ui';

const fmt = (v: number | null | undefined, unidade: string) =>
  v == null ? '—' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(v) +
    (unidade === '%' ? '%' : unidade === 'dias' ? ' dias' : unidade === 'minutos' ? ' min' : '');

/** Valor do indicador do item nas fichas avaliativas do CNJ das edições anteriores (045): série do tribunal por edição,
 *  com mediana e quartis do ramo ao fundo, e tabela com a pontuação e o trecho da ficha de cada ano. */
export function IndicadorFichas({ criterioId, tribunalId, sigla }: { criterioId: string; tribunalId: string; sigla: string }) {
  const st = useAsync(() => getIndicadorFichas(criterioId, tribunalId).catch(() => null), [criterioId, tribunalId]);
  const [aberto, setAberto] = useState<number | null>(null);
  const linhas = st.data ?? [];
  if (!linhas.length) return null; // banco sem a 045 ou item sem valor nas fichas
  // o gráfico usa a unidade da edição mais recente (o item pode ter mudado de unidade entre edições)
  const unidade = linhas[linhas.length - 1].unidade;
  const serie = linhas.filter((l) => l.unidade === unidade);
  const ult = linhas[linhas.length - 1];
  return (
    <CardRecolhivel id="indicador-fichas" rotulo="indicador nas fichas do CNJ" ajuda="criterio.indicadorFichas" flush
      titulo={<h3>Indicador nas fichas do CNJ</h3>}
      sub={`${sigla} · ${linhas.length} edição(ões), ${linhas[0].ano}–${ult.ano} · última: ${fmt(ult.valor, ult.unidade)} em ${ult.ano}`}>
      {serie.length > 1 && <div style={{ padding: '12px 16px 0' }}><Grafico serie={serie} unidade={unidade} /></div>}
      <div class="table-wrap"><table class="t">
        <thead><tr><th>Edição</th><th class="n">Valor apurado</th><th class="n">Pontos no item</th><th class="n">Mediana do ramo</th><th>Ficha</th></tr></thead>
        <tbody>{linhas.map((l) => (
          <>
            <tr key={l.ano + l.codigo}>
              <td>{l.ano}<span class="sub">{l.apelido ?? l.referencia} · {l.codigo}</span></td>
              <td class="n num">{fmt(l.valor, l.unidade)}
                {l.metodo === 'calculado' && <span class="sub" title="Calculado das contagens publicadas na ficha">calculado</span>}
                {l.fase === 'preliminar' && <span class="sub" title="A ficha teve recurso; o valor é o da fase preliminar">fase preliminar</span>}
                {l.coerente === false && <span class="sub" title="O valor não acompanha a ordem dos pontos dos demais tribunais do ramo: confira o trecho">conferir</span>}
              </td>
              <td class="n num">{l.pontos != null ? `${num(l.pontos)} / ${num(l.maximo)}` : '—'}</td>
              <td class="n num">{l.ramo ? fmt(l.ramo.mediana, l.unidade) : '—'}{l.ramo && <span class="sub">{l.ramo.n} tribunais</span>}</td>
              <td class="small"><button class="btn ghost sm" aria-expanded={aberto === l.ano} onClick={() => setAberto(aberto === l.ano ? null : l.ano)}>{aberto === l.ano ? 'ocultar trecho' : 'ver trecho'}</button></td>
            </tr>
            {aberto === l.ano && <tr><td colSpan={5}><p class="small prose" style={{ margin: 0 }}>“…{l.trecho}…”</p></td></tr>}
          </>
        ))}</tbody>
      </table></div>
      <p class="small faint" style={{ padding: '8px 16px' }}>Valores lidos dos comentários das fichas avaliativas do CNJ; a regra e o período de apuração do item podem mudar entre edições.</p>
    </CardRecolhivel>
  );
}

function Grafico({ serie, unidade }: { serie: IndicadorFicha[]; unidade: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(320);
  const H = 170, m = { t: 10, r: 16, b: 22, l: 52 };
  const iw = Math.max(40, w - m.l - m.r), ih = H - m.t - m.b;
  const vals = serie.flatMap((l) => [l.valor, l.ramo?.q1, l.ramo?.q3].filter((v): v is number => v != null).map(Number));
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) hi = lo + Math.max(1, Math.abs(lo) * 0.1);
  const folga = (hi - lo) * 0.1; lo = lo >= 0 && lo - folga < 0 ? 0 : lo - folga; hi += folga;
  const a0 = serie[0].ano, a1 = serie[serie.length - 1].ano;
  const x = (a: number) => m.l + (a1 === a0 ? iw / 2 : ((a - a0) / (a1 - a0)) * iw);
  const y = (v: number) => m.t + ih - ((v - lo) / (hi - lo)) * ih;
  const path = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('');
  const comRamo = serie.filter((l) => l.ramo);
  const faixa = comRamo.length > 1
    ? path(comRamo.map((l) => [x(l.ano), y(Number(l.ramo!.q3))] as [number, number])) + 'L' +
      path([...comRamo].reverse().map((l) => [x(l.ano), y(Number(l.ramo!.q1))] as [number, number])).slice(1) + 'Z'
    : '';
  const tk = [lo, (lo + hi) / 2, hi];
  return (
    <div class="chart" ref={ref}>
      <svg width={w} height={H} role="img" aria-label={'Valor do indicador por edição: ' + serie.map((l) => `${l.ano} ${fmt(l.valor, unidade)}`).join('; ')}>
        {tk.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text class="tick" x={m.l - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">{fmt(Math.round(t * 10) / 10, unidade).replace(' dias', 'd')}</text>
          </g>
        ))}
        {faixa && <path d={faixa} fill="var(--s3)" opacity="0.15" />}
        {comRamo.length > 1 && <path d={path(comRamo.map((l) => [x(l.ano), y(Number(l.ramo!.mediana))]))} fill="none" stroke="var(--s7)" stroke-width="1.5" stroke-dasharray="5 4" />}
        <path d={path(serie.map((l) => [x(l.ano), y(Number(l.valor))]))} fill="none" stroke="var(--s1)" stroke-width="2.5" />
        {serie.map((l) => <circle key={l.ano} cx={x(l.ano)} cy={y(Number(l.valor))} r="4" fill="var(--s1)" stroke="var(--chart-surface)" stroke-width="2"><title>{`${l.ano}: ${fmt(l.valor, unidade)}`}</title></circle>)}
        {serie.map((l) => <text key={'a' + l.ano} x={x(l.ano)} y={H - 6} text-anchor="middle">{l.ano}</text>)}
      </svg>
      <div class="small muted" style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <span><span style={{ color: 'var(--s1)' }}>●</span> Tribunal</span>
        <span><span style={{ color: 'var(--s7)' }}>- -</span> Mediana do ramo</span>
        <span><span style={{ color: 'var(--s3)', opacity: 0.5 }}>■</span> 1º a 3º quartil do ramo</span>
      </div>
    </div>
  );
}
