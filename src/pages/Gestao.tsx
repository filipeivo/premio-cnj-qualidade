import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, useAsync } from '../lib/app';
import { sb } from '../lib/supabase';
import { getPreenchimento } from '../lib/data';
import { usePainel } from '../lib/usePainel';
import { calcular, percentual, porteNaEdicao } from '../lib/score';
import {
  calcularGestao, ENFRENTAMENTO, SITUACAO_EXP,
  type Agregado, type Enfrentamento, type Gestao as DadosGestao, type ItemGestao, type RegistroPeriodo, type SituacaoExp, type VinculoStakeholder,
} from '../lib/gestao';
import { dataBR, hojeISO, num, pct, rotuloCriterio } from '../lib/format';
import { CardRecolhivel, Empty, Erro, Loading, NomeCriterio, ProgressCell, SeloChip, corSelo } from '../components/ui';
import { useWidth, useTip, Tip, TipLinha, ticks, compacto, Legenda } from '../components/charts/base';
import { ArteCabecalho } from '../components/ArteCabecalho';

/**
 * Gestão do Prêmio (somente gestor do Prêmio e administrador): onde estão os pontos, o que cobrar, o que negociar e o que decidir.
 * Só lê dados que o gestor já acessa (painel, medições do período, stakeholders e preenchimento); não grava nada.
 * O cálculo está em lib/gestao.ts.
 */

type Aba = 'geral' | 'acoes' | 'unidades' | 'stakeholders' | 'alertas';
const ABAS: [Aba, string][] = [
  ['geral', 'Visão geral'], ['acoes', 'Plano de ação'], ['unidades', 'Unidades'], ['stakeholders', 'Stakeholders'], ['alertas', 'Alertas'],
];

/** Lê todas as linhas de uma consulta, em páginas de 1.000 (limite padrão da API). */
async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export default function Gestao() {
  const { certame, tribunal, isGestor } = useApp();
  const { est, painel, res, carregando, erro } = usePainel();
  const { query, route } = useLocation();
  const aba: Aba = ABAS.some(([a]) => a === query.aba) ? (query.aba as Aba) : 'geral';
  const unidade = query.unidade ?? '';
  const ir = (a: Aba, u = '') => route(`/gestao?aba=${a}${u ? `&unidade=${encodeURIComponent(u)}` : ''}`, true);

  const extra = useAsync(async () => {
    if (!isGestor || !certame || !tribunal) return null;
    const [periodos, stakeholders, preenchimento] = await Promise.all([
      todas<RegistroPeriodo>((de, ate) => sb.from('medicoes_quinzenais').select('criterio_id, data, pontuacao, expectativa_final')
        .eq('tribunal_id', tribunal.id).gte('data', certame.data_inicio).lte('data', certame.data_fim)
        .order('data').order('criterio_id').range(de, ate)),
      todas<VinculoStakeholder>((de, ate) => sb.from('acompanhamento_stakeholders').select('criterio_id, unidade_id')
        .eq('tribunal_id', tribunal.id).order('criterio_id').order('unidade_id').range(de, ate)),
      getPreenchimento(certame.id, tribunal.id).catch(() => null),
    ]);
    return {
      periodos: periodos.map((p) => ({ ...p, pontuacao: p.pontuacao == null ? null : Number(p.pontuacao), expectativa_final: p.expectativa_final == null ? null : Number(p.expectativa_final) })),
      stakeholders, preenchimento,
    };
  }, [isGestor, certame?.id, tribunal?.id]);

  const g = useMemo(() => {
    if (!est || !painel || !tribunal || !extra.data) return null;
    const porte = porteNaEdicao(est, tribunal.id, tribunal.porte);
    // acompanhamento pelas medições (como durante o certame), mesmo quando já há resultado oficial
    const resMed = calcular(est, { ramo: tribunal.ramo, id: tribunal.id, sigla: tribunal.sigla, porte }, { ...painel, oficiais: [] });
    return calcularGestao({
      res: resMed, requisitos: est.requisitos, periodos: extra.data.periodos, stakeholders: extra.data.stakeholders,
      preenchimento: extra.data.preenchimento, unidades: painel.unidades, hoje: hojeISO(),
    });
  }, [est, painel, tribunal?.id, extra.data]);

  if (!isGestor) return <Empty icone="cadeado">Esta página é exclusiva do gestor do Prêmio.</Empty>;
  if (!certame || !tribunal) return <Empty icone="predio">Escolha um tribunal e um certame.</Empty>;
  if (erro || extra.erro) return <Erro msg={erro || extra.erro || ''} />;
  if (carregando || extra.carregando || !g || !res) return <Loading />;

  const siglas = new Map((painel?.unidades ?? []).map((u) => [u.id, u.sigla]));
  const semMedicao = g.fonteJornada === 'nenhuma';

  return (
    <>
      <div class="page-head com-arte">
        <ArteCabecalho nome="painel" />
        <div>
          <h1>Gestão do Prêmio · {tribunal.sigla}</h1>
          <p>{certame.nome} · onde estão os pontos, o que cobrar, negociar e decidir · visível só para o gestor do Prêmio
            {g.periodos.length ? ` · situação na medição de ${dataBR(g.dataRef)}` : ''}</p>
        </div>
      </div>

      {res.final && (
        <div class="alert info small">
          Este certame já tem o resultado oficial do CNJ: {num(res.total.atual)} de {num(res.total.max)} pontos
          {res.seloAtual ? ` (selo ${res.seloAtual.nome})` : ''}. Esta página mostra o acompanhamento pelas medições do período, como estava durante o certame.
        </div>
      )}

      {semMedicao ? (
        <Empty icone="calendario">
          Ainda não há medições do período neste certame. As análises aparecem a partir da primeira medição.
          Para ver como ficam com dados reais, escolha no topo um certame anterior que tenha medições.
        </Empty>
      ) : <>
        <div class="tabs" role="tablist" aria-label="Seções da gestão do Prêmio">
          {ABAS.map(([a, rot]) => <button role="tab" aria-selected={aba === a} onClick={() => ir(a, a === 'acoes' ? unidade : '')}>{rot}</button>)}
        </div>
        {aba === 'geral' && <VisaoGeral g={g} siglas={siglas} />}
        {aba === 'acoes' && <Acoes g={g} siglas={siglas} unidade={unidade} setUnidade={(u) => ir('acoes', u)} />}
        {aba === 'unidades' && <Unidades g={g} abrir={(u) => ir('acoes', u || '-')} />}
        {aba === 'stakeholders' && <Stakeholders g={g} siglas={siglas} />}
        {aba === 'alertas' && <Alertas g={g} siglas={siglas} />}
      </>}
    </>
  );
}

// =====================================================================
// Peças comuns
// =====================================================================
type Siglas = Map<string, string>;
const fmt = (v: number) => num(Math.round(v * 10) / 10);

function Delta({ v, titulo }: { v: number | null | undefined; titulo?: string }) {
  if (v == null) return <span class="faint">—</span>;
  if (Math.abs(v) < 0.005) return <span class="small muted" title={titulo}>= 0</span>;
  const sobe = v > 0;
  return (
    <span class="small nowrap" title={titulo} style={{ color: sobe ? 'var(--success-text)' : 'var(--critical)', fontWeight: 500 }}>
      {sobe ? '▲ +' : '▼ −'}{fmt(Math.abs(v))}
    </span>
  );
}

function Pontos({ n, pts, rotulo = 'pts' }: { n: number; pts: number; rotulo?: string }) {
  return <span class="badge">{n} {n === 1 ? 'item' : 'itens'} · {fmt(pts)} {rotulo}</span>;
}

function Cartao({ titulo, sub, direita, flush, children }: { titulo: string; sub?: ComponentChildren; direita?: ComponentChildren; flush?: boolean; children: ComponentChildren }) {
  return (
    <div class={'card' + (flush ? ' flush' : '')}>
      <div class="card-head"><div><h3>{titulo}</h3>{sub && <p>{sub}</p>}</div>{direita}</div>
      {children}
    </div>
  );
}

type Coluna = 'debito' | 'vivo' | 'situacaoAtuar' | 'perdido' | 'delta' | 'deltaAtual' | 'apuracao' | 'plano' | 'stakeholders';
const TITULO_COLUNA: Record<Coluna, string> = {
  debito: 'Débito', vivo: 'Em jogo', situacaoAtuar: 'Pontos', perdido: 'Perdidos', delta: 'Δ expectativa', deltaAtual: 'Δ atual',
  apuracao: 'Apuração até', plano: 'Plano de ação', stakeholders: 'Stakeholders',
};

/** Lista de itens com as colunas do foco da seção; clique abre o critério. */
function TabelaItens({ itens, colunas, siglas, limite = 0, vazio }: { itens: ItemGestao[]; colunas: Coluna[]; siglas: Siglas; limite?: number; vazio?: string }) {
  const { route } = useLocation();
  const [todos, setTodos] = useState(false);
  if (!itens.length) return <Empty icone="checkc">{vazio ?? 'Nenhum item.'}</Empty>;
  const mostrar = limite && !todos ? itens.slice(0, limite) : itens;
  const celula = (i: ItemGestao, c: Coluna) => {
    switch (c) {
      case 'debito': return <td class="n num"><b>{fmt(i.debito)}</b></td>;
      case 'vivo': return <td class="n num nowrap"><b>{fmt(i.vivo)}</b>{i.perdido > 0 && <span class="sub">{fmt(i.perdido)} perdidos</span>}</td>;
      case 'situacaoAtuar': return <td class="n num nowrap">{i.encerrado ? <span class="muted">{fmt(i.perdido)} perdidos</span> : <b>{fmt(i.vivo)} em jogo</b>}</td>;
      case 'perdido': return <td class="n num"><b>{fmt(i.perdido)}</b></td>;
      case 'delta': return <td class="n"><Delta v={i.variacaoExpectativa} /></td>;
      case 'deltaAtual': return <td class="n"><Delta v={i.variacaoAtual} /></td>;
      case 'apuracao': return <td class="nowrap small">{dataBR(i.periodoFim)}{i.encerrado && <span class="sub">encerrada</span>}</td>;
      case 'plano': return <td class="small">{i.plano == null ? '—' : i.plano ? 'registrado' : <b>não registrado</b>}</td>;
      case 'stakeholders': return <td class="small">{i.stakeholders.length ? i.stakeholders.map((s) => siglas.get(s) ?? '?').sort().join(', ') : <span class="faint">nenhum</span>}</td>;
    }
  };
  return (
    <>
      <div class="table-wrap"><table class="t">
        <thead><tr>
          <th>Critério</th><th>Responsável</th><th class="n">Atual</th><th class="n">Expectativa</th><th class="n">Máx.</th>
          {colunas.map((c) => <th class={['apuracao', 'plano', 'stakeholders'].includes(c) ? '' : 'n'}>{TITULO_COLUNA[c]}</th>)}
        </tr></thead>
        <tbody>
          {mostrar.map((i) => (
            <tr class="click" onClick={() => route('/criterios/' + i.id)} title="Abrir o critério">
              <td><NomeCriterio c={i.r.criterio} /><span class="sub">{i.r.criterio.titulo}</span></td>
              <td class="nowrap">{i.unidade ? siglas.get(i.unidade) ?? '?' : <b>sem unidade</b>}</td>
              <td class="n num">{fmt(i.atual)}</td>
              <td class="n num">{fmt(i.expectativa)}</td>
              <td class="n num muted">{fmt(i.max)}</td>
              {colunas.map((c) => celula(i, c))}
            </tr>
          ))}
        </tbody>
      </table></div>
      {limite > 0 && itens.length > limite && (
        <div style={{ padding: '8px 16px 12px' }}>
          <button class="btn sm ghost" type="button" onClick={() => setTodos((v) => !v)}>{todos ? 'Mostrar menos' : `Mostrar todos os ${itens.length}`}</button>
        </div>
      )}
    </>
  );
}

// =====================================================================
// Visão geral
// =====================================================================
type Celula = { e: Enfrentamento; s: SituacaoExp };

function VisaoGeral({ g, siglas }: { g: DadosGestao; siglas: Siglas }) {
  const [sel, setSel] = useState<Celula | null>(null);
  const t = g.total;
  const emDebito = g.itens.filter((i) => i.situacao === 'debito');
  return (
    <>
      <div class="grid g4">
        <div class="card kpi">
          <span class="label">Pontuação atual</span>
          <span class="value">{fmt(t.atual)}</span>
          <span class="sub">{pct(percentual(t.atual, t.max))} de {fmt(t.max)} · <Delta v={g.variacaoTotal?.atual} titulo="Desde a medição anterior" /></span>
          <SeloChip selo={g.seloAtual} />
        </div>
        <div class="card kpi">
          <span class="label">Expectativa final</span>
          <span class="value">{fmt(t.expectativa)}</span>
          <span class="sub">{pct(percentual(t.expectativa, t.max))} de {fmt(t.max)} · <Delta v={g.variacaoTotal?.expectativa} titulo="Desde a medição anterior" /></span>
          <SeloChip selo={g.seloProjetado} vazio="Sem selo projetado" />
        </div>
        <div class="card kpi">
          <span class="label">Teto alcançável</span>
          <span class="value">{fmt(t.teto)}</span>
          <span class="sub">{fmt(t.perdido)} pontos já perdidos · {fmt(t.vivo)} em jogo fora da expectativa</span>
        </div>
        <div class="card kpi">
          <span class="label">Débito</span>
          <span class="value">{fmt(t.debito)}</span>
          <span class="sub">{emDebito.length} {emDebito.length === 1 ? 'item' : 'itens'} com atual abaixo da expectativa: cobrar primeiro</span>
        </div>
      </div>

      {g.leitura.length > 0 && (
        <Cartao titulo="Leitura do gestor" sub="Gerada a partir dos números desta página">
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{g.leitura.map((l) => <li>{l}</li>)}</ul>
        </Cartao>
      )}

      <div class="grid g2 topo">
        <DistanciaSelos g={g} />
        <Matriz g={g} sel={sel} setSel={setSel} />
      </div>

      {sel && (
        <Cartao flush titulo={`${ENFRENTAMENTO[sel.e].nome} · ${SITUACAO_EXP[sel.s].nome}`} sub="Itens da célula escolhida na matriz; clique para abrir o critério."
          direita={<button type="button" class="btn sm ghost" onClick={() => setSel(null)}>Fechar</button>}>
          <TabelaItens itens={g.itens.filter((i) => i.enfrentamento === sel.e && i.situacao === sel.s)
            .sort((a, b) => b.debito - a.debito || b.vivo - a.vivo || b.semExpectativa - a.semExpectativa || b.max - a.max)}
            colunas={sel.s === 'debito' ? ['debito', 'delta', 'apuracao'] : sel.e === 'monitorar' ? ['delta', 'apuracao'] : ['vivo', 'delta', 'apuracao', 'stakeholders']}
            siglas={siglas} limite={15} />
        </Cartao>
      )}

      <Cartao titulo="Jornada da pontuação" sub={g.fonteJornada === 'periodo'
        ? 'Pontuação, expectativa e teto alcançável em cada medição do período, frente aos limiares dos selos'
        : 'Pontuação, expectativa e teto alcançável em cada competência mensal, frente aos limiares dos selos'}>
        <Jornada g={g} />
      </Cartao>

      <CardRecolhivel id="gestao-como-ler" rotulo="como ler" inicial={false} titulo={<h3>Como ler esta página</h3>}>
        <ul class="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
          <li><b>Débito</b> = expectativa − atual: o que já está planejado e ainda não foi pontuado.</li>
          <li><b>Em jogo</b> = máximo − expectativa, nos itens cujo período de apuração ainda não tinha terminado na data da última medição.</li>
          <li><b>Perdidos</b> = máximo − expectativa, nos itens cujo período de apuração já tinha terminado nessa data.</li>
          <li><b>Teto alcançável</b> = máximo − perdidos, com o teto de cada requisito, como no total do painel.</li>
          <li><b>Enfrentamento</b>: Monitorar (expectativa igual ao máximo), Fomentar (entre zero e o máximo) e Atuar (expectativa zero).</li>
          <li><b>Situação</b>: Expectativa alcançada (atual ≥ expectativa), Em débito (atual abaixo da expectativa) e Zerada (expectativa zero).</li>
          <li><b>Δ</b> = diferença entre a última medição e a anterior. Os selos usam o limiar da categoria do tribunal, sem a colocação alternativa do regulamento.</li>
          <li>Pontuação e expectativa são as mesmas do Painel (última medição de cada item). Itens fora da base (“não se aplica”) não entram.</li>
        </ul>
      </CardRecolhivel>
    </>
  );
}

function DistanciaSelos({ g }: { g: DadosGestao }) {
  const t = g.total;
  const falta = (v: number) => (v <= 0 ? <span class="small" style={{ color: 'var(--success-text)' }}>✓ atingido</span> : <b>{fmt(v)}</b>);
  return (
    <Cartao titulo="Distância dos selos" flush sub={`Máximo ${fmt(t.max)} · teto alcançável ${fmt(t.teto)} · expectativa ${fmt(t.expectativa)} · atual ${fmt(t.atual)}`}>
      <div class="table-wrap"><table class="t">
        <thead><tr><th>Selo</th><th class="n">Limiar</th><th class="n">Falta do atual</th><th class="n">Falta da expectativa</th><th>Alcançável?</th></tr></thead>
        <tbody>{g.selos.map((m) => (
          <tr>
            <td class="nowrap"><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: corSelo(m.selo.nome), marginRight: 8 }} />{m.selo.nome}
              <span class="sub">{m.selo.faixa ? 'acima de ' : ''}{num(m.selo.percentual_minimo)}%</span></td>
            <td class="n num">{fmt(m.limiar)}</td>
            <td class="n num">{falta(m.faltaAtual)}</td>
            <td class="n num">{falta(m.faltaExpectativa)}</td>
            <td class="small nowrap" title={m.faltaExpectativa > 0 && m.alcancavel ? `Faltam ${fmt(m.faltaExpectativa)} dos ${fmt(t.vivo)} pontos em jogo fora da expectativa` : undefined}>
              {m.faltaExpectativa <= 0 ? 'sim' : m.alcancavel ? <b>sim, se buscar</b> : 'não (acima do teto)'}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </Cartao>
  );
}

function Matriz({ g, sel, setSel }: { g: DadosGestao; sel: Celula | null; setSel: (c: Celula | null) => void }) {
  const celula = (e: Enfrentamento, s: SituacaoExp, colSpan = 1) => {
    const its = g.itens.filter((i) => i.enfrentamento === e && i.situacao === s);
    const ativa = sel?.e === e && sel?.s === s;
    const max = its.reduce((a, i) => a + i.max, 0), deb = its.reduce((a, i) => a + i.debito, 0);
    return (
      <td class="n" colSpan={colSpan} style={{ padding: 6 }}>
        <button type="button" class="btn sm" aria-pressed={ativa} disabled={!its.length}
          aria-label={`${ENFRENTAMENTO[e].nome}, ${SITUACAO_EXP[s].nome}: ${its.length} itens`}
          style={{ width: '100%', flexDirection: 'column', alignItems: 'flex-end', gap: 0, height: 'auto', padding: '6px 12px', borderRadius: 10,
            background: ativa ? 'var(--accent-soft)' : undefined, borderColor: ativa ? 'var(--accent)' : undefined }}
          onClick={() => setSel(ativa ? null : { e, s })}>
          <span class="num" style={{ fontSize: 18, fontWeight: 600 }}>{its.length}</span>
          <span class="small muted">{s === 'debito' ? `débito ${fmt(deb)}` : `${fmt(max)} pts máx.`}</span>
        </button>
      </td>
    );
  };
  const linha = (e: Enfrentamento) => (
    <th scope="row" style={{ background: 'transparent', position: 'static' }}>{ENFRENTAMENTO[e].nome}<span class="sub">{ENFRENTAMENTO[e].regra}</span></th>
  );
  return (
    <div class="card flush">
      <div class="card-head"><div><h3>Enfrentamento × situação</h3>
        <p>Quanto do máximo se planeja buscar × se o planejado já foi pontuado. Clique numa célula para ver os itens.</p></div></div>
      <div class="table-wrap"><table class="t">
        <thead><tr><th /><th class="n">{SITUACAO_EXP.alcancada.nome}</th><th class="n">{SITUACAO_EXP.debito.nome}</th></tr></thead>
        <tbody>
          <tr>{linha('monitorar')}{celula('monitorar', 'alcancada')}{celula('monitorar', 'debito')}</tr>
          <tr>{linha('fomentar')}{celula('fomentar', 'alcancada')}{celula('fomentar', 'debito')}</tr>
          <tr>{linha('atuar')}{celula('atuar', 'zerada', 2)}</tr>
        </tbody>
      </table></div>
    </div>
  );
}

/** Jornada: pontuação (azul), expectativa (laranja) e teto alcançável (tracejado) por medição, com as linhas dos selos. */
function Jornada({ g }: { g: DadosGestao }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const { tip, mostrar, esconder } = useTip();
  const [foco, setFoco] = useState<number | null>(null);
  const [tabela, setTabela] = useState(false);
  const pts = g.jornada;
  if (!pts.length) return <Empty icone="calendario">Sem medições para desenhar a jornada.</Empty>;
  const H = 300, m = { t: 14, r: 104, b: 30, l: 50 };
  const iw = Math.max(10, w - m.l - m.r), ih = H - m.t - m.b;
  const n = pts.length;
  const x = (i: number) => m.l + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
  // eixo aproximado da região dos selos (linhas, sem barras: a escala pode não começar em zero)
  const hi = g.total.max;
  const minV = Math.min(...pts.flatMap((p) => [p.atual, p.expectativa, p.teto]), ...g.selos.map((s) => s.limiar));
  const lo0 = Math.max(0, minV - (hi - minV) * 0.08);
  const t0 = ticks(hi - lo0, 5);
  const passo = t0.length > 1 ? t0[1] - t0[0] : hi || 1;
  const lo = Math.floor(lo0 / passo) * passo;
  const tk: number[] = [];
  for (let v = lo; v <= hi + 1e-6; v += passo) tk.push(Math.round(v * 100) / 100);
  const y = (v: number) => m.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const caminho = (k: 'atual' | 'expectativa' | 'teto') => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[k])}`).join('');
  const passoRot = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 52))));
  const ult = pts[n - 1];
  const rotDia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

  return (
    <div class="stack" style={{ gap: 10 }}>
      <div class="chart" ref={ref} onMouseLeave={() => { esconder(); setFoco(null); }}>
        <svg width={w} height={H} role="img" aria-label={`Jornada: atual ${fmt(ult.atual)}, expectativa ${fmt(ult.expectativa)} e teto ${fmt(ult.teto)} na última medição`}>
          {tk.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={m.l + iw} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
              <text class="tick" x={m.l - 8} y={y(v)} text-anchor="end" dominant-baseline="middle">{compacto(v)}</text>
            </g>
          ))}
          {g.selos.map((s) => (
            <g key={s.selo.id}>
              <line x1={m.l} x2={m.l + iw} y1={y(s.limiar)} y2={y(s.limiar)} stroke={corSelo(s.selo.nome)} stroke-width="1" opacity="0.8" />
              <circle cx={m.l + iw + 8} cy={y(s.limiar)} r="3.5" fill={corSelo(s.selo.nome)} />
              <text x={m.l + iw + 15} y={y(s.limiar)} dominant-baseline="middle">{s.selo.nome} {compacto(Math.ceil(s.limiar))}</text>
            </g>
          ))}
          <text x={m.l + iw + 15} y={y(hi)} dominant-baseline="middle">Máximo {compacto(hi)}</text>
          {pts.map((p, i) => (i % passoRot === 0 || i === n - 1) && (
            <text key={p.data} x={x(i)} y={H - 8} text-anchor="middle">{rotDia(p.data)}</text>
          ))}
          <path d={caminho('teto')} fill="none" stroke="var(--text-2)" stroke-width="1.5" stroke-dasharray="5 4" />
          <path d={caminho('expectativa')} fill="none" stroke="var(--s2)" stroke-width="2" stroke-linejoin="round" />
          <path d={caminho('atual')} fill="none" stroke="var(--s1)" stroke-width="2" stroke-linejoin="round" />
          {pts.map((p, i) => (
            <g key={p.data}>
              <circle cx={x(i)} cy={y(p.expectativa)} r={foco === i ? 5 : 4} fill="var(--s2)" stroke="var(--chart-surface)" stroke-width="2" />
              <circle cx={x(i)} cy={y(p.atual)} r={foco === i ? 5 : 4} fill="var(--s1)" stroke="var(--chart-surface)" stroke-width="2" />
            </g>
          ))}
          <text x={x(n - 1) - 8} y={y(ult.expectativa) - 10} text-anchor="end" style={{ fill: 'var(--text)', fontWeight: 600 }}>{fmt(ult.expectativa)}</text>
          <text x={x(n - 1) - 8} y={y(ult.atual) + 18} text-anchor="end" style={{ fill: 'var(--text)', fontWeight: 600 }}>{fmt(ult.atual)}</text>
          {foco != null && <line x1={x(foco)} x2={x(foco)} y1={m.t} y2={m.t + ih} stroke="var(--axis)" />}
          {pts.map((p, i) => (
            <rect key={'h' + p.data} x={x(i) - Math.max(8, iw / Math.max(1, n - 1)) / 2} y={m.t} width={Math.max(8, iw / Math.max(1, n - 1))} height={ih} fill="transparent"
              onMouseMove={() => {
                setFoco(i);
                const ant = i > 0 ? pts[i - 1] : null;
                mostrar(x(i), y(Math.max(p.atual, p.expectativa, p.teto)), (
                  <><b>Medição de {dataBR(p.data)}</b>
                    <TipLinha cor="var(--s1)" rotulo="Atual" valor={`${fmt(p.atual)}${ant ? ` (${p.atual - ant.atual >= 0 ? '+' : '−'}${fmt(Math.abs(p.atual - ant.atual))})` : ''}`} />
                    <TipLinha cor="var(--s2)" rotulo="Expectativa" valor={`${fmt(p.expectativa)}${ant ? ` (${p.expectativa - ant.expectativa >= 0 ? '+' : '−'}${fmt(Math.abs(p.expectativa - ant.expectativa))})` : ''}`} />
                    <TipLinha cor="var(--text-2)" rotulo="Teto alcançável" valor={fmt(p.teto)} /></>
                ));
              }} />
          ))}
        </svg>
        <Tip tip={tip} largura={w} />
      </div>
      <div class="row between wrap">
        <Legenda itens={[
          { cor: 'var(--s1)', rotulo: 'Pontuação atual', linha: true },
          { cor: 'var(--s2)', rotulo: 'Expectativa final', linha: true },
          { cor: 'var(--text-2)', rotulo: 'Teto alcançável (tracejado)', linha: true },
        ]} />
        <button type="button" class="btn sm ghost" aria-expanded={tabela} onClick={() => setTabela((v) => !v)}>{tabela ? 'Esconder tabela' : 'Ver em tabela'}</button>
      </div>
      {tabela && (
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Medição</th><th class="n">Atual</th><th class="n">Δ atual</th><th class="n">Expectativa</th><th class="n">Δ expectativa</th><th class="n">Teto alcançável</th></tr></thead>
          <tbody>{pts.map((p, i) => (
            <tr>
              <td>{dataBR(p.data)}</td>
              <td class="n num">{fmt(p.atual)}</td><td class="n"><Delta v={i ? p.atual - pts[i - 1].atual : null} /></td>
              <td class="n num">{fmt(p.expectativa)}</td><td class="n"><Delta v={i ? p.expectativa - pts[i - 1].expectativa : null} /></td>
              <td class="n num">{fmt(p.teto)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

// =====================================================================
// Plano de ação do gestor: cobrar, negociar, decidir
// =====================================================================
function Acoes({ g, siglas, unidade, setUnidade }: { g: DadosGestao; siglas: Siglas; unidade: string; setUnidade: (u: string) => void }) {
  const its = unidade ? g.itens.filter((i) => (unidade === '-' ? !i.unidade : i.unidade === unidade)) : g.itens;
  const cobrar = its.filter((i) => i.situacao === 'debito').sort((a, b) => b.debito - a.debito);
  const negociar = its.filter((i) => i.enfrentamento === 'fomentar').sort((a, b) => b.vivo - a.vivo || b.semExpectativa - a.semExpectativa);
  const decidir = its.filter((i) => i.enfrentamento === 'atuar').sort((a, b) => b.vivo - a.vivo || b.max - a.max);
  const monitorar = its.filter((i) => i.enfrentamento === 'monitorar' && i.situacao !== 'debito').sort((a, b) => b.max - a.max);
  const soma = (l: ItemGestao[], v: (i: ItemGestao) => number) => l.reduce((a, i) => a + v(i), 0);
  return (
    <>
      <div class="row wrap">
        <select class="select sm" style={{ width: 'auto' }} value={unidade} aria-label="Unidade responsável"
          onChange={(e) => setUnidade((e.target as HTMLSelectElement).value)}>
          <option value="">Todas as unidades responsáveis</option>
          {g.unidades.filter((u) => u.chave).sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt-BR')).map((u) => <option value={u.chave}>{u.sigla}</option>)}
          {g.itens.some((i) => !i.unidade) && <option value="-">Sem unidade responsável</option>}
        </select>
        <span class="small muted">Ordem de prioridade: 1) cobrar o que já está planejado, 2) negociar a expectativa, 3) decidir os zerados.</span>
      </div>

      <Cartao flush titulo="1. Cobrar o débito" direita={<Pontos n={cobrar.length} pts={soma(cobrar, (i) => i.debito)} rotulo="pts em débito" />}
        sub="Atual abaixo da expectativa: pontos planejados e ainda não pontuados. Maior débito primeiro.">
        <TabelaItens itens={cobrar} colunas={['debito', 'delta', 'apuracao']} siglas={siglas} vazio="Nenhum item em débito." />
      </Cartao>

      <Cartao flush titulo="2. Negociar a expectativa (Fomentar)" direita={<Pontos n={negociar.length} pts={soma(negociar, (i) => i.vivo)} rotulo="pts em jogo" />}
        sub="Expectativa acima de zero e abaixo do máximo. Perguntar à unidade o que falta para o máximo; mais pontos em jogo primeiro.">
        <TabelaItens itens={negociar} colunas={['vivo', 'delta', 'apuracao', 'stakeholders']} siglas={siglas} limite={15} vazio="Nenhum item em Fomentar." />
      </Cartao>

      <Cartao flush titulo="3. Decidir os zerados (Atuar)" direita={<Pontos n={decidir.length} pts={soma(decidir, (i) => i.vivo)} rotulo="pts em jogo" />}
        sub="Expectativa zero. Para cada um: recuperar neste ciclo, tratar como estrutural (próximo ciclo) ou contestar a regra no CNJ.">
        <TabelaItens itens={decidir} colunas={['situacaoAtuar', 'apuracao', 'plano', 'stakeholders']} siglas={siglas} limite={15} vazio="Nenhum item com expectativa zero." />
      </Cartao>

      <Cartao flush titulo="Monitorar" direita={<Pontos n={monitorar.length} pts={soma(monitorar, (i) => i.max)} />}
        sub="Expectativa igual ao máximo e já pontuada: acompanhar só por exceção (queda na expectativa aparece em Alertas).">
        <TabelaItens itens={monitorar} colunas={['delta']} siglas={siglas} limite={5} vazio="Nenhum item para monitorar." />
      </Cartao>
    </>
  );
}

// =====================================================================
// Unidades responsáveis
// =====================================================================
function LinhasAgregado({ lista, abrir, rotuloItens }: { lista: Agregado[]; abrir: (a: Agregado) => void; rotuloItens: string }) {
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr>
        <th>Unidade</th><th class="n">{rotuloItens}</th><th class="n">Máx.</th><th class="n">Atual</th><th class="n">Expectativa</th><th>Expectativa / máx.</th>
        <th class="n">Débito</th><th class="n">Em jogo</th><th class="n">Perdidos</th><th class="n">Δ expectativa</th>
      </tr></thead>
      <tbody>{lista.map((a) => (
        <tr class="click" onClick={() => abrir(a)}>
          <td><b>{a.sigla}</b>{a.nome && <span class="sub">{a.nome}</span>}</td>
          <td class="n num">{a.itens.length}{a.atuar > 0 && <span class="sub">{a.atuar} em Atuar</span>}</td>
          <td class="n num">{fmt(a.max)}</td>
          <td class="n num">{fmt(a.atual)}</td>
          <td class="n num">{fmt(a.expectativa)}</td>
          <td style={{ minWidth: 130 }}><ProgressCell valor={a.expectativa} max={a.max} /></td>
          <td class="n num">{a.debito > 0 ? <b>{fmt(a.debito)}</b> : <span class="faint">0</span>}</td>
          <td class="n num">{a.vivo > 0 ? <b>{fmt(a.vivo)}</b> : <span class="faint">0</span>}</td>
          <td class="n num">{a.perdido > 0 ? fmt(a.perdido) : <span class="faint">0</span>}</td>
          <td class="n"><Delta v={a.variacaoExpectativa} /></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

function Unidades({ g, abrir }: { g: DadosGestao; abrir: (unidade: string) => void }) {
  const somaMax = g.unidades.reduce((a, u) => a + u.max, 0);
  return (
    <Cartao flush titulo="Unidades responsáveis" sub="Ordenadas pelos pontos a buscar (débito + em jogo). Clique numa unidade para ver o plano de ação dela.">
      <LinhasAgregado lista={g.unidades} abrir={(a) => abrir(a.chave)} rotuloItens="Itens" />
      {Math.abs(somaMax - g.total.max) > 0.01 && (
        <p class="small muted" style={{ padding: '0 16px 12px' }}>
          Somas simples por item ({fmt(somaMax)} pts no máximo); o total do tribunal ({fmt(g.total.max)}) aplica o teto de cada requisito.
        </p>
      )}
    </Cartao>
  );
}

// =====================================================================
// Stakeholders (unidades que colaboram com o critério)
// =====================================================================
function Stakeholders({ g, siglas }: { g: DadosGestao; siglas: Siglas }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const semStk = g.itens.filter((i) => i.enfrentamento !== 'monitorar' && !i.stakeholders.length).sort((a, b) => b.vivo - a.vivo || b.max - a.max);
  const sel = g.stakeholders.find((s) => s.chave === aberta) ?? null;
  return (
    <>
      <Cartao flush titulo="Stakeholders" sub="Unidades que colaboram com os critérios (cadastradas na página de cada critério). Um item conta para todas as suas unidades colaboradoras. Clique para ver os itens.">
        {g.stakeholders.length
          ? <LinhasAgregado lista={g.stakeholders} abrir={(a) => setAberta(aberta === a.chave ? null : a.chave)} rotuloItens="Itens em que colabora" />
          : <Empty icone="usuarios">Nenhum stakeholder cadastrado neste certame.</Empty>}
        {sel && (
          <div style={{ borderTop: '1px solid var(--border)' }}>
            <div class="card-head" style={{ padding: '12px 16px 4px' }}><div><h3 style={{ fontSize: 14 }}>Itens em que {sel.sigla} colabora</h3></div>
              <button type="button" class="btn sm ghost" onClick={() => setAberta(null)}>Fechar</button></div>
            <TabelaItens itens={[...sel.itens].sort((a, b) => b.debito + b.vivo - (a.debito + a.vivo) || b.max - a.max)} colunas={['debito', 'vivo', 'delta']} siglas={siglas} limite={15} />
          </div>
        )}
      </Cartao>
      <Cartao flush titulo="Fomentar e Atuar sem stakeholder" direita={<Pontos n={semStk.length} pts={semStk.reduce((a, i) => a + i.vivo, 0)} rotulo="pts em jogo" />}
        sub="Itens que precisam de ajuda para subir a expectativa e não têm unidade colaboradora cadastrada.">
        <TabelaItens itens={semStk} colunas={['vivo', 'apuracao']} siglas={siglas} limite={10} vazio="Todos os itens a fomentar ou atuar têm stakeholder." />
      </Cartao>
    </>
  );
}

// =====================================================================
// Alertas e qualidade dos dados
// =====================================================================
function Alertas({ g, siglas }: { g: DadosGestao; siglas: Siglas }) {
  const n = g.periodos.length;
  const comparacao = n > 1 ? `Comparação entre ${dataBR(g.periodos[n - 2])} e ${dataBR(g.periodos[n - 1])}.` : 'É preciso ter duas medições para comparar.';
  const quedaExp = g.itens.filter((i) => (i.variacaoExpectativa ?? 0) < 0).sort((a, b) => (a.variacaoExpectativa ?? 0) - (b.variacaoExpectativa ?? 0));
  const quedaAtual = g.itens.filter((i) => (i.variacaoAtual ?? 0) < 0).sort((a, b) => (a.variacaoAtual ?? 0) - (b.variacaoAtual ?? 0));
  const perdidos = g.itens.filter((i) => i.perdido > 0).sort((a, b) => b.perdido - a.perdido);
  const dados: { titulo: string; dica: string; itens: ItemGestao[] }[] = [
    { titulo: 'Sem unidade responsável', dica: 'ninguém responde pelo item', itens: g.itens.filter((i) => !i.unidade) },
    { titulo: 'Sem expectativa informada', dica: 'a expectativa conta como a pontuação atual', itens: g.itens.filter((i) => i.semExpectativaInformada) },
    { titulo: 'Sem registro na última medição', dica: n ? `nada informado em ${dataBR(g.periodos[n - 1])}` : '', itens: g.itens.filter((i) => i.semRegistroNoUltimo) },
    { titulo: 'Fomentar ou Atuar sem plano de ação', dica: 'há pontos a buscar e nenhum plano registrado', itens: g.itens.filter((i) => i.enfrentamento !== 'monitorar' && i.plano === false) },
    { titulo: 'Pontuação ou expectativa acima do máximo', dica: 'conferir o máximo do item ou o valor informado', itens: g.itens.filter((i) => i.acimaDoMaximo) },
  ].filter((d) => d.itens.length);
  const MAX = 6;
  return (
    <>
      <Cartao flush titulo="Expectativa caiu na última medição" direita={<Pontos n={quedaExp.length} pts={quedaExp.reduce((a, i) => a - (i.variacaoExpectativa ?? 0), 0)} rotulo="pts a menos" />}
        sub={`${comparacao} Ouvir a unidade na mesma quinzena e registrar a causa no diagnóstico.`}>
        <TabelaItens itens={quedaExp} colunas={['delta', 'deltaAtual', 'apuracao']} siglas={siglas} vazio="Nenhuma queda de expectativa." />
      </Cartao>
      <Cartao flush titulo="Pontuação caiu na última medição" direita={<Pontos n={quedaAtual.length} pts={quedaAtual.reduce((a, i) => a - (i.variacaoAtual ?? 0), 0)} rotulo="pts a menos" />}
        sub={comparacao}>
        <TabelaItens itens={quedaAtual} colunas={['deltaAtual', 'delta']} siglas={siglas} vazio="Nenhuma queda de pontuação." />
      </Cartao>
      <Cartao flush titulo="Pontos já perdidos" direita={<Pontos n={perdidos.length} pts={perdidos.reduce((a, i) => a + i.perdido, 0)} rotulo="pts" />}
        sub="Período de apuração encerrado com expectativa abaixo do máximo. Úteis para a análise do ciclo e para o próximo certame.">
        <TabelaItens itens={perdidos} colunas={['perdido', 'apuracao']} siglas={siglas} limite={10} vazio="Nenhum ponto perdido até agora." />
      </Cartao>
      <Cartao titulo="Qualidade dos dados" sub={dados.length ? 'Lacunas que distorcem os números desta página; clique para abrir o critério.' : 'Nenhuma lacuna encontrada.'}>
        {dados.length > 0 && (
          <ul class="pendencias" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {dados.map((d) => (
              <li key={d.titulo}>
                <span class="badge">{d.itens.length}</span>
                <span><b>{d.titulo}</b> <span class="small muted">· {d.dica}</span><br />
                  <span class="small">
                    {d.itens.slice(0, MAX).map((i, k) => <>{k > 0 && ', '}<a href={'/criterios/' + i.id}>{rotuloCriterio(i.r.criterio)}</a></>)}
                    {d.itens.length > MAX && <span class="muted"> e mais {d.itens.length - MAX}</span>}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </>
  );
}
