import { useEffect, useMemo, useState } from 'preact/hooks';
import { useAsync, useMedia } from '../lib/app';
import { sb } from '../lib/supabase';
import { getCertames, getEstrutura, q } from '../lib/data';
import { dataBR, mesLongo, num, pct } from '../lib/format';
import { porteNaEdicao, seloPara, selosDoTribunal } from '../lib/score';
import { Empty, Erro, Loading, SeloChip } from '../components/ui';
import { Marca } from '../components/icons';
import { TemaToggle } from '../components/Shell';
import { Sparkline } from '../components/charts/charts';
import { corSerie, useWidth, useTip, Tip, TipLinha, barPath } from '../components/charts/base';
import { ArteCabecalho } from '../components/ArteCabecalho';

interface Pub {
  id: string; sigla: string; nome: string; ramo: string; uf: string; porte?: string | null; final?: boolean; selo_id?: string | null; maximo: number; atual: number; expectativa: number;
  eixos: { eixo_id: string; maximo: number; atual: number; expectativa: number }[];
  serie: { mes: string; atual: number }[];
}

export default function Publico() {
  const cs = useAsync(getCertames, []);
  const celular = useMedia('(max-width: 640px)');
  const [certameId, setCertameId] = useState<string>('');
  useEffect(() => {
    if (cs.data && !certameId) setCertameId((cs.data.find((c) => c.ativo) ?? cs.data[0])?.id ?? '');
  }, [cs.data]);
  const st = useAsync(async () => {
    if (!certameId) return null;
    const [est, lista] = await Promise.all([getEstrutura(certameId), q<Pub[]>(sb.rpc('resultados_publicos', { p_certame: certameId }))]);
    return { est, lista: lista.map((t) => ({ ...t, atual: Number(t.atual), expectativa: Number(t.expectativa), maximo: Number(t.maximo) })) };
  }, [certameId]);
  const [ordem, setOrdem] = useState<'atual' | 'expectativa' | 'sigla'>('atual');

  const lista = useMemo(() => {
    const l = [...(st.data?.lista ?? [])];
    const p = (t: Pub, k: 'atual' | 'expectativa') => (t.maximo ? t[k] / t.maximo : 0);
    return l.sort((a, b) => (ordem === 'sigla' ? a.sigla.localeCompare(b.sigla) : p(b, ordem) - p(a, ordem)));
  }, [st.data, ordem]);
  const certame = cs.data?.find((c) => c.id === certameId);

  return (
    <div style={{ minHeight: '100vh' }}>
      <header class="topbar" style={{ position: 'sticky' }}>
        <a href="/entrar" class="row" style={{ color: 'inherit', textDecoration: 'none' }} aria-label="Prêmio CNJ de Qualidade: entrar"><Marca /><b class="marca-nome">Prêmio CNJ de Qualidade</b></a>
        <span class="badge so-largo">Resultados públicos</span>
        <div class="grow" />
        {cs.data && cs.data.length > 1 && (
          <select class="select sm topo-certame" value={certameId} onChange={(e) => setCertameId((e.target as HTMLSelectElement).value)} aria-label="Certame">
            {cs.data.map((c) => <option value={c.id}>{celular ? c.ano : c.nome}</option>)}
          </select>
        )}
        <TemaToggle />
        <a class="btn sm" href="/entrar">Entrar</a>
      </header>
      <main class="content">
        <div class="page-head com-arte">
          <ArteCabecalho nome="publico" />
          <div>
            <h1>Resultados consolidados dos tribunais</h1>
            <p>{certame ? `${certame.nome} · período ${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}` : ''} · exibidos apenas os tribunais cujo gestor liberou a publicação. Valores informados pelos próprios tribunais, sem caráter oficial.</p>
          </div>
          <div class="seg" role="group" aria-label="Ordenar">
            {([['atual', 'Pontuação atual'], ['expectativa', 'Projeção'], ['sigla', 'Sigla']] as const).map(([k, t]) => (
              <button aria-pressed={ordem === k} onClick={() => setOrdem(k)}>{t}</button>
            ))}
          </div>
        </div>
        {cs.erro || st.erro ? <Erro msg={(cs.erro || st.erro)!} /> : (cs.carregando || st.carregando || !st.data) ? <Loading /> : !lista.length ? (
          <div class="card"><Empty icone="globo">Nenhum tribunal publicou seus resultados neste certame ainda.</Empty></div>
        ) : (
          <>
            <div class="card">
              <div class="card-head"><div><h3>Comparativo</h3><p>Percentual da pontuação máxima — atual e projeção final</p></div></div>
              <Ranking lista={lista} />
            </div>
            <div class="grid g3">
              {lista.map((t) => {
                const pa = t.maximo ? (t.atual / t.maximo) * 100 : 0, pe = t.maximo ? (t.expectativa / t.maximo) * 100 : 0;
                const ult = t.serie.filter((s) => Number(s.atual) > 0).pop();
                return (
                  <div class="card stack" key={t.id}>
                    <div class="row between">
                      <div><h3>{t.sigla}{t.final && <span class="badge accent" style={{ marginLeft: 6 }}>resultado final CNJ</span>}</h3><p class="small muted">{t.nome}</p></div>
                      <Sparkline valores={t.serie.map((s) => Number(s.atual))} max={t.maximo} />
                    </div>
                    <div class="row between" style={{ alignItems: 'flex-end' }}>
                      <div class="kpi"><span class="label">Atual</span><span class="value">{pct(pa)}</span><span class="sub">{num(t.atual)} de {num(t.maximo)} pts</span></div>
                      <div class="kpi" style={{ textAlign: 'right' }}><span class="label">Projeção</span><span class="value" style={{ fontSize: 22 }}>{pct(pe)}</span></div>
                    </div>
                    {t.final
                      ? <div class="row"><span class="small muted">Selo concedido:</span><SeloChip selo={st.data!.est.selos.find((s) => s.id === t.selo_id) ?? null} vazio="nenhum" /></div>
                      : <div class="row"><span class="small muted">Selo projetado:</span><SeloChip selo={seloPara(selosDoTribunal(st.data!.est, { ...t, porte: porteNaEdicao(st.data!.est, t.id, t.porte) }), pe)} vazio="nenhum" /></div>}
                    <div class="stack" style={{ gap: 6 }}>
                      {st.data!.est.eixos.map((e, i) => {
                        const x = t.eixos.find((y) => y.eixo_id === e.id);
                        if (!x) return null;
                        const p = Number(x.maximo) ? (Number(x.atual) / Number(x.maximo)) * 100 : 0;
                        return (
                          <div key={e.id} class="row" style={{ gap: 8 }}>
                            <span class="small muted" style={{ width: 118, flex: 'none' }}>{e.nome}</span>
                            <div class="bar-track grow"><div class="bar-fill" style={{ width: Math.min(100, p) + '%', background: corSerie(i) }} /></div>
                            <span class="small num" style={{ width: 44, textAlign: 'right' }}>{Math.round(p)}%</span>
                          </div>
                        );
                      })}
                    </div>
                    <p class="small faint">{ult ? `Atualizado até ${mesLongo(ult.mes)}` : 'Sem medições ainda'}</p>
                  </div>
                );
              })}
            </div>
          </>
        )}
        <p class="small faint" style={{ textAlign: 'center' }}>Plataforma independente de acompanhamento do Prêmio CNJ de Qualidade — não é um sistema oficial do CNJ.</p>
      </main>
    </div>
  );
}

function Ranking({ lista }: { lista: Pub[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const lab = 64, valW = 56, rowH = 26, bh = 12;
  const bw = Math.max(60, w - lab - valW);
  return (
    <div class="chart" ref={ref} onMouseLeave={esconder}>
      <svg width={w} height={lista.length * rowH + 4} role="img" aria-label="Comparativo entre tribunais">
        {[0, 25, 50, 75, 100].map((g) => <line key={g} x1={lab + (g / 100) * bw} x2={lab + (g / 100) * bw} y1="0" y2={lista.length * rowH} stroke="var(--grid)" />)}
        {lista.map((t, i) => {
          const pa = t.maximo ? t.atual / t.maximo : 0, pe = t.maximo ? t.expectativa / t.maximo : 0;
          const y = i * rowH + 6;
          return (
            <g key={t.id} onMouseMove={() => mostrar(lab + pa * bw, y, (<><b>{t.sigla}</b><TipLinha cor="var(--s1)" rotulo="Atual" valor={pct(pa * 100)} /><TipLinha cor="var(--s7)" rotulo="Projeção" valor={pct(pe * 100)} /></>))}>
              <rect x="0" y={y - 6} width={w} height={rowH} fill="transparent" />
              <text x="0" y={y + bh / 2} dominant-baseline="middle" style={{ fill: 'var(--text)', fontWeight: 500 }}>{t.sigla}</text>
              <path d={barPath(lab, y + 2, pe * bw, bh - 4, 3)} fill="var(--s7)" opacity="0.45" />
              <path d={barPath(lab, y, pa * bw, bh, 4)} fill="var(--s1)" />
              <text class="tick" x={w} y={y + bh / 2} text-anchor="end" dominant-baseline="middle" style={{ fill: 'var(--text)' }}>{pct(pa * 100)}</text>
            </g>
          );
        })}
      </svg>
      <Tip tip={tip} largura={w} />
      <div class="legend"><span><i style={{ background: 'var(--s1)' }} />Atual</span><span><i style={{ background: 'var(--s7)', opacity: 0.45 }} />Projeção final</span></div>
    </div>
  );
}
