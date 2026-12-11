import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, useAsync } from '../lib/app';
import { getEstrutura, getRamos } from '../lib/data';
import { dataBR, dataLocalBR, num, pct } from '../lib/format';
import { porteNaEdicao, seloPara, selosDoTribunal } from '../lib/score';
import { descreverRegra, regraDaConfig, DIAS_SEMANA, DIAS_SEMANA_CURTO } from '../lib/regraMedicao';
import {
  getPainelAdmin, estagio, ESTAGIOS, qualidade, COMPONENTES, taxaEnvio, enviosEsperados, pctResultado, media, mediana,
  passaFiltro, requisitosNoFiltro, rotuloPorte, PORTES,
  type Estagio, type Filtro, type PATribunal, type PainelAdmin as Dados, type Qualidade,
} from '../lib/painelAdmin';
import type { Estrutura, Ramo, Selo } from '../lib/types';
import { Btn, Empty, Erro, Loading, ProgressCell, SeloChip, corSelo } from '../components/ui';
import { Icon } from '../components/icons';
import { ArteCabecalho } from '../components/ArteCabecalho';
import { corSerie } from '../components/charts/base';
import { BarrasEmpilhadas, BarrasPercentuais, Colunas, ColunasEmpilhadas, Linhas, PontosFaixa } from '../components/charts/admin';

type Aba = 'geral' | 'adesao' | 'medicao' | 'qualidade' | 'resultados' | 'historico';
const ABAS: [Aba, string][] = [
  ['geral', 'Visão geral'], ['adesao', 'Adesão e uso'], ['medicao', 'Medição do período'],
  ['qualidade', 'Qualidade dos dados'], ['resultados', 'Resultados do Prêmio'], ['historico', 'Série histórica'],
];
const CHAVE_ABA = 'painel-admin.aba';
const COR_ESTAGIO: Record<Estagio, string> = { sem_gestor: 'var(--neutral)', cadastro: 'var(--seq-2)', estruturado: 'var(--seq-4)', medindo: 'var(--seq-6)' };

/** Tribunal com os indicadores já calculados. */
interface Linha {
  t: PATribunal; estagio: Estagio; q: Qualidade; envio: number | null; noPrazo: number | null;
  pA: number | null; pE: number | null; selo: Selo | null; seloOficial: boolean;
}

export default function PainelAdmin() {
  const { certame, setTribunalId } = useApp();
  const { route } = useLocation();
  const [recarga, setRecarga] = useState(0);
  const st = useAsync(async () => {
    if (!certame) return null;
    const [est, ramos, dados] = await Promise.all([getEstrutura(certame.id), getRamos(), getPainelAdmin(certame.id, recarga > 0)]);
    return { est, ramos, dados };
  }, [certame?.id, recarga]);
  const [aba, setAbaState] = useState<Aba>(() => {
    try { const v = localStorage.getItem(CHAVE_ABA) as Aba | null; return v && ABAS.some(([k]) => k === v) ? v : 'geral'; } catch { return 'geral'; }
  });
  const setAba = (a: Aba) => { setAbaState(a); try { localStorage.setItem(CHAVE_ABA, a); } catch { /* */ } };
  const [filtro, setFiltro] = useState<Filtro>({ ramo: '', porte: '' });

  const linhas = useMemo<Linha[]>(() => {
    if (!st.data) return [];
    const { est, dados } = st.data;
    return dados.tribunais.map((t) => {
      const pA = pctResultado(t), pE = pctResultado(t, 'expectativa');
      const oficial = !!t.resultado?.final;
      const selo = oficial
        ? est.selos.find((s) => s.id === t.resultado?.selo_id) ?? null
        : pE == null ? null : seloPara(selosDoTribunal(est, { ramo: t.ramo, id: t.id, porte: porteNaEdicao(est, t.id, t.porte) }), pE);
      return { t, estagio: estagio(t), q: qualidade(t), envio: taxaEnvio(t), noPrazo: taxaEnvio(t, true), pA, pE, selo, seloOficial: oficial };
    });
  }, [st.data]);
  const filtradas = useMemo(() => linhas.filter((l) => passaFiltro(filtro, l.t.ramo, l.t.porte)), [linhas, filtro]);

  if (!certame) return <Empty icone="calendario">Nenhum certame cadastrado ainda. <a href="/admin/certames">Cadastrar certame</a></Empty>;
  if (st.erro) return <><Cabecalho certame={certame.nome} periodo="" /><Erro msg={st.erro} /></>;
  if (st.carregando || !st.data) return <><Cabecalho certame={certame.nome} periodo={`${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}`} /><Loading texto="Calculando os indicadores de todos os tribunais…" /></>;
  const { est, ramos, dados } = st.data;
  const abrir = (id: string) => { setTribunalId(id); route('/visao-tribunais'); };
  const nomeRamo = (c: string) => ramos.find((r) => r.codigo === c)?.nome ?? c;
  const ramoCurto = (c: string) => curtoRamo(nomeRamo(c));
  const sigla = (id: string | null) => dados.tribunais.find((t) => t.id === id)?.sigla ?? '—';
  const ctx: Ctx = { est, ramos, dados, linhas: filtradas, todas: linhas, filtro, abrir, nomeRamo, ramoCurto, sigla, certameAtivo: certame.ativo };

  return (
    <>
      <Cabecalho certame={certame.nome} periodo={`${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}`}
        acoes={<Btn class="btn" type="button" carregando={st.carregando} onClick={() => setRecarga((x) => x + 1)} title={`Calculado em ${new Date(dados.gerado_em).toLocaleString('pt-BR')}`}><Icon n="relogio" />Atualizar</Btn>} />

      <div class="row wrap filtros-admin" role="group" aria-label="Recorte dos tribunais">
        <label class="small muted" for="pa-ramo">Ramo</label>
        <select id="pa-ramo" class="select sm" style={{ width: 'auto' }} value={filtro.ramo} onChange={(e) => setFiltro({ ...filtro, ramo: (e.target as HTMLSelectElement).value })}>
          <option value="">Todos os ramos</option>
          {ramos.map((r) => <option value={r.codigo}>{r.nome}</option>)}
        </select>
        <label class="small muted" for="pa-porte">Porte</label>
        <select id="pa-porte" class="select sm" style={{ width: 'auto' }} value={filtro.porte} onChange={(e) => setFiltro({ ...filtro, porte: (e.target as HTMLSelectElement).value })}>
          <option value="">Todos os portes</option>
          {PORTES.map(([k, r]) => <option value={k}>{r}</option>)}
        </select>
        {(filtro.ramo || filtro.porte) && <button type="button" class="btn ghost sm" onClick={() => setFiltro({ ramo: '', porte: '' })}><Icon n="x" />Limpar</button>}
        <span class="small faint grow" style={{ textAlign: 'right' }}>{filtradas.length} de {linhas.length} tribunais ativos · calculado às {new Date(dados.gerado_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>

      <Kpis ctx={ctx} />

      <div class="tabs" role="tablist" aria-label="Seções do painel">
        {ABAS.map(([k, r]) => <button role="tab" id={'aba-' + k} aria-controls={'painel-' + k} aria-selected={aba === k} onClick={() => setAba(k)}>{r}</button>)}
      </div>
      <div role="tabpanel" id={'painel-' + aba} aria-labelledby={'aba-' + aba} class="stack" style={{ gap: 16 }}>
        {!filtradas.length ? <div class="card"><Empty icone="busca">Nenhum tribunal ativo neste recorte.</Empty></div>
          : aba === 'geral' ? <VisaoGeral ctx={ctx} />
          : aba === 'adesao' ? <Adesao ctx={ctx} />
          : aba === 'medicao' ? <Medicao ctx={ctx} />
          : aba === 'qualidade' ? <QualidadeAba ctx={ctx} />
          : aba === 'resultados' ? <Resultados ctx={ctx} />
          : <Historico ctx={ctx} />}
      </div>
    </>
  );
}

interface Ctx {
  est: Estrutura; ramos: Ramo[]; dados: Dados; linhas: Linha[]; todas: Linha[]; filtro: Filtro;
  abrir: (id: string) => void; nomeRamo: (c: string) => string; ramoCurto: (c: string) => string; sigla: (id: string | null) => string; certameAtivo: boolean;
}

function Cabecalho({ certame, periodo, acoes }: { certame: string; periodo: string; acoes?: ComponentChildren }) {
  return (
    <div class="page-head com-arte">
      <ArteCabecalho nome="painel" />
      <div>
        <h1>Painel do Administrador</h1>
        <p>{certame}{periodo ? ` (${periodo})` : ''} · visão geral do sistema, do comportamento dos tribunais e dos resultados do Prêmio</p>
      </div>
      <div class="row no-print">
        <a class="btn" href="/visao-tribunais"><Icon n="predio" />Visão dos Tribunais</a>
        {acoes}
      </div>
    </div>
  );
}

const somaQ = (ls: Linha[], f: (l: Linha) => number) => ls.reduce((a, l) => a + f(l), 0);
/** "Justiça Estadual" → "Estadual", "Tribunais Superiores" → "Superiores" (rótulos curtos em tabelas e gráficos). */
const curtoRamo = (nome: string) => { const c = nome.replace(/^Justiça (do |da |de )?/i, '').replace(/^Tribunais /i, ''); return c.charAt(0).toUpperCase() + c.slice(1); };
/** Entra na análise de resultados: resultado oficial ou alguma medição registrada no certame (sem isso, o 0% não é desempenho). */
const temResultado = (l: Linha) => l.pA != null && (!!l.t.resultado?.final || l.t.itens.com_medicao > 0);
const fracao = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);
const listaSiglas = (ls: { t: PATribunal }[], max = 10) =>
  ls.slice(0, max).map((l) => l.t.sigla).join(', ') + (ls.length > max ? ` e mais ${ls.length - max}` : '');

// =====================================================================
// Indicadores do topo (respeitam o recorte)
// =====================================================================
function Kpis({ ctx }: { ctx: Ctx }) {
  const ls = ctx.linhas;
  const por = (e: Estagio) => ls.filter((l) => l.estagio === e).length;
  const esperados = somaQ(ls, (l) => enviosEsperados(l.t));
  const enviados = somaQ(ls, (l) => Math.min(l.t.ciclos.enviados, enviosEsperados(l.t)));
  const noPrazo = somaQ(ls, (l) => Math.min(l.t.ciclos.no_prazo, enviosEsperados(l.t)));
  const comCal = ls.filter((l) => l.t.config).length;
  const indices = ls.map((l) => l.q.indice).filter((v): v is number => v != null);
  const comRes = ls.filter(temResultado);
  const pAs = comRes.map((l) => l.pA!);
  const pEs = comRes.map((l) => l.pE).filter((v): v is number => v != null);
  const finais = ls.filter((l) => l.t.resultado?.final).length;
  return (
    <div class="grid g5">
      <div class="card kpi">
        <span class="label">Tribunais medindo</span>
        <span class="value">{por('medindo')}<span class="faint" style={{ fontSize: 18 }}> / {ls.length}</span></span>
        <span class="sub">{por('estruturado')} estruturados · {por('cadastro')} em cadastro · {por('sem_gestor')} sem gestor</span>
      </div>
      <div class="card kpi">
        <span class="label">Pessoas ativas</span>
        <span class="value">{num(somaQ(ls, (l) => l.t.pessoas.gestores + l.t.pessoas.usuarios))}</span>
        <span class="sub">{num(somaQ(ls, (l) => l.t.pessoas.gestores))} gestores · {num(somaQ(ls, (l) => l.t.pessoas.usuarios))} pontos focais · {num(somaQ(ls, (l) => l.t.pessoas.pendentes))} aguardando aprovação</span>
      </div>
      <div class="card kpi">
        <span class="label">Envio da medição</span>
        <span class="value">{pct(fracao(enviados, esperados))}</span>
        <span class="sub">{esperados ? `${pct(fracao(noPrazo, esperados))} no prazo · ` : 'Nenhum período encerrado · '}{comCal} de {ls.length} com calendário definido</span>
      </div>
      <div class="card kpi">
        <span class="label">Qualidade dos dados</span>
        <span class="value">{pct(media(indices))}</span>
        <span class="sub">índice médio · {indices.filter((v) => v < 50).length} tribunal(is) abaixo de 50%</span>
      </div>
      <div class="card kpi">
        <span class="label">{finais === ls.length && finais ? 'Resultado final médio' : 'Resultado médio'}</span>
        <span class="value">{pct(media(pAs))}</span>
        <span class="sub">{finais === ls.length && finais ? `mediana ${pct(mediana(pAs))} · resultado oficial do CNJ` : `projeção ${pct(media(pEs))} · ${comRes.length} tribunais com medição${finais ? ` · ${finais} oficiais` : ''}`}</span>
      </div>
    </div>
  );
}

// =====================================================================
// Visão geral: pendências, adesão por ramo, atividade, agenda e saúde do sistema
// =====================================================================
type Nivel = 'critico' | 'atencao' | 'info';
const NIVEL: Record<Nivel, [string, string]> = { critico: ['alerta', 'var(--critical)'], atencao: ['relogio', 'var(--warning)'], info: ['circulo', 'var(--info)'] };

function VisaoGeral({ ctx }: { ctx: Ctx }) {
  const { dados, linhas: ls, certameAtivo } = ctx;
  const ids = new Set(ls.map((l) => l.t.id));
  const sis = dados.sistema;
  const pendGestores = sis.pendentes.filter((p) => p.papel === 'gestor' && (!p.tribunal_id || ids.has(p.tribunal_id)));
  const pendPF = ls.filter((l) => l.t.pessoas.pendentes > 0);
  const semGestor = ls.filter((l) => l.estagio === 'sem_gestor');
  const semCal = ls.filter((l) => l.estagio !== 'sem_gestor' && !l.t.config);
  const envioBaixo = ls.filter((l) => l.envio != null && l.envio < 0.5).sort((a, b) => (a.envio ?? 0) - (b.envio ?? 0));
  const qualBaixa = ls.filter((l) => l.q.indice != null && l.q.indice < 50).sort((a, b) => (a.q.indice ?? 0) - (b.q.indice ?? 0));
  const integErro = ls.filter((l) => l.t.integracao?.ultima_execucao_status === 'erro');
  const finais = ls.filter((l) => l.t.resultado?.final);
  const semRelatorio = finais.filter((l) => !l.t.relatorio);

  const itens: { nivel: Nivel; texto: ComponentChildren; link?: [string, string] }[] = [];
  if (pendGestores.length) itens.push({ nivel: 'critico', texto: <><b>{pendGestores.length} gestor(es) aguardando a sua aprovação</b> — {pendGestores.slice(0, 6).map((p) => `${p.nome} (${ctx.sigla(p.tribunal_id)}, desde ${dataLocalBR(p.desde)})`).join('; ')}</>, link: ['/admin/usuarios', 'Aprovar'] });
  if (semGestor.length) itens.push({ nivel: 'critico', texto: <><b>{semGestor.length} tribunal(is) sem gestor do Prêmio ativo:</b> {listaSiglas(semGestor, 14)}</>, link: ['/admin/tribunais', 'Tribunais'] });
  if (certameAtivo && semCal.length) itens.push({ nivel: 'atencao', texto: <><b>{semCal.length} tribunal(is) com gestor, mas sem calendário da medição do período:</b> {listaSiglas(semCal, 14)}</> });
  if (envioBaixo.length) itens.push({ nivel: 'atencao', texto: <><b>{envioBaixo.length} tribunal(is) com menos da metade dos envios nos períodos encerrados:</b> {envioBaixo.slice(0, 10).map((l) => `${l.t.sigla} (${pct((l.envio ?? 0) * 100)})`).join(', ')}{envioBaixo.length > 10 ? '…' : ''}</> });
  if (qualBaixa.length) itens.push({ nivel: 'atencao', texto: <><b>{qualBaixa.length} tribunal(is) com qualidade dos dados abaixo de 50%:</b> {qualBaixa.slice(0, 10).map((l) => `${l.t.sigla} (${pct(l.q.indice)})`).join(', ')}{qualBaixa.length > 10 ? '…' : ''}</> });
  if (pendPF.length) itens.push({ nivel: 'info', texto: <><b>{num(somaQ(pendPF, (l) => l.t.pessoas.pendentes))} cadastro(s) aguardando o gestor do tribunal</b> em {pendPF.length} tribunal(is): {pendPF.slice(0, 10).map((l) => `${l.t.sigla} (${l.t.pessoas.pendentes})`).join(', ')}</> });
  if (integErro.length) itens.push({ nivel: 'atencao', texto: <><b>Integração com erro na última execução:</b> {listaSiglas(integErro)}</> });
  if (sis.emails.falhas || sis.emails.atrasados) itens.push({ nivel: sis.emails.falhas ? 'critico' : 'atencao', texto: <><b>E-mails:</b> {sis.emails.falhas} sem envio após 5 tentativas · {sis.emails.atrasados} na fila há mais de 2 horas</> });
  if (!sis.mfa_admin) itens.push({ nivel: 'info', texto: <><b>Verificação em duas etapas não é exigida dos administradores.</b> Ative em Meu perfil e marque "Exigir dos administradores".</>, link: ['/perfil', 'Meu perfil'] });
  if (finais.length && semRelatorio.length) itens.push({ nivel: 'info', texto: <><b>Relatório do Prêmio:</b> {finais.length - semRelatorio.length} de {finais.length} tribunais com resultado oficial já têm relatório publicado. Faltam: {listaSiglas(semRelatorio)}</> });

  // adesão por ramo
  const ramosPresentes = ctx.ramos.filter((r) => ls.some((l) => l.t.ramo === r.codigo));
  const linhasAdesao = ramosPresentes.map((r) => ({
    chave: r.codigo, rotulo: curtoRamo(r.nome),
    valores: ESTAGIOS.map((e) => ls.filter((l) => l.t.ramo === r.codigo && l.estagio === e.k).length),
  }));

  // atividade diária (dias sem alteração entram com zero)
  const hoje = sis.hoje;
  const porDia = new Map(sis.atividade.map((a) => [a.dia, a]));
  const dias: { chave: string; rotulo: string; valor: number }[] = [];
  for (let i = 89; i >= 0; i--) {
    const d = new Date(hoje + 'T12:00:00'); d.setDate(d.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    dias.push({ chave: iso, rotulo: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`, valor: porDia.get(iso)?.alteracoes ?? 0 });
  }
  const totAlt = sis.atividade.reduce((a, x) => a + x.alteracoes, 0);
  const agenda = dados.agenda.map((a) => ({ ...a, tribunais: a.tribunais.filter((id) => ids.has(id)) })).filter((a) => a.tribunais.length);

  return (
    <>
      <div class="card flush">
        <div class="card-head"><div><h3>Pendências da administração</h3><p>O que pede ação agora, no recorte selecionado</p></div></div>
        {itens.length ? (
          <ul class="pendencias-admin" role="list">
            {itens.map((it, k) => {
              const [ic, cor] = NIVEL[it.nivel];
              return (
                <li key={k}>
                  <Icon n={ic} style={{ color: cor, flex: 'none' }} aria-label={it.nivel === 'critico' ? 'Crítico' : it.nivel === 'atencao' ? 'Atenção' : 'Informação'} />
                  <span class="grow">{it.texto}</span>
                  {it.link && <a class="btn sm" href={it.link[0]}>{it.link[1]}</a>}
                </li>
              );
            })}
          </ul>
        ) : <Empty icone="checkc">Nenhuma pendência no recorte selecionado.</Empty>}
      </div>

      <div class="grid g2 topo">
        <div class="card">
          <div class="card-head"><div><h3>Adesão por ramo</h3><p>Estágio de cada tribunal no uso do sistema (passe o mouse para os números)</p></div></div>
          <BarrasEmpilhadas linhas={linhasAdesao} series={ESTAGIOS.map((e) => ({ rotulo: e.rotulo, cor: COR_ESTAGIO[e.k] }))} />
          <p class="small faint" style={{ marginTop: 8 }}>{ESTAGIOS.map((e) => `${e.rotulo}: ${e.dica.toLowerCase()}`).join(' · ')}.</p>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Atividade no sistema</h3><p>Alterações feitas pelas pessoas nos últimos 90 dias (todos os tribunais)</p></div></div>
          <Colunas titulo="Alterações por dia" dados={dias} rotuloCada={15} altura={200}
            dica={(d) => { const a = porDia.get(d.chave); return <><b>{dataBR(d.chave)}</b><div class="r"><span>Alterações</span><em>{num(d.valor)}</em></div><div class="r"><span>Tribunais</span><em>{a?.tribunais ?? 0}</em></div><div class="r"><span>Pessoas</span><em>{a?.pessoas ?? 0}</em></div></>; }} />
          <p class="small muted" style={{ marginTop: 8 }}>{num(totAlt)} alterações em 90 dias · {num(sis.acessos.d7)} pessoa(s) entraram nos últimos 7 dias e {num(sis.acessos.d30)} nos últimos 30.</p>
        </div>
      </div>

      <div class="grid g2 topo">
        <div class="card flush">
          <div class="card-head"><div><h3>Agenda das medições</h3><p>Períodos abertos e os que abrem nos próximos 60 dias</p></div></div>
          {agenda.length ? (
            <div class="table-wrap" style={{ maxHeight: 360 }}><table class="t">
              <thead><tr><th>Data de referência</th><th class="n">Tribunais</th><th>Quais</th></tr></thead>
              <tbody>{agenda.map((a) => (
                <tr key={a.data}>
                  <td class="nowrap"><b>{dataBR(a.data)}</b>{a.abre_em <= hoje && <span class="badge accent" style={{ marginLeft: 6 }}>aberto</span>}
                    <span class="sub">envio até {dataBR(a.fecha_em)}</span></td>
                  <td class="n num">{a.tribunais.length}</td>
                  <td class="small">{a.tribunais.slice(0, 14).map(ctx.sigla).join(', ')}{a.tribunais.length > 14 ? ` e mais ${a.tribunais.length - 14}` : ''}</td>
                </tr>))}
              </tbody>
            </table></div>
          ) : <Empty icone="calendario">Nenhuma medição aberta nem agendada para os próximos 60 dias.</Empty>}
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Saúde do sistema</h3><p>Pessoas, e-mails automáticos, integrações e relatórios</p></div></div>
          <dl class="dl-admin">
            <dt>Pessoas</dt><dd>{sis.usuarios.admins} administrador(es) · {sis.usuarios.gestores} gestores · {sis.usuarios.usuarios} pontos focais · {sis.usuarios.pendentes} pendentes · {sis.usuarios.inativos} inativos · {sis.usuarios.novos_30d} cadastros em 30 dias</dd>
            <dt>E-mails</dt><dd>{num(sis.emails.enviados_30d)} enviados em 30 dias · {sis.emails.na_fila} na fila · {sis.emails.falhas} com falha{sis.emails.ultimo_envio ? ` · último em ${new Date(sis.emails.ultimo_envio).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</dd>
            <dt>Integrações</dt><dd>{sis.integracoes.configuradas} configuradas · {sis.integracoes.coleta_ativa} com leitura diária · {sis.integracoes.token_envio} com token de envio · {sis.integracoes.com_erro} com erro na última execução</dd>
            <dt>Segurança</dt><dd>Verificação em duas etapas {sis.mfa_admin ? 'exigida' : 'opcional'} para administradores</dd>
            <dt>Relatórios</dt><dd>{sis.relatorios} relatório(s) do Prêmio publicados para este certame</dd>
          </dl>
        </div>
      </div>
    </>
  );
}

// =====================================================================
// Tabela ordenável (cabeçalho clicável)
// =====================================================================
interface Coluna<T> { k: string; titulo: string; n?: boolean; valor: (x: T) => number | string | null; cel: (x: T) => ComponentChildren; dica?: string }
function TabelaOrdenavel<T extends { t: PATribunal }>({ itens, colunas, inicial, abrir, rotulo }: {
  itens: T[]; colunas: Coluna<T>[]; inicial: [string, boolean]; abrir: (id: string) => void; rotulo: string;
}) {
  const [[k, asc], setOrdem] = useState<[string, boolean]>(inicial);
  const [busca, setBusca] = useState('');
  const col = colunas.find((c) => c.k === k) ?? colunas[0];
  const lista = itens.filter((x) => !busca || (x.t.sigla + ' ' + x.t.nome).toLowerCase().includes(busca.toLowerCase()))
    .sort((a, b) => {
      const va = col.valor(a), vb = col.valor(b);
      if (va == null && vb == null) return a.t.sigla.localeCompare(b.t.sigla);
      if (va == null) return 1;
      if (vb == null) return -1;
      const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'pt-BR');
      return (asc ? c : -c) || a.t.sigla.localeCompare(b.t.sigla);
    });
  return (
    <>
      <div class="row" style={{ padding: '0 16px 12px' }}>
        <input class="input sm" style={{ width: 240 }} type="search" placeholder="Buscar tribunal" aria-label={`Buscar tribunal em ${rotulo}`}
          value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} />
        <span class="small faint">{lista.length} tribunal(is) · clique no cabeçalho para ordenar e na linha para abrir a visão do tribunal</span>
      </div>
      <div class="table-wrap" style={{ maxHeight: 620 }}><table class="t">
        <thead><tr>{colunas.map((c) => (
          <th key={c.k} class={c.n ? 'n' : undefined} title={c.dica} aria-sort={c.k === k ? (asc ? 'ascending' : 'descending') : undefined}>
            <button type="button" class="th-ordenar" onClick={() => setOrdem([c.k, c.k === k ? !asc : !c.n])}>
              {c.titulo}{c.k === k ? (asc ? ' ↑' : ' ↓') : ''}
            </button>
          </th>))}</tr></thead>
        <tbody>{lista.map((x) => (
          <tr key={x.t.id} class="click" tabIndex={0} onClick={() => abrir(x.t.id)} onKeyDown={(e) => { if (e.key === 'Enter') abrir(x.t.id); }}>
            {colunas.map((c) => <td key={c.k} class={c.n ? 'n num' : undefined}>{c.cel(x)}</td>)}
          </tr>))}
        </tbody>
      </table></div>
    </>
  );
}

const celTribunal = (ctx: Ctx) => (l: Linha) => (
  <span title={l.t.nome}><b>{l.t.sigla}</b><span class="sub nowrap">{ctx.ramoCurto(l.t.ramo)} · {rotuloPorte(l.t.porte)}</span></span>
);
const EstagioChip = ({ e }: { e: Estagio }) => (
  <span class="status nowrap"><i class="dot-estagio" style={{ background: COR_ESTAGIO[e] }} />{ESTAGIOS.find((x) => x.k === e)!.rotulo}</span>
);

// =====================================================================
// Adesão e uso
// =====================================================================
function Adesao({ ctx }: { ctx: Ctx }) {
  const ls = ctx.linhas;
  const tot = (f: (l: Linha) => number) => somaQ(ls, f);
  return (
    <>
      <div class="grid g4">
        <MiniKpi rotulo="Gestores ativos" valor={num(tot((l) => l.t.pessoas.gestores))} sub={`${ls.filter((l) => l.t.pessoas.gestores >= 2).length} tribunal(is) com 2 gestores`} />
        <MiniKpi rotulo="Pontos focais ativos" valor={num(tot((l) => l.t.pessoas.usuarios))} sub={`${num(tot((l) => l.t.pessoas.pendentes))} aguardando aprovação · ${num(tot((l) => l.t.pessoas.inativos))} inativos`} />
        <MiniKpi rotulo="Unidades cadastradas" valor={num(tot((l) => l.t.unidades.total))} sub={`${pct(fracao(tot((l) => l.t.unidades.com_ponto_focal), tot((l) => l.t.unidades.total)))} com ponto focal ativo`} />
        <MiniKpi rotulo="Itens com unidade responsável" valor={pct(fracao(tot((l) => l.t.itens.com_unidade), tot((l) => l.t.itens.total)))} sub={`${num(tot((l) => l.t.itens.com_unidade))} de ${num(tot((l) => l.t.itens.total))} itens acompanhados`} />
      </div>
      <div class="card flush">
        <div class="card-head"><div><h3>Adesão e uso por tribunal</h3><p>Pessoas, unidades, atribuição dos itens, último acesso e alterações nos últimos 30 dias</p></div></div>
        <TabelaOrdenavel rotulo="adesão" itens={ls} abrir={ctx.abrir} inicial={['estagio', true]} colunas={[
          { k: 'sigla', titulo: 'Tribunal', valor: (l) => l.t.sigla, cel: celTribunal(ctx) },
          { k: 'estagio', titulo: 'Estágio', valor: (l) => ESTAGIOS.findIndex((e) => e.k === l.estagio), cel: (l) => <EstagioChip e={l.estagio} /> },
          { k: 'gestores', titulo: 'Gestores', n: true, valor: (l) => l.t.pessoas.gestores, cel: (l) => `${l.t.pessoas.gestores}/2` },
          { k: 'usuarios', titulo: 'Pontos focais', n: true, valor: (l) => l.t.pessoas.usuarios, cel: (l) => l.t.pessoas.usuarios },
          { k: 'pendentes', titulo: 'Pendentes', n: true, valor: (l) => l.t.pessoas.pendentes, cel: (l) => l.t.pessoas.pendentes || <span class="faint">0</span> },
          { k: 'unidades', titulo: 'Unidades', n: true, dica: 'com ponto focal ativo / cadastradas', valor: (l) => l.t.unidades.total, cel: (l) => <span class="nowrap">{l.t.unidades.com_ponto_focal} / {l.t.unidades.total}</span> },
          { k: 'atrib', titulo: 'Itens com responsável', valor: (l) => (l.t.itens.total ? l.t.itens.com_unidade / l.t.itens.total : null), cel: (l) => l.t.itens.total ? <ProgressCell valor={l.t.itens.com_unidade} max={l.t.itens.total} /> : <span class="faint">—</span> },
          { k: 'acesso', titulo: 'Último acesso', valor: (l) => l.t.pessoas.ultimo_acesso, cel: (l) => <span class="small nowrap">{l.t.pessoas.ultimo_acesso ? dataLocalBR(l.t.pessoas.ultimo_acesso) : <span class="faint">—</span>}</span> },
          { k: 'alt', titulo: 'Alterações (30 d)', n: true, valor: (l) => l.t.atividade.alteracoes_30d, cel: (l) => num(l.t.atividade.alteracoes_30d) },
          { k: 'publica', titulo: 'Página pública', valor: (l) => (l.t.pagina_publica ? 1 : 0), cel: (l) => l.t.pagina_publica ? <span class="badge accent">sim</span> : <span class="faint small">não</span> },
        ]} />
      </div>
    </>
  );
}

function MiniKpi({ rotulo, valor, sub }: { rotulo: string; valor: ComponentChildren; sub?: ComponentChildren }) {
  return <div class="card kpi"><span class="label">{rotulo}</span><span class="value" style={{ fontSize: 24 }}>{valor}</span>{sub && <span class="sub">{sub}</span>}</div>;
}

// =====================================================================
// Medição do período: calendário escolhido pelos tribunais, períodos e envios
// =====================================================================
function Medicao({ ctx }: { ctx: Ctx }) {
  const ls = ctx.linhas;
  const comCfg = ls.filter((l) => l.t.config);
  const quinz = comCfg.filter((l) => l.t.config!.periodicidade === 'quinzenal').length;
  const fixo = comCfg.filter((l) => regraDaConfig(l.t.config!).regra === 'dia_fixo');
  const semana = comCfg.filter((l) => regraDaConfig(l.t.config!).regra === 'dia_semana');
  const contaDia = new Array(31).fill(0) as number[];
  for (const l of fixo) for (const d of regraDaConfig(l.t.config!).dias ?? []) contaDia[Math.min(31, d) - 1]++;
  const contaSemana = new Array(7).fill(0) as number[];
  for (const l of semana) { const ds = regraDaConfig(l.t.config!).dia_semana; if (ds != null) contaSemana[ds]++; }
  const contaPrazo = new Array(15).fill(0) as number[];
  for (const l of comCfg) contaPrazo[Math.min(15, Math.max(1, l.t.config!.prazo_dias)) - 1]++;
  const quemDia = (d: number) => fixo.filter((l) => (regraDaConfig(l.t.config!).dias ?? []).some((x) => Math.min(31, x) === d)).map((l) => l.t.sigla);
  const prazoMedio = media(comCfg.map((l) => l.t.config!.prazo_dias));
  const reab = somaQ(ls, (l) => l.t.ciclos.reaberturas);

  return (
    <>
      <div class="grid g4">
        <MiniKpi rotulo="Calendário definido" valor={<>{comCfg.length}<span class="faint" style={{ fontSize: 16 }}> / {ls.length}</span></>} sub={`${quinz} quinzenal · ${comCfg.length - quinz} mensal`} />
        <MiniKpi rotulo="Regra das datas" valor={`${fixo.length} · ${semana.length}`} sub="dia fixo do mês · dia da semana" />
        <MiniKpi rotulo="Prazo médio para envio" valor={prazoMedio == null ? '—' : `${num(Math.round(prazoMedio * 10) / 10)} dias`} sub="a partir da data de referência" />
        <MiniKpi rotulo="Reaberturas concedidas" valor={num(reab)} sub="pelos gestores, a unidades que perderam o prazo" />
      </div>
      <div class="card">
        <div>
          <div class="card-head"><div><h3>Dias do mês escolhidos</h3><p>Tribunais que medem em cada dia (regra por dia fixo; "últ." = último dia do mês)</p></div></div>
          <Colunas titulo="Dias do mês escolhidos" rotuloCada={2} formato={(v) => String(Math.round(v))}
            dados={contaDia.map((v, i) => ({ chave: String(i + 1), rotulo: i === 30 ? 'últ.' : String(i + 1), valor: v }))}
            dica={(d) => <><b>{d.chave === '31' ? 'Último dia do mês' : `Dia ${d.chave}`}</b><div class="r"><span>Tribunais</span><em>{d.valor}</em></div>{d.valor > 0 && <div class="small muted">{quemDia(Number(d.chave)).join(', ')}</div>}</>} />
        </div>
      </div>
      <div class="grid g2 topo">
        <div class="card">
          <div class="card-head"><div><h3>Dias da semana</h3><p>Tribunais que medem em cada dia da semana (regra por dia da semana)</p></div></div>
          <Colunas titulo="Dias da semana escolhidos" cor="var(--s7)" formato={(v) => String(Math.round(v))}
            dados={contaSemana.map((v, i) => ({ chave: String(i), rotulo: DIAS_SEMANA_CURTO[i], valor: v }))}
            dica={(d) => <><b>{DIAS_SEMANA[Number(d.chave)]}</b><div class="r"><span>Tribunais</span><em>{d.valor}</em></div><div class="small muted">{semana.filter((l) => regraDaConfig(l.t.config!).dia_semana === Number(d.chave)).map((l) => l.t.sigla).join(', ')}</div></>} />
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Prazo para envio</h3><p>Tribunais por número de dias em que o período fica aberto</p></div></div>
          <Colunas titulo="Prazo para envio" cor="var(--s3)" formato={(v) => String(Math.round(v))} rotuloCada={2}
            dados={contaPrazo.map((v, i) => ({ chave: String(i + 1), rotulo: String(i + 1), valor: v }))} />
        </div>
      </div>
      <div class="card flush">
        <div class="card-head"><div><h3>Medição do período por tribunal</h3><p>Calendário escolhido pelo gestor, períodos, envios das unidades e fonte dos dados</p></div></div>
        <TabelaOrdenavel rotulo="medição" itens={ls} abrir={ctx.abrir} inicial={['envio', true]} colunas={[
          { k: 'sigla', titulo: 'Tribunal', valor: (l) => l.t.sigla, cel: celTribunal(ctx) },
          { k: 'regra', titulo: 'Calendário', valor: (l) => (l.t.config ? descreverRegra(regraDaConfig(l.t.config)) : null),
            cel: (l) => l.t.config ? <><span class="small" style={{ display: 'block', minWidth: 190 }}>{descreverRegra(regraDaConfig(l.t.config))}</span><span class="sub">{l.t.config.periodicidade === 'quinzenal' ? 'quinzenal' : 'mensal'} · desde {dataBR(l.t.config.inicio)}</span></> : <span class="faint small">não definido</span> },
          { k: 'prazo', titulo: 'Prazo', n: true, valor: (l) => l.t.config?.prazo_dias ?? null, cel: (l) => l.t.config ? `${l.t.config.prazo_dias} d` : '—' },
          { k: 'periodos', titulo: 'Períodos', n: true, dica: 'encerrados / total', valor: (l) => l.t.ciclos.total, cel: (l) => l.t.ciclos.total ? <span class="nowrap">{l.t.ciclos.encerrados} / {l.t.ciclos.total}{l.t.ciclos.abertos ? <span class="badge accent" style={{ marginLeft: 6 }}>aberto</span> : null}</span> : <span class="faint">0</span> },
          { k: 'proxima', titulo: 'Próxima', valor: (l) => l.t.ciclos.proxima, cel: (l) => <span class="small nowrap">{l.t.ciclos.proxima ? dataBR(l.t.ciclos.proxima) : '—'}</span> },
          { k: 'envio', titulo: 'Envio', dica: 'envios das unidades nos períodos encerrados', valor: (l) => l.envio, cel: (l) => l.envio == null ? <span class="faint small">sem período encerrado</span> : <ProgressCell valor={l.envio * 100} max={100} cor={l.envio < 0.5 ? 'var(--critical)' : 'var(--s1)'} /> },
          { k: 'prazoOk', titulo: 'No prazo', n: true, valor: (l) => l.noPrazo, cel: (l) => pct(l.noPrazo == null ? null : l.noPrazo * 100) },
          { k: 'reab', titulo: 'Reaberturas', n: true, valor: (l) => l.t.ciclos.reaberturas, cel: (l) => l.t.ciclos.reaberturas || <span class="faint">0</span> },
          { k: 'auto', titulo: 'Itens automáticos', n: true, dica: 'itens com fonte DataJud ou sistema do tribunal', valor: (l) => l.t.itens.automaticos, cel: (l) => l.t.itens.automaticos || <span class="faint">0</span> },
          { k: 'integ', titulo: 'Integração', valor: (l) => l.t.integracao?.ultima_execucao_status ?? null,
            cel: (l) => !l.t.integracao ? <span class="faint small">—</span> : <span class="small nowrap">{l.t.integracao.ultima_execucao_status === 'erro' ? <><Icon n="alerta" style={{ color: 'var(--critical)' }} /> erro</> : l.t.integracao.ultima_execucao_status ?? 'sem execução'}{l.t.integracao.coleta_ativa ? ' · diária' : ''}</span> },
        ]} />
      </div>
    </>
  );
}

// =====================================================================
// Qualidade dos dados
// =====================================================================
const passo = (v: number | null) => (v == null ? -1 : Math.max(0, Math.min(7, Math.floor(v * 8 - 1e-9))));
function CelQ({ v }: { v: number | null }) {
  if (v == null) return <td class="q vazio">—</td>;
  return <td class={'q k' + passo(v)}>{Math.round(v * 100)}%</td>;
}

function QualidadeAba({ ctx }: { ctx: Ctx }) {
  const ls = ctx.linhas.filter((l) => l.q.indice != null);
  const sem = ctx.linhas.length - ls.length;
  const mediaComp = COMPONENTES.map((c) => {
    const vs = ls.map((l) => l.q.componentes[c.k]).filter((v): v is number => v != null);
    return { chave: c.k, rotulo: c.rotulo, valor: vs.length ? (media(vs) ?? 0) * 100 : null, dica: `${c.dica} · ${vs.length} tribunal(is) com o dado` };
  });
  const faixas = new Array(10).fill(0) as number[];
  for (const l of ls) faixas[Math.min(9, Math.floor((l.q.indice ?? 0) / 10))]++;
  const [ordem, setOrdem] = useState<'indice' | 'sigla'>('indice');
  const lista = [...ls].sort((a, b) => (ordem === 'sigla' ? a.t.sigla.localeCompare(b.t.sigla) : (a.q.indice ?? 0) - (b.q.indice ?? 0)));
  const ajustes = ctx.linhas.filter((l) => l.t.medicoes.registros >= 10)
    .map((l) => ({ l, p: (l.t.medicoes.ajustes_manuais / l.t.medicoes.registros) * 100 })).filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p).slice(0, 8);

  return (
    <>
      <div class="alert info small">
        O <b>índice de qualidade</b> de cada tribunal é a média dos componentes abaixo que já se aplicam a ele (de 0 a 100%):
        {' '}{COMPONENTES.map((c) => `${c.rotulo.toLowerCase()} (${c.dica.toLowerCase()})`).join('; ')}.
        {sem > 0 && ` ${sem} tribunal(is) sem gestor ou sem itens ficam fora do índice.`}
      </div>
      <div class="grid g3 topo">
        <div class="card span2">
          <div class="card-head"><div><h3>Média dos componentes</h3><p>Média entre os tribunais do recorte</p></div></div>
          <BarrasPercentuais rotuloW={170} itens={[...mediaComp, { chave: 'indice', rotulo: 'Índice de qualidade', valor: media(ls.map((l) => l.q.indice!)), cor: 'var(--s7)', dica: 'Média dos componentes' }]} />
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Distribuição do índice</h3><p>Tribunais por faixa de 10 pontos</p></div></div>
          <Colunas titulo="Distribuição do índice de qualidade" cor="var(--s7)" formato={(v) => String(Math.round(v))} altura={190}
            dados={faixas.map((v, i) => ({ chave: String(i), rotulo: `${i * 10}`, valor: v }))}
            dica={(d) => <><b>{Number(d.chave) * 10}% a {Number(d.chave) * 10 + 10}%</b><div class="r"><span>Tribunais</span><em>{d.valor}</em></div></>} />
          {ajustes.length > 0 && <>
            <div class="card-head" style={{ marginTop: 12 }}><div><h3>Ajustes manuais da pontuação</h3><p>Maior proporção de registros com a pontuação ajustada à mão (a conferir)</p></div></div>
            <ul class="lista-simples">{ajustes.map(({ l, p }) => <li key={l.t.id}><button type="button" class="link" onClick={() => ctx.abrir(l.t.id)}>{l.t.sigla}</button><span class="num">{pct(p)}</span></li>)}</ul>
          </>}
        </div>
      </div>
      <div class="card flush">
        <div class="card-head">
          <div><h3>Qualidade por tribunal</h3><p>Cada célula: percentual atendido do componente (mais escuro = melhor); clique na linha para abrir o tribunal</p></div>
          <div class="seg" role="group" aria-label="Ordenar">
            <button type="button" aria-pressed={ordem === 'indice'} onClick={() => setOrdem('indice')}>Pior índice primeiro</button>
            <button type="button" aria-pressed={ordem === 'sigla'} onClick={() => setOrdem('sigla')}>Sigla</button>
          </div>
        </div>
        <div class="table-wrap" style={{ maxHeight: 640 }}><table class="t tabela-q">
          <thead><tr><th>Tribunal</th>{COMPONENTES.map((c) => <th key={c.k} class="c" title={c.dica}>{c.curto}</th>)}<th class="c">Índice</th></tr></thead>
          <tbody>{lista.map((l) => (
            <tr key={l.t.id} class="click" tabIndex={0} onClick={() => ctx.abrir(l.t.id)} onKeyDown={(e) => { if (e.key === 'Enter') ctx.abrir(l.t.id); }}>
              <td><b>{l.t.sigla}</b><span class="sub">{ctx.nomeRamo(l.t.ramo)} · {rotuloPorte(l.t.porte)}</span></td>
              {COMPONENTES.map((c) => <CelQ key={c.k} v={l.q.componentes[c.k]} />)}
              <CelQ v={l.q.indice == null ? null : l.q.indice / 100} />
            </tr>))}
          </tbody>
        </table></div>
        <div class="legend" style={{ padding: '10px 16px 14px', alignItems: 'center' }}>
          <span>0%{[0, 1, 2, 3, 4, 5, 6, 7].map((k) => <i key={k} style={{ background: `var(--seq-${k})` }} />)}100%</span>
          <span>— = ainda não se aplica (ex.: sem período encerrado ou sem registro de medição)</span>
        </div>
      </div>
    </>
  );
}

// =====================================================================
// Resultados do Prêmio: geral, por ramo, por porte e por tribunal
// =====================================================================
type Grupo = 'ramo' | 'porte' | 'ramo_porte';
function Resultados({ ctx }: { ctx: Ctx }) {
  const { est } = ctx;
  const todosFinais = ctx.linhas.every((l) => l.t.resultado?.final);
  const [medida, setMedida] = useState<'atual' | 'projecao'>('atual');
  const [grupo, setGrupo] = useState<Grupo>('ramo');
  const m = todosFinais ? 'atual' : medida;
  const val = (l: Linha) => (m === 'atual' ? l.pA : l.pE);
  const ls = ctx.linhas.filter((l) => temResultado(l) && val(l) != null);
  const semDado = ctx.linhas.length - ls.length;
  const vals = ls.map((l) => val(l)!);
  const ord = [...ls].sort((a, b) => val(b)! - val(a)!);
  const finais = ls.filter((l) => l.t.resultado?.final).length;

  const chaveGrupo = (l: Linha) => grupo === 'ramo' ? l.t.ramo : grupo === 'porte' ? (l.t.porte ?? '') : `${l.t.ramo}|${l.t.porte ?? ''}`;
  const rotuloGrupo = (k: string) => grupo === 'ramo' ? ctx.ramoCurto(k) : grupo === 'porte' ? rotuloPorte(k || null)
    : `${ctx.ramoCurto(k.split('|')[0])} · ${rotuloPorte(k.split('|')[1] || null)}`;
  const ordemGrupo = (k: string) => grupo === 'porte' ? ['grande', 'medio', 'pequeno', ''].indexOf(k)
    : (ctx.ramos.find((r) => r.codigo === k.split('|')[0])?.ordem ?? 99) * 10 + ['grande', 'medio', 'pequeno', ''].indexOf(k.split('|')[1] ?? '');
  const chaves = [...new Set(ls.map(chaveGrupo))].sort((a, b) => ordemGrupo(a) - ordemGrupo(b));
  const grupos = chaves.map((k) => {
    const g = ls.filter((l) => chaveGrupo(l) === k);
    return {
      chave: k, rotulo: rotuloGrupo(k), mediana: mediana(g.map((l) => val(l)!)),
      pontos: g.map((l) => ({ id: l.t.id, rotulo: `${l.t.sigla} · ${ctx.ramoCurto(l.t.ramo)} · ${rotuloPorte(l.t.porte)}`, valor: val(l)!, extra: l.selo ? `Selo ${l.selo.nome}${l.seloOficial ? '' : ' (projetado pelo limiar)'}` : 'Sem selo' })),
    };
  });

  // selos: concedido (resultado oficial) ou projetado pelo limiar da categoria
  const selosOrd = [...est.selos].sort((a, b) => b.percentual_minimo - a.percentual_minimo);
  const contaSelo = selosOrd.map((s) => ({ chave: s.id, rotulo: s.nome, valor: ls.filter((l) => l.selo?.id === s.id).length, cor: corSelo(s.nome) }));
  contaSelo.push({ chave: 'nenhum', rotulo: 'Sem selo', valor: ls.filter((l) => !l.selo).length, cor: 'var(--sem-selo)' });

  // eixos: soma dos pontos dos tribunais do recorte
  const eixos = est.eixos.map((e, i) => {
    let a = 0, x = 0, p = 0;
    for (const l of ls) for (const r of l.t.resultado?.eixos ?? []) if (r.eixo_id === e.id) { a += r.atual; p += r.expectativa; x += r.maximo; }
    return { chave: e.id, rotulo: e.nome, valor: x ? ((m === 'atual' ? a : p) / x) * 100 : null, cor: corSerie(i) };
  }).filter((e) => e.valor != null);

  if (!ls.length) return <div class="card"><Empty icone="regua">Nenhum tribunal do recorte tem medição registrada ou resultado oficial neste certame.</Empty></div>;
  const reqs = requisitosNoFiltro(ctx.dados.requisitos, ctx.filtro);
  const nomeReq = (id: string) => est.requisitos.find((r) => r.id === id);
  const pReq = (r: (typeof reqs)[number]) => (m === 'atual' ? r.pct : r.pctExp);
  const piores = [...reqs].sort((a, b) => pReq(a) - pReq(b)).slice(0, 10);
  const melhores = [...reqs].sort((a, b) => pReq(b) - pReq(a)).slice(0, 10);

  return (
    <>
      <div class="row wrap" style={{ justifyContent: 'space-between' }}>
        <div class="row wrap">
          {!todosFinais && (
            <div class="seg" role="group" aria-label="Medida">
              <button type="button" aria-pressed={medida === 'atual'} onClick={() => setMedida('atual')}>Pontuação atual</button>
              <button type="button" aria-pressed={medida === 'projecao'} onClick={() => setMedida('projecao')}>Projeção final</button>
            </div>
          )}
          <div class="seg" role="group" aria-label="Agrupar por">
            <button type="button" aria-pressed={grupo === 'ramo'} onClick={() => setGrupo('ramo')}>Por ramo</button>
            <button type="button" aria-pressed={grupo === 'porte'} onClick={() => setGrupo('porte')}>Por porte</button>
            <button type="button" aria-pressed={grupo === 'ramo_porte'} onClick={() => setGrupo('ramo_porte')}>Ramo e porte</button>
          </div>
        </div>
        <span class="small muted">{finais} de {ls.length} com resultado oficial do CNJ{finais < ls.length ? ' · os demais pela medição registrada no sistema' : ''}{semDado ? ` · ${semDado} sem medição ficam fora` : ''}</span>
      </div>

      <div class="grid g4">
        <MiniKpi rotulo="Média" valor={pct(media(vals))} sub={`${ls.length} tribunais`} />
        <MiniKpi rotulo="Mediana" valor={pct(mediana(vals))} sub={vals.length > 3 ? `metade entre ${pct(quartil(vals, 0.25))} e ${pct(quartil(vals, 0.75))}` : undefined} />
        <MiniKpi rotulo="Maior resultado" valor={ord[0] ? pct(val(ord[0])) : '—'} sub={ord[0] ? `${ord[0].t.sigla} · ${ctx.ramoCurto(ord[0].t.ramo)} · ${rotuloPorte(ord[0].t.porte)}` : undefined} />
        <MiniKpi rotulo="Menor resultado" valor={ord.length ? pct(val(ord[ord.length - 1])) : '—'} sub={ord.length ? `${ord[ord.length - 1].t.sigla} · ${ctx.ramoCurto(ord[ord.length - 1].t.ramo)} · ${rotuloPorte(ord[ord.length - 1].t.porte)}` : undefined} />
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Distribuição dos resultados</h3><p>Cada ponto é um tribunal ({m === 'atual' ? 'percentual da pontuação máxima' : 'projeção da pontuação final'}); o traço marca a mediana do grupo</p></div></div>
        <PontosFaixa grupos={grupos} onSelect={ctx.abrir}
          referencias={est.selos.filter((s) => s.percentual_minimo > 0).map((s) => ({ valor: Number(s.percentual_minimo), rotulo: `${s.nome} ${Math.round(Number(s.percentual_minimo))}%`, cor: corSelo(s.nome) }))} />
        <p class="small faint" style={{ marginTop: 6 }}>Os limiares variam por ramo e porte na maioria das edições; as linhas mostram o limiar geral de cada selo.</p>
      </div>

      <div class="grid g2 topo">
        <div class="card">
          <div class="card-head"><div><h3>{todosFinais ? 'Selos concedidos' : 'Selos'}</h3><p>{todosFinais ? 'Pela apuração do regulamento ou pela lista oficial do CNJ' : 'Concedido (resultado oficial) ou projetado pelo limiar da categoria, sem a regra de colocação'}</p></div></div>
          <Colunas titulo="Tribunais por selo" dados={contaSelo} formato={(v) => String(Math.round(v))} altura={200}
            dica={(d) => <><b>{d.rotulo}</b><div class="r"><span>Tribunais</span><em>{d.valor}</em></div><div class="small muted">{ls.filter((l) => (l.selo?.id ?? 'nenhum') === d.chave).map((l) => l.t.sigla).join(', ')}</div></>} />
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Desempenho por eixo</h3><p>Pontos {m === 'atual' ? 'obtidos' : 'projetados'} ÷ máximo, somando os tribunais do recorte</p></div></div>
          <BarrasPercentuais itens={eixos} rotuloW={170} />
        </div>
      </div>

      <div class="grid g2 topo">
        <TabelaRequisitos titulo="Requisitos com menor desempenho" sub="Onde os tribunais mais perdem pontos: candidatos a orientação e apoio" lista={piores} nomeReq={nomeReq} p={pReq} />
        <TabelaRequisitos titulo="Requisitos com maior desempenho" sub="Os mais atendidos pelos tribunais do recorte" lista={melhores} nomeReq={nomeReq} p={pReq} />
      </div>

      <div class="card flush">
        <div class="card-head"><div><h3>Classificação dos tribunais</h3><p>Resultado individual no recorte; clique para abrir a visão do tribunal</p></div></div>
        <TabelaOrdenavel rotulo="classificação" itens={ls} abrir={ctx.abrir} inicial={['res', false]} colunas={[
          { k: 'pos', titulo: '#', n: true, valor: (l) => ord.indexOf(l), cel: (l) => `${ord.indexOf(l) + 1}º` },
          { k: 'sigla', titulo: 'Tribunal', valor: (l) => l.t.sigla, cel: celTribunal(ctx) },
          { k: 'res', titulo: todosFinais ? 'Resultado final' : 'Atual', valor: (l) => l.pA, cel: (l) => <ProgressCell valor={l.pA ?? 0} max={100} /> },
          ...(todosFinais ? [] : [{ k: 'proj', titulo: 'Projeção', n: true, valor: (l: Linha) => l.pE, cel: (l: Linha) => pct(l.pE) }]),
          { k: 'pts', titulo: 'Pontos', n: true, valor: (l) => l.t.resultado?.atual ?? null, cel: (l) => <span class="nowrap">{num(l.t.resultado?.atual)} / {num(l.t.resultado?.maximo)}</span> },
          { k: 'selo', titulo: 'Selo', valor: (l) => l.selo?.ordem ?? -1, cel: (l) => <span class="nowrap"><SeloChip selo={l.selo} vazio="Sem selo" />{l.selo && !l.seloOficial ? <span class="faint small"> (projetado)</span> : null}</span> },
          { k: 'fonte', titulo: 'Origem', valor: (l) => (l.t.resultado?.final ? 1 : 0), cel: (l) => l.t.resultado?.final ? <span class="badge accent">oficial CNJ</span> : <span class="small muted">medição</span> },
        ]} />
      </div>
    </>
  );
}

function quartil(v: number[], q: number): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b), pos = (s.length - 1) * q, b = Math.floor(pos), r = pos - b;
  return s[b + 1] !== undefined ? s[b] + r * (s[b + 1] - s[b]) : s[b];
}

function TabelaRequisitos({ titulo, sub, lista, nomeReq, p }: {
  titulo: string; sub: string; lista: ReturnType<typeof requisitosNoFiltro>;
  nomeReq: (id: string) => { codigo: string; titulo: string; referencia: string | null } | undefined; p: (r: ReturnType<typeof requisitosNoFiltro>[number]) => number;
}) {
  return (
    <div class="card flush">
      <div class="card-head"><div><h3>{titulo}</h3><p>{sub}</p></div></div>
      {lista.length ? (
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Requisito</th><th>Média</th><th class="n" title="tribunais com a pontuação máxima do requisito">Máximo</th><th class="n" title="tribunais sem ponto no requisito">Zerados</th></tr></thead>
          <tbody>{lista.map((r) => {
            const q = nomeReq(r.requisito_id);
            return (
              <tr key={r.requisito_id}>
                <td><b>{q?.referencia || q?.codigo || 'Requisito'}</b><span class="sub" style={{ maxWidth: 320 }}>{q?.titulo}</span></td>
                <td><ProgressCell valor={p(r)} max={100} /></td>
                <td class="n num">{r.cheios}<span class="faint">/{r.com_dado}</span></td>
                <td class="n num">{r.zerados}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      ) : <Empty icone="regua">Sem dados de requisitos no recorte.</Empty>}
    </div>
  );
}

// =====================================================================
// Série histórica dos resultados oficiais
// =====================================================================
const CATEGORIA_SELO = ['Excelência', 'Diamante', 'Ouro', 'Prata'];
const categoriaSelo = (nome: string | undefined) => {
  const n = (nome ?? '').toLowerCase();
  return CATEGORIA_SELO.find((c) => n.includes(c.toLowerCase().slice(0, 5))) ?? nome ?? 'Sem selo';
};

function Historico({ ctx }: { ctx: Ctx }) {
  const { dados, filtro, ramos } = ctx;
  const trib = new Map(dados.tribunais.map((t) => [t.id, t]));
  const eds = dados.historico.filter((h) => h.resultados.length);
  const [foco, setFoco] = useState<string>(ctx.linhas[0]?.t.id ?? '');
  if (!eds.length) return <div class="card"><Empty icone="relogio">Ainda não há resultados oficiais importados para formar a série histórica.</Empty></div>;
  const anos = eds.map((h) => String(h.ano));
  const porteEm = (h: (typeof eds)[number], id: string) => h.portes[id] ?? trib.get(id)?.porte ?? null;
  const noRecorte = (h: (typeof eds)[number]) => h.resultados.filter((r) => { const t = trib.get(r.t); return t && passaFiltro(filtro, t.ramo, porteEm(h, r.t)); });
  const ramosSerie = ramos.filter((r) => !filtro.ramo || r.codigo === filtro.ramo).filter((r) => eds.some((h) => noRecorte(h).some((x) => trib.get(x.t)?.ramo === r.codigo)));
  const mediaRamo = (h: (typeof eds)[number], ramo: string | null) => media(noRecorte(h).filter((x) => !ramo || trib.get(x.t)?.ramo === ramo).map((x) => x.p));
  const series = [
    ...ramosSerie.map((r) => ({ rotulo: curtoRamo(r.nome), cor: corSerie(ramos.findIndex((z) => z.codigo === r.codigo)), valores: eds.map((h) => mediaRamo(h, r.codigo)) })),
    ...(ramosSerie.length > 1 ? [{ rotulo: 'Todos do recorte', cor: 'var(--text-2)', tracejada: true, valores: eds.map((h) => mediaRamo(h, null)) }] : []),
  ];
  const corCat: Record<string, string> = { 'Excelência': 'var(--selo-excelencia)', Diamante: 'var(--selo-diamante)', Ouro: 'var(--selo-ouro)', Prata: 'var(--selo-prata)', 'Sem selo': 'var(--sem-selo)' };
  const cats = [...CATEGORIA_SELO, 'Sem selo'].filter((c) => eds.some((h) => noRecorte(h).some((x) => categoriaSelo(h.selos.find((s) => s.id === x.s)?.nome) === c)));
  const seriesSelos = cats.map((c) => ({ rotulo: c, cor: corCat[c] ?? 'var(--neutral)', valores: eds.map((h) => noRecorte(h).filter((x) => categoriaSelo(h.selos.find((s) => s.id === x.s)?.nome) === c).length) }));

  const t = trib.get(foco);
  const trajetoria = eds.map((h) => ({ h, r: h.resultados.find((x) => x.t === foco) }));

  return (
    <>
      <div class="grid g2 topo">
        <div class="card">
          <div class="card-head"><div><h3>Resultado médio por ramo</h3><p>Percentual oficial (com penalidades e pontos extras) em cada edição</p></div></div>
          <Linhas x={anos} series={series} />
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Selos concedidos por edição</h3><p>Tribunais do recorte em cada selo</p></div></div>
          <ColunasEmpilhadas x={anos} series={seriesSelos} />
        </div>
      </div>
      <div class="card">
        <div class="card-head">
          <div><h3>Trajetória de um tribunal</h3><p>Resultado oficial do tribunal e a média do seu ramo em cada edição</p></div>
          <select class="select sm" style={{ width: 'auto' }} aria-label="Tribunal da trajetória" value={foco} onChange={(e) => setFoco((e.target as HTMLSelectElement).value)}>
            {[...ctx.linhas].sort((a, b) => a.t.sigla.localeCompare(b.t.sigla)).map((l) => <option value={l.t.id}>{l.t.sigla}</option>)}
          </select>
        </div>
        {t ? (
          <div class="grid g2 topo">
            <Linhas x={anos} altura={240} series={[
              { rotulo: t.sigla, cor: 'var(--s1)', valores: trajetoria.map((x) => x.r?.p ?? null) },
              { rotulo: `Média · ${ctx.ramoCurto(t.ramo)}`, cor: 'var(--text-2)', tracejada: true, valores: eds.map((h) => media(h.resultados.filter((x) => trib.get(x.t)?.ramo === t.ramo).map((x) => x.p))) },
            ]} />
            <div class="table-wrap"><table class="t">
              <thead><tr><th>Edição</th><th class="n">Resultado</th><th>Selo</th><th class="n">Colocação</th></tr></thead>
              <tbody>{[...trajetoria].reverse().map(({ h, r }) => {
                const s = h.selos.find((x) => x.id === r?.s);
                return (
                  <tr key={h.id}>
                    <td>{h.ano}</td>
                    <td class="n num">{r ? pct(r.p) : <span class="faint">—</span>}</td>
                    <td>{r ? <SeloChip selo={s ? { id: s.id, certame_id: h.id, nome: s.nome, percentual_minimo: 0, ordem: s.ordem } : null} vazio="Sem selo" /> : <span class="faint small">sem resultado</span>}</td>
                    <td class="n num">{r?.c ? `${r.c}º de ${r.n}` : '—'}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          </div>
        ) : <Empty icone="predio">Escolha um tribunal.</Empty>}
      </div>
      <p class="small faint">A série usa o resultado oficial importado das fichas do CNJ; o porte é o da edição (a partir de 2024) ou, antes disso, o atual. O certame em andamento entra na série quando o resultado oficial dele for importado.</p>
    </>
  );
}
