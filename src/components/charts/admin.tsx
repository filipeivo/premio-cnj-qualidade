/** Gráficos do Painel do Administrador (SVG próprio, no padrão de charts.tsx: marcas finas, grade discreta,
 *  dica ao passar o mouse e legenda sempre que há mais de uma série). */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { useWidth, useTip, Tip, TipLinha, ticks, compacto, colPath, barPath, Legenda } from './base';
import { pct } from '../../lib/format';

export interface Serie { rotulo: string; cor: string }

// =====================================================================
// Barras horizontais empilhadas (uma linha por grupo; comprimento proporcional ao total da linha)
// =====================================================================
export function BarrasEmpilhadas({ linhas, series, rotuloW = 120, unidade = 'tribunais', onSelect }: {
  linhas: { chave: string; rotulo: string; valores: number[] }[];
  series: Serie[];
  rotuloW?: number;
  unidade?: string;
  onSelect?: (chave: string, serie: number) => void;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const rowH = 30, bh = 18, valW = 34;
  const maxTot = Math.max(1, ...linhas.map((l) => l.valores.reduce((a, b) => a + b, 0)));
  const bw = Math.max(60, w - rotuloW - valW);
  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={linhas.length * rowH} role="img"
        aria-label={linhas.map((l) => `${l.rotulo}: ${series.map((s, i) => `${s.rotulo} ${l.valores[i]}`).join(', ')}`).join('; ')}>
        {linhas.map((l, li) => {
          const tot = l.valores.reduce((a, b) => a + b, 0);
          const y = li * rowH + (rowH - bh) / 2;
          let x = rotuloW;
          return (
            <g key={l.chave}>
              <text x={0} y={y + bh / 2} dominant-baseline="middle" style={{ fill: 'var(--text)', fontWeight: 500 }}>{l.rotulo}</text>
              {l.valores.map((v, i) => {
                if (!v) return null;
                const sw = (v / maxTot) * bw;
                const x0 = x;
                x += sw;
                const largura = Math.max(1, sw - 2);   // 2px de respiro entre segmentos
                return (
                  <g key={i} style={{ cursor: onSelect ? 'pointer' : undefined }} onClick={() => onSelect?.(l.chave, i)}
                    onMouseMove={() => mostrar(x0 + sw / 2, y, (
                      <><b>{l.rotulo}</b>
                        {series.map((s, k) => <TipLinha key={k} cor={s.cor} rotulo={s.rotulo} valor={`${l.valores[k]} (${pct(tot ? (l.valores[k] / tot) * 100 : 0)})`} />)}
                      </>))}>
                    <rect x={x0} y={y} width={largura} height={bh} rx={3} fill={series[i].cor} />
                  </g>
                );
              })}
              <text class="tick" x={w} y={y + bh / 2} text-anchor="end" dominant-baseline="middle" style={{ fill: 'var(--text)' }}>{tot}</text>
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
      <Legenda itens={series.map((s, i) => ({ cor: s.cor, rotulo: `${s.rotulo} · ${linhas.reduce((a, l) => a + (l.valores[i] ?? 0), 0)}` }))} />
      <span class="sr-only">Total em {unidade} à direita de cada linha.</span>
    </div>
  );
}

// =====================================================================
// Colunas (uma série): atividade diária, dias escolhidos para a medição, prazos, selos
// =====================================================================
export function Colunas({ dados, cor = 'var(--s1)', altura = 180, rotuloCada = 1, formato = compacto, titulo, dica }: {
  dados: { chave: string; rotulo: string; valor: number; cor?: string }[];
  cor?: string; altura?: number; rotuloCada?: number; formato?: (v: number) => string; titulo: string;
  dica?: (d: { chave: string; rotulo: string; valor: number }) => ComponentChildren;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const [foco, setFoco] = useState<number | null>(null);
  const m = { t: 10, r: 6, b: 24, l: 34 };
  const iw = Math.max(10, w - m.l - m.r), ih = altura - m.t - m.b;
  const nD = Math.max(1, dados.length), band = iw / nD, cw = Math.max(2, Math.min(36, band * 0.7));
  const yMax = Math.max(1, ...dados.map((d) => d.valor));
  const tk = ticks(yMax, 3);
  const top = tk[tk.length - 1] || 1;
  const y = (v: number) => m.t + ih - (v / top) * ih;
  return (
    <div class="chart" ref={ref} onMouseLeave={() => { esconder(); setFoco(null); }}>
      <svg width={w} height={altura} role="img" aria-label={`${titulo}: ${dados.filter((d) => d.valor).map((d) => `${d.rotulo} ${formato(d.valor)}`).join(', ') || 'sem dados'}`}>
        {tk.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text class="tick" x={m.l - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">{formato(t)}</text>
          </g>
        ))}
        <line x1={m.l} x2={m.l + iw} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
        {dados.map((d, i) => {
          const xc = m.l + band * i + band / 2;
          return (
            <g key={d.chave}>
              {d.valor > 0 && <path class="col" style={{ '--i': i }} d={colPath(xc - cw / 2, y(d.valor), cw, y(0) - y(d.valor), Math.min(4, cw / 2))}
                fill={d.cor ?? cor} opacity={foco == null || foco === i ? 1 : 0.55} />}
              {(i % rotuloCada === 0 || i === dados.length - 1) && <text x={xc} y={altura - 6} text-anchor="middle">{d.rotulo}</text>}
              <rect x={xc - band / 2} y={m.t} width={band} height={ih} fill="transparent"
                onMouseMove={() => { setFoco(i); mostrar(xc, y(d.valor), dica ? dica(d) : <><b>{d.rotulo}</b><TipLinha cor={d.cor ?? cor} rotulo="Total" valor={formato(d.valor)} /></>); }} />
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
    </div>
  );
}

// =====================================================================
// Distribuição em faixa (um ponto por tribunal) por grupo, com mediana e linhas de referência
// =====================================================================
export interface Ponto { id: string; rotulo: string; valor: number; extra?: string }
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
export function PontosFaixa({ grupos, referencias = [], onSelect, cor = 'var(--s1)' }: {
  grupos: { chave: string; rotulo: string; pontos: Ponto[]; mediana: number | null }[];
  referencias?: { valor: number; rotulo: string; cor: string }[];
  onSelect?: (id: string) => void;
  cor?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const [foco, setFoco] = useState<string | null>(null);
  const lab = 118, rowH = 46, topo = referencias.length ? 34 : 12, base = 22;
  const iw = Math.max(60, w - lab - 12);
  const x = (v: number) => lab + (Math.max(0, Math.min(100, v)) / 100) * iw;
  const H = topo + grupos.length * rowH + base;
  return (
    <div class="chart" ref={ref} onMouseLeave={() => { esconder(); setFoco(null); }}>
      <svg width={w} height={H} role="img"
        aria-label={grupos.map((g) => `${g.rotulo}: ${g.pontos.length} tribunais, mediana ${pct(g.mediana)}`).join('; ')}>
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={topo} y2={H - base} stroke="var(--grid)" />
            <text class="tick" x={x(v)} y={H - 6} text-anchor="middle">{v}%</text>
          </g>
        ))}
        {[...referencias].sort((a, b) => a.valor - b.valor).map((r, k) => (
          <g key={r.rotulo}>
            <line x1={x(r.valor)} x2={x(r.valor)} y1={topo - 4 - (k % 2) * 12} y2={H - base} stroke={r.cor} stroke-dasharray="3 4" />
            {/* rótulos alternados em duas alturas: limiares próximos (ex.: 75, 80 e 85%) não se sobrepõem */}
            <text x={x(r.valor)} y={topo - 8 - (k % 2) * 12} text-anchor="middle" style={{ fontSize: '10.5px' }}>{r.rotulo}</text>
          </g>
        ))}
        {grupos.map((g, gi) => {
          const cy = topo + gi * rowH + rowH / 2;
          return (
            <g key={g.chave}>
              <text x={0} y={cy - 6} dominant-baseline="middle" style={{ fill: 'var(--text)', fontWeight: 500 }}>{g.rotulo}</text>
              <text x={0} y={cy + 9} dominant-baseline="middle" style={{ fontSize: '10.5px' }}>{g.pontos.length} · mediana {pct(g.mediana)}</text>
              {gi > 0 && <line x1={lab} x2={lab + iw} y1={cy - rowH / 2} y2={cy - rowH / 2} stroke="var(--grid)" />}
              {g.mediana != null && <line x1={x(g.mediana)} x2={x(g.mediana)} y1={cy - 15} y2={cy + 15} stroke="var(--text)" stroke-width="2" />}
              {g.pontos.map((p) => {
                const dy = ((hash(p.id) % 21) - 10) * 1.2;   // espalha na vertical para os pontos próximos não se esconderem
                const ativo = foco === p.id;
                return (
                  <circle key={p.id} cx={x(p.valor)} cy={cy + dy} r={ativo ? 6.5 : 5} fill={cor} fill-opacity={ativo ? 1 : 0.72}
                    stroke="var(--chart-surface)" stroke-width="1.5" style={{ cursor: onSelect ? 'pointer' : undefined }}
                    onClick={() => onSelect?.(p.id)}
                    onMouseMove={() => { setFoco(p.id); mostrar(x(p.valor), cy + dy, <><b>{p.rotulo}</b><TipLinha cor={cor} rotulo="Resultado" valor={pct(p.valor)} />{p.extra && <div class="small muted">{p.extra}</div>}</>); }} />
                );
              })}
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
      <div class="legend">
        <span><i style={{ background: cor, borderRadius: '50%' }} />Tribunal (clique para abrir a visão do tribunal)</span>
        <span><i class="line" style={{ background: 'var(--text)', width: 2, height: 12 }} />Mediana do grupo</span>
        {referencias.length > 0 && <span><i class="line" style={{ background: 'var(--axis)' }} />Limiar geral dos selos</span>}
      </div>
    </div>
  );
}

// =====================================================================
// Linhas por edição (eixo x categórico), com cruz e dica de todas as séries
// =====================================================================
export function Linhas({ x, series, altura = 260, yMax = 100, formato = (v: number) => pct(v) }: {
  x: string[];
  series: (Serie & { valores: (number | null)[]; tracejada?: boolean })[];
  altura?: number; yMax?: number; formato?: (v: number) => string;
}) {
  // eixo y a partir de um piso redondo abaixo do menor valor (linha não precisa começar no zero; ajuda a ver a variação)
  const todos = series.flatMap((s) => s.valores).filter((v): v is number => v != null);
  const yMin = todos.length ? Math.max(0, Math.floor((Math.min(...todos) - 5) / 10) * 10) : 0;
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const [foco, setFoco] = useState<number | null>(null);
  const m = { t: 12, r: 16, b: 26, l: 40 };
  const iw = Math.max(10, w - m.l - m.r), ih = altura - m.t - m.b;
  const nX = Math.max(1, x.length);
  const xp = (i: number) => m.l + (nX === 1 ? iw / 2 : (i * iw) / (nX - 1));
  const y = (v: number) => m.t + ih - ((Math.min(v, yMax) - yMin) / (yMax - yMin || 1)) * ih;
  const tk = ticks(yMax - yMin, 4).map((t) => t + yMin).filter((t) => t <= yMax);
  const caminho = (vals: (number | null)[]) => {
    let d = '', aberto = false;
    vals.forEach((v, i) => { if (v == null) { aberto = false; return; } d += `${aberto ? 'L' : 'M'}${xp(i)},${y(v)}`; aberto = true; });
    return d;
  };
  return (
    <div class="chart" ref={ref} onMouseLeave={() => { esconder(); setFoco(null); }}>
      <svg width={w} height={altura} role="img" aria-label={series.map((s) => `${s.rotulo}: ${s.valores.map((v, i) => `${x[i]} ${v == null ? 'sem dado' : formato(v)}`).join(', ')}`).join('; ')}>
        {tk.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text class="tick" x={m.l - 8} y={y(t)} text-anchor="end" dominant-baseline="middle">{formato(t).replace(',0', '')}</text>
          </g>
        ))}
        <line x1={m.l} x2={m.l + iw} y1={y(yMin)} y2={y(yMin)} stroke="var(--axis)" />
        {x.map((r, i) => <text key={r} x={xp(i)} y={altura - 6} text-anchor="middle">{r}</text>)}
        {foco != null && <line x1={xp(foco)} x2={xp(foco)} y1={m.t} y2={m.t + ih} stroke="var(--axis)" />}
        {series.map((s) => (
          <g key={s.rotulo}>
            <path d={caminho(s.valores)} fill="none" stroke={s.cor} stroke-width="2" stroke-linejoin="round" stroke-dasharray={s.tracejada ? '5 4' : undefined} />
            {s.valores.map((v, i) => v != null && (
              <circle key={i} cx={xp(i)} cy={y(v)} r={foco === i ? 5 : 3.5} fill={s.cor} stroke="var(--chart-surface)" stroke-width="2" />
            ))}
          </g>
        ))}
        {x.map((r, i) => (
          <rect key={'h' + r} x={xp(i) - iw / nX / 2} y={m.t} width={Math.max(8, iw / nX)} height={ih} fill="transparent"
            onMouseMove={() => {
              setFoco(i);
              const vs = series.map((s) => s.valores[i]).filter((v): v is number => v != null);
              mostrar(xp(i), y(vs.length ? Math.max(...vs) : yMin), (
                <><b>{r}</b>{series.map((s) => <TipLinha key={s.rotulo} cor={s.cor} rotulo={s.rotulo} valor={s.valores[i] == null ? '—' : formato(s.valores[i]!)} />)}</>
              ));
            }} />
        ))}
      </svg>
      <Tip tip={tip} largura={w} />
      {series.length > 1 && <Legenda itens={series.map((s) => ({ cor: s.cor, rotulo: s.rotulo, linha: true }))} />}
    </div>
  );
}

// =====================================================================
// Colunas empilhadas por edição (ex.: selos concedidos por ano)
// =====================================================================
export function ColunasEmpilhadas({ x, series, altura = 240 }: {
  x: string[];
  series: (Serie & { valores: number[] })[];
  altura?: number;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const m = { t: 10, r: 8, b: 26, l: 34 };
  const iw = Math.max(10, w - m.l - m.r), ih = altura - m.t - m.b;
  const nX = Math.max(1, x.length), band = iw / nX, cw = Math.min(44, band * 0.6);
  const tots = x.map((_, i) => series.reduce((a, s) => a + (s.valores[i] ?? 0), 0));
  const tk = ticks(Math.max(1, ...tots), 4);
  const top = tk[tk.length - 1] || 1;
  const y = (v: number) => m.t + ih - (v / top) * ih;
  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={altura} role="img" aria-label={x.map((r, i) => `${r}: ${series.map((s) => `${s.rotulo} ${s.valores[i]}`).join(', ')}`).join('; ')}>
        {tk.map((t) => (
          <g key={t}>
            <line x1={m.l} x2={m.l + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text class="tick" x={m.l - 6} y={y(t)} text-anchor="end" dominant-baseline="middle">{t}</text>
          </g>
        ))}
        <line x1={m.l} x2={m.l + iw} y1={y(0)} y2={y(0)} stroke="var(--axis)" />
        {x.map((r, i) => {
          const xc = m.l + band * i + band / 2;
          let acc = 0;
          return (
            <g key={r} onMouseMove={() => mostrar(xc, y(tots[i]), (
              <><b>{r}</b>{series.map((s) => <TipLinha key={s.rotulo} cor={s.cor} rotulo={s.rotulo} valor={String(s.valores[i] ?? 0)} />)}
                <TipLinha rotulo="Total" valor={String(tots[i])} /></>))}>
              <g class="col" style={{ '--i': i }}>
              {series.map((s, k) => {
                const v = s.valores[i] ?? 0;
                if (!v) return null;
                const y0 = y(acc), y1 = y(acc + v);
                acc += v;
                const ultimo = series.slice(k + 1).every((z) => !(z.valores[i] ?? 0));
                const h = Math.max(1, y0 - y1 - (ultimo ? 0 : 2));
                return ultimo
                  ? <path key={k} d={colPath(xc - cw / 2, y1, cw, h)} fill={s.cor} />
                  : <rect key={k} x={xc - cw / 2} y={y1 + 2} width={cw} height={Math.max(1, h)} fill={s.cor} />;
              })}
              </g>
              <rect x={xc - band / 2} y={m.t} width={band} height={ih} fill="transparent" />
              <text x={xc} y={altura - 6} text-anchor="middle">{r}</text>
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
      <Legenda itens={series.map((s) => ({ cor: s.cor, rotulo: s.rotulo }))} />
    </div>
  );
}

// =====================================================================
// Barras horizontais simples (uma por item, 0–100%): componentes da qualidade, eixos
// =====================================================================
export function BarrasPercentuais({ itens, cor = 'var(--s1)', rotuloW = 150 }: {
  itens: { chave: string; rotulo: string; valor: number | null; dica?: string; cor?: string }[];
  cor?: string; rotuloW?: number;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const rowH = 28, bh = 12, valW = 52;
  const bw = Math.max(60, w - rotuloW - valW);
  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={itens.length * rowH} role="img" aria-label={itens.map((i) => `${i.rotulo}: ${pct(i.valor)}`).join('; ')}>
        {[0, 25, 50, 75, 100].map((g) => <line key={g} x1={rotuloW + (g / 100) * bw} x2={rotuloW + (g / 100) * bw} y1={0} y2={itens.length * rowH} stroke="var(--grid)" />)}
        {itens.map((it, k) => {
          const y = k * rowH + (rowH - bh) / 2;
          const v = it.valor == null ? 0 : Math.max(0, Math.min(100, it.valor));
          return (
            <g key={it.chave} onMouseMove={() => mostrar(rotuloW + (v / 100) * bw, y, <><b>{it.rotulo}</b><TipLinha cor={it.cor ?? cor} rotulo="Média" valor={pct(it.valor)} />{it.dica && <div class="small muted">{it.dica}</div>}</>)}>
              <rect x={0} y={k * rowH} width={w} height={rowH} fill="transparent" />
              <text x={0} y={y + bh / 2} dominant-baseline="middle" style={{ fill: 'var(--text)' }}>{it.rotulo}</text>
              <rect x={rotuloW} y={y} width={bw} height={bh} rx={bh / 2} fill="var(--surface-3)" />
              {v > 0 && <path d={barPath(rotuloW, y, (v / 100) * bw, bh, bh / 2)} fill={it.cor ?? cor} />}
              <text class="tick" x={w} y={y + bh / 2} text-anchor="end" dominant-baseline="middle" style={{ fill: 'var(--text)' }}>{pct(it.valor)}</text>
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
    </div>
  );
}
