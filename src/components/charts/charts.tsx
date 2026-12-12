import { useState } from 'preact/hooks';
import { useWidth, useTip, Tip, TipLinha, ticks, compacto, corSerie, colPath, barPath, Legenda } from './base';
import { mesCurto, mesLongo, nomeCurtoCriterio, num, pct, rotuloCriterio, SITUACAO } from '../../lib/format';
import type { PontoSerie, ResultadoCriterio, ResultadoEixo } from '../../lib/score';
import type { CriterioFaixa, CriterioIndicador, Selo, Situacao } from '../../lib/types';
import { fmtValor, pontosDaFaixa } from '../../lib/indicador';
import { corSelo, corSituacao } from '../ui';

/** Corta o texto em n caracteres, com reticências. */
const curto = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

// =====================================================================
// 1) Medidor de selo — anéis concêntricos (atual × projeção) com faixas de selo
// =====================================================================
const polar = (cx: number, cy: number, r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const arco = (cx: number, cy: number, r: number, d0: number, d1: number) => {
  if (d1 - d0 < 0.01) return '';
  const [x0, y0] = polar(cx, cy, r, d0);
  const [x1, y1] = polar(cx, cy, r, d1);
  return `M${x0},${y0}A${r},${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1},${y1}`;
};

export function MedidorSelo({ atual, expectativa, max, selos }: { atual: number; expectativa: number; max: number; selos: Selo[] }) {
  const W = 300, H = 236, cx = 150, cy = 132, R1 = 104, R2 = 84, A0 = -125, A1 = 125;
  const pA = max ? Math.min(100, (atual / max) * 100) : 0;
  const pE = max ? Math.min(100, (expectativa / max) * 100) : 0;
  const ang = (p: number) => A0 + ((A1 - A0) * p) / 100;
  const ord = [...selos].sort((a, b) => a.percentual_minimo - b.percentual_minimo);
  return (
    <div class="chart" role="img" aria-label={`Pontuação atual ${pct(pA)} e projeção ${pct(pE)} do máximo de ${num(max)} pontos`}>
      <svg viewBox={`-56 0 ${W + 112} ${H}`} style={{ maxWidth: 440, margin: '0 auto' }}>
        {/* trilhos */}
        <path d={arco(cx, cy, R1, A0, A1)} stroke="var(--surface-3)" stroke-width="12" fill="none" stroke-linecap="round" />
        <path d={arco(cx, cy, R2, A0, A1)} stroke="var(--surface-3)" stroke-width="16" fill="none" stroke-linecap="round" />
        {/* faixas de selo no trilho externo */}
        {ord.map((s, i) => {
          const fim = i + 1 < ord.length ? ord[i + 1].percentual_minimo : 100;
          return <path key={s.id} d={arco(cx, cy, R1 + 13, ang(s.percentual_minimo), ang(fim))} stroke={corSelo(s.nome)} stroke-width="3" fill="none" opacity="0.9" />;
        })}
        {/* valores */}
        <path d={arco(cx, cy, R1, A0, ang(pE))} stroke="var(--s7)" stroke-width="12" fill="none" stroke-linecap="round" opacity="0.9" />
        <path d={arco(cx, cy, R2, A0, ang(pA))} stroke="var(--s1)" stroke-width="16" fill="none" stroke-linecap="round" />
        {/* marcas de selo */}
        {ord.map((s) => {
          const a = ang(s.percentual_minimo);
          const [x0, y0] = polar(cx, cy, R2 - 12, a);
          const [x1, y1] = polar(cx, cy, R1 + 16, a);
          const [tx, ty] = polar(cx, cy, R1 + 28, a);
          return (
            <g key={s.id}>
              <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--chart-surface)" stroke-width="3" />
              <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={corSelo(s.nome)} stroke-width="1.5" />
              <text x={tx} y={ty} text-anchor={a > 4 ? 'start' : a < -4 ? 'end' : 'middle'} dominant-baseline="middle" style={{ fontSize: '10.5px' }}>
                {s.nome} {Math.round(s.percentual_minimo)}%
              </text>
            </g>
          );
        })}
        <text x={cx} y={cy - 8} text-anchor="middle" style={{ fontSize: '40px', fontWeight: 600, fill: 'var(--text)', letterSpacing: '-0.03em' }}>
          {pA.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
        </text>
        <text x={cx} y={cy + 16} text-anchor="middle" style={{ fontSize: '12px' }}>{num(atual)} de {num(max)} pts</text>
        <text x={cx} y={cy + 36} text-anchor="middle" style={{ fontSize: '12px', fill: 'var(--text)' }}>projeção {pct(pE)}</text>
      </svg>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Legenda itens={[{ cor: 'var(--s1)', rotulo: 'Atual (anel interno)' }, { cor: 'var(--s7)', rotulo: 'Projeção final (anel externo)' }]} />
      </div>
    </div>
  );
}

// =====================================================================
// 2) Trajetória mensal acumulada — atual × expectativa, com linhas de selo
// =====================================================================
export function Trajetoria({ serie, mesesCertame, max, selos }: { serie: PontoSerie[]; mesesCertame: string[]; max: number; selos: Selo[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const [foco, setFoco] = useState<number | null>(null);
  const H = 260, m = { t: 14, r: 86, b: 28, l: 44 };
  const iw = Math.max(10, w - m.l - m.r), ih = H - m.t - m.b;
  const n = Math.max(1, mesesCertame.length);
  const x = (i: number) => m.l + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
  const yMax = Math.max(max, 1);
  const y = (v: number) => m.t + ih - (v / yMax) * ih;
  const tk = ticks(yMax, 4).filter((t) => t <= yMax * 1.001);
  const linha = (k: 'atual' | 'expectativa') => serie.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[k])}`).join('');
  const ult = serie.length - 1;
  const fimIdx = n - 1;
  const area = serie.length ? `${linha('atual')}L${x(ult)},${y(0)}L${x(0)},${y(0)}Z` : '';
  const passoRot = Math.ceil(n / Math.max(2, Math.floor(iw / 48)));

  return (
    <div class="chart" ref={ref} onMouseLeave={() => { esconder(); setFoco(null); }}>
      <svg width={w} height={H} role="img" aria-label="Trajetória mensal da pontuação acumulada">
        {tk.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text class="tick" x={m.l - 8} y={y(t)} text-anchor="end" dominant-baseline="middle">{compacto(t)}</text>
          </g>
        ))}
        {selos.map((s) => {
          const v = (s.percentual_minimo / 100) * max;
          return (
            <g key={s.id}>
              <line x1={m.l} x2={m.l + iw} y1={y(v)} y2={y(v)} stroke={corSelo(s.nome)} stroke-width="1" opacity="0.7" />
              <circle cx={m.l + iw + 8} cy={y(v)} r="3.5" fill={corSelo(s.nome)} />
              <text x={m.l + iw + 15} y={y(v)} dominant-baseline="middle">{s.nome}</text>
            </g>
          );
        })}
        <line x1={m.l} x2={m.l + iw} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
        {mesesCertame.map((mes, i) => (i % passoRot === 0 || i === n - 1) && (
          <text key={mes} x={x(i)} y={H - 8} text-anchor="middle">{mesCurto(mes, i === 0 || mes.endsWith('-01-01'))}</text>
        ))}
        {serie.length > 0 && <>
          <path d={area} fill="var(--s1)" opacity="0.1" />
          <path d={linha('expectativa')} fill="none" stroke="var(--s7)" stroke-width="2" stroke-linejoin="round" />
          {ult < fimIdx && (
            <path d={`M${x(ult)},${y(serie[ult].expectativa)}L${x(fimIdx)},${y(serie[ult].expectativa)}`} stroke="var(--s7)" stroke-width="2" stroke-dasharray="2 5" stroke-linecap="round" />
          )}
          <path d={linha('atual')} fill="none" stroke="var(--s1)" stroke-width="2" stroke-linejoin="round" />
          <circle cx={x(fimIdx)} cy={y(serie[ult].expectativa)} r="5" fill="var(--s7)" stroke="var(--chart-surface)" stroke-width="2" />
          <circle cx={x(ult)} cy={y(serie[ult].atual)} r="5" fill="var(--s1)" stroke="var(--chart-surface)" stroke-width="2" />
        </>}
        {foco != null && foco < serie.length && <>
          <line x1={x(foco)} x2={x(foco)} y1={m.t} y2={m.t + ih} stroke="var(--axis)" />
          <circle cx={x(foco)} cy={y(serie[foco].expectativa)} r="4.5" fill="var(--s7)" stroke="var(--chart-surface)" stroke-width="2" />
          <circle cx={x(foco)} cy={y(serie[foco].atual)} r="4.5" fill="var(--s1)" stroke="var(--chart-surface)" stroke-width="2" />
        </>}
        {mesesCertame.map((mes, i) => (
          <rect key={mes} x={x(i) - iw / n / 2} y={m.t} width={Math.max(8, iw / n)} height={ih} fill="transparent"
            onMouseMove={() => {
              setFoco(i);
              const p = serie[i];
              mostrar(x(i), y(p ? Math.max(p.atual, p.expectativa) : 0), p ? (
                <><b>{mesLongo(mes)}</b>
                  <TipLinha cor="var(--s1)" rotulo="Atual" valor={`${num(p.atual)} (${pct((p.atual / yMax) * 100)})`} />
                  <TipLinha cor="var(--s7)" rotulo="Expectativa" valor={`${num(p.expectativa)} (${pct((p.expectativa / yMax) * 100)})`} /></>
              ) : <><b>{mesLongo(mes)}</b><span class="muted">Competência futura</span></>);
            }} />
        ))}
      </svg>
      <Tip tip={tip} largura={w} />
      <Legenda itens={[{ cor: 'var(--s1)', rotulo: 'Pontuação atual', linha: true }, { cor: 'var(--s7)', rotulo: 'Expectativa de pontuação final', linha: true }]} />
    </div>
  );
}

// =====================================================================
// 3) Eixos — bullet chart (atual, expectativa e meta sobre o máximo)
// =====================================================================
export function EixosBullet({ eixos }: { eixos: ResultadoEixo[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const rot = Math.min(150, Math.max(96, w * 0.26));
  const valW = 92, rowH = 44, bh = 14;
  const bw = Math.max(40, w - rot - valW - 12);
  const H = eixos.length * rowH + 4;
  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={H} role="img" aria-label="Pontuação por eixo">
        {eixos.map((e, i) => {
          const y0 = i * rowH + 8;
          const sx = (v: number) => (e.max ? (v / e.max) * bw : 0);
          const cor = corSerie(i);
          return (
            <g key={e.eixo?.id ?? 'sem'}
              onMouseMove={() => mostrar(rot + sx(e.atual), y0, (
                <><b>{e.eixo?.nome ?? 'Sem eixo'}</b>
                  <TipLinha cor={cor} rotulo="Atual" valor={`${num(e.atual)} pts · ${pct((e.atual / e.max) * 100)}`} />
                  <TipLinha rotulo="Expectativa" valor={`${num(e.expectativa)} pts`} />
                  <TipLinha rotulo="Meta" valor={`${num(e.meta)} pts`} />
                  <TipLinha rotulo="Máximo" valor={`${num(e.max)} pts`} /></>
              ))}>
              <rect x="0" y={y0 - 6} width={w} height={rowH - 4} fill="transparent" />
              <text x="0" y={y0 + bh / 2} dominant-baseline="middle" style={{ fill: 'var(--text)', fontSize: '12.5px', fontWeight: 500 }}>{e.eixo?.nome ?? 'Sem eixo'}</text>
              <text x="0" y={y0 + bh + 11} style={{ fontSize: '11px' }}>{e.criterios.length} critérios</text>
              <rect x={rot} y={y0} width={bw} height={bh} rx="4" fill="var(--surface-3)" />
              <path d={barPath(rot, y0 + 3, sx(e.expectativa), bh - 6, 3)} fill={cor} opacity="0.3" />
              <path d={barPath(rot, y0, sx(e.atual), bh, 4)} fill={cor} />
              {e.meta > 0 && (
                <path d={`M${rot + sx(e.meta)},${y0 - 5}l4,-5h-8z`} fill="var(--text)" />
              )}
              <line x1={rot + sx(e.expectativa)} x2={rot + sx(e.expectativa)} y1={y0 - 3} y2={y0 + bh + 3} stroke="var(--text)" stroke-width="2" />
              <text class="tick" x={w} y={y0 + bh / 2} text-anchor="end" dominant-baseline="middle" style={{ fill: 'var(--text)', fontSize: '12px' }}>
                {num(e.atual)} <tspan style={{ fill: 'var(--text-3)' }}>/ {num(e.max)}</tspan>
              </text>
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
      <div class="legend">
        <span><i style={{ background: 'var(--s1)' }} />Atual</span>
        <span><i style={{ background: 'var(--s1)', opacity: 0.3 }} />Expectativa</span>
        <span><i style={{ width: 2, background: 'var(--text)' }} />Marca da expectativa</span>
        <span><svg width="10" height="8" viewBox="0 0 10 8"><path d="M5 8 9 1H1z" fill="var(--text)" /></svg>Meta</span>
      </div>
    </div>
  );
}

// =====================================================================
// 4) Mapa radial de critérios — cada fatia = um critério (ângulo ∝ peso),
//    raio preenchido ∝ % alcançado; cor = eixo
// =====================================================================
export function RadialCriterios({ eixos, onSelect, tamanhoMax = 380 }: { eixos: ResultadoEixo[]; onSelect?: (id: string) => void; tamanhoMax?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(360);
  const { tip, mostrar, esconder } = useTip();
  const S = Math.min(w, tamanhoMax), c = S / 2, r0 = S * 0.17, R = S / 2 - 6;
  const itens = eixos.flatMap((e, ei) => e.criterios.map((r) => ({ r, cor: corSerie(ei), eixo: e.eixo?.nome ?? '—' })));
  const total = itens.reduce((a, i) => a + i.r.max, 0) || 1;
  const gap = itens.length > 40 ? 0.35 : 0.8;
  let a = 0;
  const setor = (d0: number, d1: number, ri: number, ro: number) => {
    const [x0, y0] = polar(c, c, ro, d0), [x1, y1] = polar(c, c, ro, d1);
    const [x2, y2] = polar(c, c, ri, d1), [x3, y3] = polar(c, c, ri, d0);
    const lg = d1 - d0 > 180 ? 1 : 0;
    return `M${x0},${y0}A${ro},${ro} 0 ${lg} 1 ${x1},${y1}L${x2},${y2}A${ri},${ri} 0 ${lg} 0 ${x3},${y3}Z`;
  };
  const tot = eixos.reduce((s, e) => ({ a: s.a + e.atual, m: s.m + e.max }), { a: 0, m: 0 });
  return (
    <div class="chart radial" ref={ref} onMouseLeave={esconder} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1 }}>
      <svg viewBox={`0 0 ${S} ${S}`} style={{ width: S, maxWidth: '100%' }} role="img" aria-label="Mapa radial de alcance por critério">
        {[0.25, 0.5, 0.75, 1].map((f) => <circle key={f} cx={c} cy={c} r={r0 + (R - r0) * f} fill="none" stroke="var(--grid)" />)}
        {itens.map(({ r, cor, eixo }) => {
          const d0 = a + gap / 2, d1 = a + (r.max / total) * 360 - gap / 2;
          a += (r.max / total) * 360;
          const p = r.max ? Math.min(1, r.atual / r.max) : 0;
          const pe = r.max ? Math.min(1, r.expectativa / r.max) : 0;
          return (
            <g key={r.criterio.id} style={{ cursor: onSelect ? 'pointer' : 'default' }}
              onClick={() => onSelect?.(r.criterio.id)}
              onMouseMove={(ev) => {
                const box = (ref.current as HTMLDivElement).getBoundingClientRect();
                mostrar(ev.clientX - box.left, ev.clientY - box.top, (
                  <><b>{rotuloCriterio(r.criterio)}</b>
                    <div class="small muted" style={{ marginBottom: 4 }}>{r.criterio.titulo}</div>
                    <TipLinha cor={cor} rotulo={eixo} valor={`${num(r.atual)} / ${num(r.max)} pts`} />
                    <TipLinha rotulo="Alcance" valor={pct(p * 100)} />
                    <TipLinha rotulo="Expectativa" valor={`${num(r.expectativa)} pts`} /></>
                ));
              }}>
              <path d={setor(d0, d1, r0, R)} fill={cor} opacity="0.1" />
              {pe > 0 && <path d={setor(d0, d1, r0 + (R - r0) * pe - 1.5, r0 + (R - r0) * pe)} fill={cor} opacity="0.55" />}
              {p > 0 && <path d={setor(d0, d1, r0, r0 + (R - r0) * p)} fill={cor} />}
            </g>
          );
        })}
        <text x={c} y={c - 4} text-anchor="middle" style={{ fontSize: '20px', fontWeight: 600, fill: 'var(--text)' }}>{itens.length}</text>
        <text x={c} y={c + 13} text-anchor="middle" style={{ fontSize: '10.5px' }}>critérios</text>
      </svg>
      <Tip tip={tip} largura={w} />
      <Legenda itens={eixos.map((e, i) => ({ cor: corSerie(i), rotulo: `${e.eixo?.nome ?? 'Sem eixo'} · ${pct(e.max ? (e.atual / e.max) * 100 : 0)}` }))} />
      <p class="small faint" style={{ marginTop: 6, textAlign: 'center' }}>
        Ângulo = peso do critério · raio preenchido = % alcançado · contorno = expectativa · total {pct(tot.m ? (tot.a / tot.m) * 100 : 0)}
      </p>
    </div>
  );
}

// =====================================================================
// 5) Mapa de calor — critérios × competências (% da pontuação máxima)
// =====================================================================
export function MapaCalor({ eixos, meses, onSelect }: { eixos: ResultadoEixo[]; meses: string[]; onSelect?: (id: string) => void }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const labW = w < 520 ? 74 : 112, cellH = 18, gap = 2, headH = 22;
  const cw = Math.max(10, (w - labW - 4) / Math.max(1, meses.length));
  const linhas = eixos.flatMap((e, ei) => e.criterios.map((r) => ({ r, ei })));
  const H = headH + linhas.length * (cellH + gap) + eixos.length * 6;
  const nivel = (p: number) => `var(--seq-${Math.min(7, 1 + Math.floor(p * 6.999))})`;
  let y = headH;
  let eiAnt = -1;
  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={H} role="img" aria-label="Mapa de calor da pontuação mensal por critério">
        {meses.map((mes, j) => (
          <text key={mes} x={labW + j * cw + cw / 2} y={14} text-anchor="middle" style={{ fontSize: '10.5px' }}>{cw > 26 ? mesCurto(mes) : mesCurto(mes).slice(0, 1)}</text>
        ))}
        {linhas.map(({ r, ei }) => {
          if (ei !== eiAnt) { if (eiAnt >= 0) y += 6; eiAnt = ei; }
          const yy = y; y += cellH + gap;
          let ultimo: number | null = null;
          return (
            <g key={r.criterio.id} style={{ cursor: onSelect ? 'pointer' : 'default' }} onClick={() => onSelect?.(r.criterio.id)}>
              <rect x="0" y={yy} width="3" height={cellH} rx="1.5" fill={corSerie(ei)} />
              <text x="9" y={yy + cellH / 2} dominant-baseline="middle" style={{ fontSize: '11px', fill: 'var(--text)' }}>
                {curto(nomeCurtoCriterio(r.criterio).replace('Art. ', ''), w < 520 ? 11 : 17)}
              </text>
              {meses.map((mes, j) => {
                const med = r.medicoes.find((m) => m.competencia === mes);
                if (med) ultimo = med.pontuacao;
                const p = med && r.max ? med.pontuacao / r.max : null;
                return (
                  <rect key={mes} x={labW + j * cw + 1} y={yy} width={cw - gap} height={cellH} rx="3"
                    fill={p == null ? 'transparent' : nivel(p)} stroke={p == null ? 'var(--grid)' : 'none'}
                    onMouseMove={() => mostrar(labW + j * cw + cw / 2, yy, (
                      <><b>{rotuloCriterio(r.criterio)} · {mesLongo(mes)}</b>
                        <div class="small muted" style={{ marginBottom: 4 }}>{r.criterio.titulo}</div>
                        {med ? <>
                          <TipLinha rotulo="Pontuação" valor={`${num(med.pontuacao)} / ${num(r.max)}`} />
                          <TipLinha rotulo="Expectativa" valor={num(med.expectativa_final)} /></>
                          : <span class="muted">Sem medição{ultimo != null ? ` (vigente: ${num(ultimo)})` : ''}</span>}
                      </>
                    ))} />
                );
              })}
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
      <div class="legend" style={{ alignItems: 'center' }}>
        <span>% da pontuação máxima</span>
        <span style={{ gap: 2 }}>0%{[1, 2, 3, 4, 5, 6, 7].map((k) => <i key={k} style={{ background: `var(--seq-${k})`, borderRadius: 2 }} />)}100%</span>
        <span><i style={{ border: '1px solid var(--grid)', background: 'transparent' }} />sem medição no mês</span>
      </div>
    </div>
  );
}

// =====================================================================
// 6) Barra segmentada de situação
// =====================================================================
export function BarraSituacao({ situacoes }: { situacoes: Record<Situacao, number> }) {
  const ordem: Situacao[] = ['concluido', 'em_andamento', 'em_risco', 'nao_iniciado', 'nao_se_aplica'];
  const tot = ordem.reduce((a, k) => a + situacoes[k], 0) || 1;
  return (
    <div>
      <div class="anim-revelar" style={{ display: 'flex', gap: 2, height: 28, borderRadius: 4, overflow: 'hidden' }} role="img"
        aria-label={ordem.map((k) => `${SITUACAO[k]}: ${situacoes[k]}`).join(', ')}>
        {ordem.filter((k) => situacoes[k] > 0).map((k) => {
          const p = (situacoes[k] / tot) * 100;
          return (
            <div key={k} title={`${SITUACAO[k]}: ${situacoes[k]}`} style={{ width: p + '%', background: corSituacao(k), borderRadius: 4, display: 'flex', alignItems: 'center', paddingLeft: 8, color: k === 'em_risco' || k === 'em_andamento' || k === 'concluido' ? '#fff' : '#0b0b0b', fontSize: 12, fontWeight: 600, minWidth: 0 }}>
              {p > 9 ? situacoes[k] : ''}
            </div>
          );
        })}
      </div>
      <div class="legend" style={{ marginTop: 10 }}>
        {ordem.map((k) => <span key={k}><i style={{ background: corSituacao(k) }} />{SITUACAO[k]} · {situacoes[k]}</span>)}
      </div>
    </div>
  );
}

// =====================================================================
// 7) Critério — colunas mensais + linha de expectativa + meta
// =====================================================================
// =====================================================================
// 8) Sparkline (página pública)
// =====================================================================
export function Sparkline({ valores, max, w = 120, h = 32 }: { valores: number[]; max: number; w?: number; h?: number }) {
  if (valores.length < 2) return <svg width={w} height={h} />;
  const x = (i: number) => 2 + (i * (w - 6)) / (valores.length - 1);
  const y = (v: number) => h - 3 - (v / Math.max(max, 1)) * (h - 6);
  const d = valores.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
  return (
    <svg class="anim-revelar" width={w} height={h} aria-hidden="true">
      <path d={`${d}L${x(valores.length - 1)},${h}L${x(0)},${h}Z`} fill="var(--s1)" opacity="0.1" />
      <path d={d} fill="none" stroke="var(--neutral)" stroke-width="1.5" />
      <circle cx={x(valores.length - 1)} cy={y(valores[valores.length - 1])} r="3" fill="var(--s1)" />
    </svg>
  );
}

/** Ponto do histórico de pontuação: medição quinzenal (data exata) ou mensal (competência). */
export interface PontoHistorico { data: string; quinzenal: boolean; pontuacao: number | null; expectativa: number | null }

const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Histórico de pontuação do critério: uma coluna por medição quinzenal (data embaixo, mês agrupando) ou,
 *  sem quinzenas, uma por mês do certame; linha da expectativa de pontuação final, meta e máximo. */
export function HistoricoPontuacao({ r, pontos, meses }: { r: ResultadoCriterio; pontos: PontoHistorico[]; meses: string[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const lista = [...pontos].filter((p) => p.pontuacao != null || p.expectativa != null).sort((a, b) => a.data.localeCompare(b.data));
  const quinzenal = lista.some((p) => p.quinzenal);
  const slots = quinzenal
    ? lista.map((p) => ({ chave: p.data, rotulo: dataCurta(p.data), mes: p.data.slice(0, 7), ponto: p as PontoHistorico | null }))
    : meses.map((mes) => ({ chave: mes, rotulo: mesCurto(mes), mes: mes.slice(0, 7), ponto: lista.find((p) => p.data.slice(0, 7) === mes.slice(0, 7)) ?? null }));
  const H = quinzenal ? 272 : 250, m = { t: 12, r: 56, b: quinzenal ? 50 : 28, l: 40 };
  const iw = Math.max(10, w - m.l - m.r), ih = H - m.t - m.b;
  const n = Math.max(1, slots.length), band = iw / n, bw = Math.min(28, band * 0.55);
  const xc = (i: number) => m.l + band * i + band / 2;
  const yMax = Math.max(r.max, 1);
  const y = (v: number) => m.t + ih - (Math.min(v, yMax) / yMax) * ih;
  const tk = ticks(yMax, 4).filter((t) => t <= yMax * 1.001);
  const exp = slots.map((sl, i) => (sl.ponto?.expectativa != null ? [xc(i), y(sl.ponto.expectativa)] : null)).filter(Boolean) as number[][];
  // grupos de colunas do mesmo mês (rótulo do mês centralizado e divisória entre meses)
  const grupos: { mes: string; ini: number; fim: number }[] = [];
  if (quinzenal) slots.forEach((sl, i) => { const g = grupos[grupos.length - 1]; if (g && g.mes === sl.mes) g.fim = i; else grupos.push({ mes: sl.mes, ini: i, fim: i }); });
  const passoRotulo = band < 34 ? Math.ceil(34 / band) : 1;
  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={H} role="img" aria-label={`Histórico de pontuação do critério: ${lista.length} medição(ões)`}>
        {tk.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text class="tick" x={m.l - 8} y={y(t)} text-anchor="end" dominant-baseline="middle">{compacto(t)}</text>
          </g>
        ))}
        {grupos.map((g, k) => (
          <g key={g.mes}>
            {k > 0 && <line x1={m.l + band * g.ini} x2={m.l + band * g.ini} y1={m.t} y2={H - 6} stroke="var(--grid)" stroke-dasharray="2 4" />}
            <text x={(xc(g.ini) + xc(g.fim)) / 2} y={H - 8} text-anchor="middle" style={{ fontWeight: 600 }}>{mesCurto(g.mes + '-01')}</text>
          </g>
        ))}
        <line x1={m.l} x2={m.l + iw} y1={y(r.max)} y2={y(r.max)} stroke="var(--axis)" />
        <text x={m.l + iw + 6} y={y(r.max)} dominant-baseline="middle">Máx. {num(r.max)}</text>
        {r.meta != null && <>
          <line x1={m.l} x2={m.l + iw} y1={y(r.meta)} y2={y(r.meta)} stroke="var(--s2)" stroke-width="1.5" />
          <text x={m.l + iw + 6} y={y(r.meta) + (Math.abs(y(r.meta) - y(r.max)) < 12 ? 12 : 0)} dominant-baseline="middle">Meta {num(r.meta)}</text>
        </>}
        <line x1={m.l} x2={m.l + iw} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
        {slots.map((sl, i) => (
          <g key={sl.chave}>
            {sl.ponto?.pontuacao != null && sl.ponto.pontuacao > 0 && <path class="col" style={{ '--i': i }} d={colPath(xc(i) - bw / 2, y(sl.ponto.pontuacao), bw, y(0) - y(sl.ponto.pontuacao))} fill="var(--s1)" />}
            {sl.ponto?.pontuacao === 0 && <line x1={xc(i) - bw / 2} x2={xc(i) + bw / 2} y1={y(0) - 1} y2={y(0) - 1} stroke="var(--s1)" stroke-width="3" />}
            {i % passoRotulo === 0 && <text x={xc(i)} y={quinzenal ? H - 30 : H - 8} text-anchor="middle">{sl.rotulo}</text>}
          </g>
        ))}
        {exp.length > 1 && <path d={exp.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('')} fill="none" stroke="var(--s7)" stroke-width="2" />}
        {exp.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" fill="var(--s7)" stroke="var(--chart-surface)" stroke-width="2" />)}
        {slots.map((sl, i) => (
          <rect key={'h' + sl.chave} x={xc(i) - band / 2} y={m.t} width={band} height={ih} fill="transparent"
            onMouseMove={() => mostrar(xc(i), sl.ponto?.pontuacao != null ? y(sl.ponto.pontuacao) : y(0) - 20, (
              <><b>{quinzenal ? `${sl.chave.slice(8, 10)}/${sl.chave.slice(5, 7)}/${sl.chave.slice(0, 4)}` : mesLongo(sl.chave)}</b>
                {sl.ponto ? <>
                  <TipLinha cor="var(--s1)" rotulo="Pontuação" valor={num(sl.ponto.pontuacao)} />
                  <TipLinha cor="var(--s7)" rotulo="Expectativa final" valor={num(sl.ponto.expectativa)} /></>
                  : <span class="muted">Sem medição</span>}
              </>
            ))} />
        ))}
      </svg>
      <Tip tip={tip} largura={w} />
      <Legenda itens={[{ cor: 'var(--s1)', rotulo: quinzenal ? 'Pontuação na quinzena' : 'Pontuação do mês' }, { cor: 'var(--s7)', rotulo: 'Expectativa final', linha: true }, { cor: 'var(--s2)', rotulo: 'Meta', linha: true }]} />
    </div>
  );
}

/** Ponto do histórico do indicador: valor medido, valor esperado ao final e pontos da medição. */
export interface PontoIndicador { data: string; quinzenal: boolean; valor: number | null; esperado: number | null; pontuacao: number | null }

/** Histórico do indicador do critério: linha do valor medido em cada medição (quinzenal: uma por data; mensal: uma por mês
 *  do certame), linha tracejada do valor esperado ao final e, ao fundo, as faixas de pontuação do ramo. */
export function HistoricoIndicador({ ind, faixas, max, pontos, meses }: {
  ind: CriterioIndicador; faixas: CriterioFaixa[]; max: number; pontos: PontoIndicador[]; meses: string[];
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const simNao = ind.tipo === 'sim_nao';
  const lista = [...pontos].filter((p) => p.valor != null || p.esperado != null).sort((a, b) => a.data.localeCompare(b.data));
  const quinzenal = lista.some((p) => p.quinzenal);
  const slots = quinzenal
    ? lista.map((p) => ({ chave: p.data, rotulo: dataCurta(p.data), mes: p.data.slice(0, 7), ponto: p as PontoIndicador | null }))
    : meses.map((mes) => ({ chave: mes, rotulo: mesCurto(mes), mes: mes.slice(0, 7), ponto: lista.find((p) => p.data.slice(0, 7) === mes.slice(0, 7)) ?? null }));

  // eixo vertical: valores medidos, esperados e limites das faixas, com folga; Sim/Não vai de 0 a 1
  const numeros = [...lista.flatMap((p) => [p.valor, p.esperado]), ...(simNao ? [] : faixas.flatMap((f) => [f.minimo, f.maximo]))]
    .filter((v): v is number => v != null && Number.isFinite(v));
  let lo = simNao ? 0 : Math.min(...numeros), hi = simNao ? 1 : Math.max(...numeros);
  if (!numeros.length && !simNao) { lo = 0; hi = 1; }
  if (!simNao) {
    if (hi === lo) { hi = lo + Math.max(1, Math.abs(lo) * 0.1); }
    const folga = (hi - lo) * 0.08;
    lo = lo >= 0 && lo - folga < 0 ? 0 : lo - folga; hi += folga;
    const passo = (ticks(hi - lo, 4)[1] ?? 1) || 1;
    lo = Math.floor(lo / passo) * passo; hi = Math.ceil(hi / passo) * passo;
  }
  const passo = simNao ? 1 : (ticks(hi - lo, 4)[1] ?? 1) || 1;
  const tk: number[] = [];
  for (let v = lo; v <= hi + passo * 0.001; v += passo) tk.push(Math.round(v * 1e6) / 1e6);

  const H = simNao ? 170 : quinzenal ? 262 : 240, m = { t: 12, r: 64, b: quinzenal ? 50 : 28, l: simNao ? 92 : 52 };
  const iw = Math.max(10, w - m.l - m.r), ih = H - m.t - m.b;
  const n = Math.max(1, slots.length), band = iw / n;
  const xc = (i: number) => m.l + band * i + band / 2;
  const y = (v: number) => m.t + ih - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * ih;
  const linha = (pts: number[][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join('');
  const val = slots.map((sl, i) => (sl.ponto?.valor != null ? [xc(i), y(sl.ponto.valor)] : null)).filter(Boolean) as number[][];
  const esp = slots.map((sl, i) => (sl.ponto?.esperado != null ? [xc(i), y(sl.ponto.esperado)] : null)).filter(Boolean) as number[][];
  const grupos: { mes: string; ini: number; fim: number }[] = [];
  if (quinzenal) slots.forEach((sl, i) => { const g = grupos[grupos.length - 1]; if (g && g.mes === sl.mes) g.fim = i; else grupos.push({ mes: sl.mes, ini: i, fim: i }); });
  const passoRotulo = band < 34 ? Math.ceil(34 / band) : 1;
  // faixas que pontuam, ao fundo: mais forte quanto mais pontos valem
  const bandas = simNao ? [] : faixas.map((f) => {
    const a = y(f.maximo ?? hi), b = y(f.minimo ?? lo);
    return { f, top: Math.min(a, b), alt: Math.abs(b - a), pts: pontosDaFaixa(f, max) };
  }).filter((x) => x.alt > 0.5);

  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={H} role="img" aria-label={`Histórico do indicador ${ind.nome}: ${lista.filter((p) => p.valor != null).length} medição(ões) com valor`}>
        {bandas.map((b, k) => (
          <g key={b.f.id ?? k}>
            <rect x={m.l} y={b.top} width={iw} height={b.alt} fill="var(--s3)" opacity={0.04 + 0.14 * (max > 0 ? b.pts / max : 0)} />
            {b.alt >= 12 && <text x={m.l + iw + 6} y={b.top + b.alt / 2} dominant-baseline="middle" class="tick">{num(b.pts)} pts</text>}
          </g>
        ))}
        {tk.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text class="tick" x={m.l - 8} y={y(t)} text-anchor="end" dominant-baseline="middle">{simNao ? (t >= 1 ? 'Atendido' : 'Não atendido') : compacto(t)}</text>
          </g>
        ))}
        {grupos.map((g, k) => (
          <g key={g.mes}>
            {k > 0 && <line x1={m.l + band * g.ini} x2={m.l + band * g.ini} y1={m.t} y2={H - 6} stroke="var(--grid)" stroke-dasharray="2 4" />}
            <text x={(xc(g.ini) + xc(g.fim)) / 2} y={H - 8} text-anchor="middle" style={{ fontWeight: 600 }}>{mesCurto(g.mes + '-01')}</text>
          </g>
        ))}
        <line x1={m.l} x2={m.l + iw} y1={m.t + ih} y2={m.t + ih} stroke="var(--axis)" />
        {slots.map((sl, i) => i % passoRotulo === 0 && <text key={'r' + sl.chave} x={xc(i)} y={quinzenal ? H - 30 : H - 8} text-anchor="middle">{sl.rotulo}</text>)}
        {esp.length > 1 && <path d={linha(esp)} fill="none" stroke="var(--s7)" stroke-width="2" stroke-dasharray="5 4" />}
        {esp.map((p, i) => <circle key={'e' + i} cx={p[0]} cy={p[1]} r="3" fill="var(--s7)" />)}
        {val.length > 1 && <path d={linha(val)} fill="none" stroke="var(--s1)" stroke-width="2.5" />}
        {val.map((p, i) => <circle key={'v' + i} cx={p[0]} cy={p[1]} r="4.5" fill="var(--s1)" stroke="var(--chart-surface)" stroke-width="2" />)}
        {slots.map((sl, i) => (
          <rect key={'h' + sl.chave} x={xc(i) - band / 2} y={m.t} width={band} height={ih} fill="transparent"
            onMouseMove={() => mostrar(xc(i), sl.ponto?.valor != null ? y(sl.ponto.valor) : m.t + ih / 2, (
              <><b>{quinzenal ? `${sl.chave.slice(8, 10)}/${sl.chave.slice(5, 7)}/${sl.chave.slice(0, 4)}` : mesLongo(sl.chave)}</b>
                {sl.ponto ? <>
                  <TipLinha cor="var(--s1)" rotulo="Valor medido" valor={fmtValor(sl.ponto.valor, ind)} />
                  <TipLinha cor="var(--s7)" rotulo="Esperado ao final" valor={fmtValor(sl.ponto.esperado, ind)} />
                  <TipLinha rotulo="Pontos" valor={num(sl.ponto.pontuacao)} /></>
                  : <span class="muted">Sem medição</span>}
              </>
            ))} />
        ))}
      </svg>
      <Tip tip={tip} largura={w} />
      <Legenda itens={[
        { cor: 'var(--s1)', rotulo: `Valor medido${ind.unidade && !simNao ? ` (${ind.unidade})` : ''}`, linha: true },
        { cor: 'var(--s7)', rotulo: 'Valor esperado ao final', linha: true },
        ...(bandas.length ? [{ cor: 'var(--s3)', rotulo: 'Faixas de pontuação (mais escura = mais pontos)' }] : []),
      ]} />
    </div>
  );
}
