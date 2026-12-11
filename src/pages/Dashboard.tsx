import { AjudaPagina, BotaoAjuda } from '../components/Ajuda';
import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { dataBR, mesLongo, num, pct } from '../lib/format';
import { percentual, rotuloPontuacao } from '../lib/score';
import { Btn, Empty, Erro, Loading, NomeCriterio, SeloChip, StatusSituacao, ProgressCell } from '../components/ui';
import { baixarRelatorio, getRelatorioPremio, type RelatorioPremio } from '../lib/data';
import { MedidorSelo, Trajetoria, EixosBullet, RadialCriterios, MapaCalor, BarraSituacao } from '../components/charts/charts';
import { corSerie } from '../components/charts/base';
import { AvisoMedicao } from '../components/AvisoMedicao';
import { Pendencias } from '../components/Pendencias';
import { ArteCabecalho } from '../components/ArteCabecalho';

export default function Dashboard() {
  const { tribunal, certame, perfil, isGestor, isAdmin, papelAtivo } = useApp();
  const { est, res, mesesCertame, carregando, erro } = usePainel();
  const { route } = useLocation();

  if (!certame) return <Empty icone="calendario">Nenhum certame cadastrado ainda. {isAdmin && <a href="/admin/certames">Cadastrar certame</a>}</Empty>;
  if (!tribunal) return <Empty icone="predio">Tribunal não encontrado para o seu perfil.</Empty>;
  if (erro) return <Erro msg={erro} />;
  if (carregando || !res || !est) return <Loading />;

  const { total } = res;
  const pA = percentual(total.atual, total.max), pE = percentual(total.expectativa, total.max);
  const comMedicao = res.criterios.filter((r) => r.ultima).length;
  const ultimaComp = res.criterios.reduce<string | null>((a, r) => (r.ultima && (!a || r.ultima > a) ? r.ultima : a), null);
  const abrir = (id: string) => route('/criterios/' + id);
  const atencao = res.final
    ? res.criterios.filter((r) => r.oficial && !r.oficial.conjunto && !r.foraDaBase && r.atual < r.max)
      .sort((a, b) => (b.max - b.atual) - (a.max - a.atual)).slice(0, 8)
    : res.criterios
      .filter((r) => r.situacao === 'em_risco' || (r.meta != null && r.expectativa < r.meta))
      .sort((a, b) => (b.max - b.expectativa) - (a.max - a.expectativa)).slice(0, 6);
  const itensOficiais = res.criterios.filter((r) => r.oficial && !r.oficial.conjunto).length;
  const conjuntos = new Set(res.criterios.filter((r) => r.oficial?.conjunto).map((r) => r.oficial!.linhaId)).size;
  const minhaUnidade = papelAtivo === 'usuario' ? perfil?.unidade_id ?? null : null;
  const meus = minhaUnidade ? res.criterios.filter((r) => r.unidadeCriterio === minhaUnidade) : [];
  const soUnidade = papelAtivo === 'usuario';

  if (!res.criterios.length) {
    return (
      <>
        <Cabecalho admin={isAdmin} tribunal={tribunal.sigla} unidade={soUnidade ? perfil?.unidade?.sigla : undefined} nome={tribunal.nome} certame={certame.nome} periodo={`${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}`} />
        <Empty icone="regua">{soUnidade ? 'Nenhum critério deste certame está sob responsabilidade da sua unidade.' : `Este certame ainda não tem critérios para a ${tribunal.ramo === 'estadual' ? 'Justiça Estadual' : 'justiça deste tribunal'}.`}</Empty>
      </>
    );
  }

  return (
    <>
      <Cabecalho admin={isAdmin} tribunal={tribunal.sigla} unidade={soUnidade ? perfil?.unidade?.sigla : undefined} nome={tribunal.nome} certame={certame.nome}
        periodo={`${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}`}
        extra={res.final ? 'Resultado final oficial (fichas avaliativas do CNJ)' : ultimaComp ? `Última competência registrada: ${mesLongo(ultimaComp)}` : 'Nenhuma medição registrada ainda'} />

      {!res.final && <AvisoMedicao />}
      {!res.final && <Pendencias res={res} />}

      {soUnidade && (
        <div class="alert info small">
          Visão da unidade {perfil?.unidade?.sigla}: somente os {res.criterios.length} critério(s) sob responsabilidade da sua unidade. Pontuação e máximos abaixo somam apenas esses itens.
        </div>
      )}

      {res.final && (
        <div class="alert info small">
          Resultado final oficial do CNJ: pontuação, máximo considerado e comentários de cada requisito conforme a ficha avaliativa (após recursos).
          Itens publicados apenas em conjunto aparecem com a nota do grupo. O selo concedido considera a colocação no ramo (e no porte, de 2024 em diante),
          o limiar e o piso do regulamento da edição, sobre a pontuação relativa com penalidades e pontos extras.
        </div>
      )}

      <div class="grid g4">
        <div class="card kpi">
          <span class="label">{res.final ? 'Pontuação final (oficial)' : 'Pontuação atual'}<BotaoAjuda id="painel.pontuacao" /></span>
          <span class="value">{num(total.atual)}</span>
          <span class="sub">{pct(pA)} de {num(total.max)} pontos {res.final ? 'considerados pelo CNJ' : 'possíveis'}</span>
          {res.ajustesOficiais.map((a) => (
            <span class="sub" title={a.comentario ?? undefined}>{a.tipo === 'penalidade' ? 'Penalidade' : 'Ponto extra'}: {a.pontuacao > 0 ? '+' : ''}{num(a.pontuacao)} pts</span>
          ))}
        </div>
        {res.final ? (
          <div class="card kpi">
            <span class="label">Pontos não obtidos</span>
            <span class="value">{num(total.max - total.atual)}</span>
            <span class="sub">{pct(100 - pA)} do máximo considerado</span>
          </div>
        ) : (
          <div class="card kpi">
            <span class="label">Expectativa de pontuação final<BotaoAjuda id="painel.expectativa" /></span>
            <span class="value">{num(total.expectativa)}</span>
            <span class="sub">{pct(pE)} · meta somada {num(total.meta)}</span>
          </div>
        )}
        {soUnidade ? (
          <div class="card kpi">
            <span class="label">Critérios da unidade<BotaoAjuda id="painel.criteriosUnidade" /></span>
            <span class="value">{res.criterios.length}</span>
            <span class="sub">{res.situacoes.concluido} concluído(s) · {res.situacoes.em_risco} em risco</span>
          </div>
        ) : <div class="card kpi">
          <span class="label">{res.final ? (res.concedido ? 'Selo concedido' : 'Selo pelo limiar (sem apuração)') : 'Selo hoje → projetado'}<BotaoAjuda id="painel.selo" /></span>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            <SeloChip selo={res.seloAtual} />
            {res.final && res.concedido ? (
              <span class="small faint">
                {res.concedido.colocacao}º de {res.concedido.concorrentes} · {res.concedido.categoria} · {pct(res.concedido.percentual)}
                {res.concedido.selo_id && res.concedido.selo_id === res.concedido.selo_apurado_id && res.concedido.regra ? ` · ${res.concedido.regra}` : ''}
                {res.concedido.observacao ? ` · ${res.concedido.observacao}` : ''}
                {res.concedido.origem === 'cnj' ? ' · conferido na lista oficial do CNJ' : ''}
              </span>
            ) : res.final
              ? <span class="small faint">Só o limiar da categoria: a colocação no ramo/porte ainda não foi apurada.</span>
              : <SeloChip selo={res.seloProjetado} vazio="Sem selo projetado" />}
          </span>
        </div>}
        {res.final ? (
          <div class="card kpi">
            <span class="label">Resultado por item</span>
            <span class="value">{itensOficiais}<span class="faint" style={{ fontSize: 18 }}> / {res.criterios.filter((r) => r.oficial).length}</span></span>
            <span class="sub">itens com nota própria · {conjuntos} nota(s) só em conjunto</span>
          </div>
        ) : (
          <div class="card kpi">
            <span class="label">Critérios com medição<BotaoAjuda id="painel.comMedicao" /></span>
            <span class="value">{comMedicao}<span class="faint" style={{ fontSize: 18 }}> / {res.criterios.length}</span></span>
            <span class="sub">{res.situacoes.em_risco} em risco · {res.situacoes.concluido} concluídos</span>
          </div>
        )}
      </div>

      <div class={soUnidade ? 'grid' : 'grid g3'}>
        {!soUnidade && <div class="card">
          <div class="card-head"><div><h3>Medidor de selo<BotaoAjuda id="painel.medidor" /></h3><p>Atual e projeção frente às faixas de selo do certame</p></div></div>
          <MedidorSelo atual={total.atual} expectativa={total.expectativa} max={total.max} selos={res.selos} />
        </div>}
        {res.final ? (
          <div class={soUnidade ? 'card flush' : 'card span2 flush'}>
            <div class="card-head"><div><h3>Resultado final por eixo</h3><p>Soma das linhas da ficha avaliativa oficial</p></div></div>
            <div class="table-wrap"><table class="t">
              <thead><tr><th>Eixo</th><th>Alcance</th><th class="n">Pontos</th><th class="n">%</th></tr></thead>
              <tbody>{res.eixos.map((e, i) => (
                <tr key={e.eixo?.id ?? i}>
                  <td><b>{e.eixo?.nome ?? 'Sem eixo'}</b></td>
                  <td><ProgressCell valor={e.atual} max={e.max} cor={corSerie(i)} /></td>
                  <td class="n num nowrap">{num(e.atual)} / {num(e.max)}</td>
                  <td class="n num">{pct(percentual(e.atual, e.max))}</td>
                </tr>))}</tbody>
            </table></div>
          </div>
        ) : (
          <div class={soUnidade ? 'card' : 'card span2'}>
            <div class="card-head"><div><h3>Trajetória mensal<BotaoAjuda id="painel.trajetoria" /></h3><p>Pontuação acumulada por competência e perspectiva até o fim do certame</p></div></div>
            <Trajetoria serie={res.serie} mesesCertame={mesesCertame} max={total.max} selos={soUnidade ? [] : res.selos} />
          </div>
        )}
      </div>

      <div class="grid g2 topo">
        <div class="stack" style={{ gap: 16 }}>
          <div class="card">
            <div class="card-head"><div><h3>Desempenho por eixo<BotaoAjuda id="painel.eixos" /></h3><p>Pontos obtidos, expectativa e meta sobre o máximo de cada eixo</p></div></div>
            <EixosBullet eixos={res.eixos} />
          </div>
          <div class="card">
            <div class="card-head"><div><h3>Situação dos planos de ação<BotaoAjuda id="painel.situacoes" /></h3><p>Distribuição dos critérios por situação</p></div></div>
            <BarraSituacao situacoes={res.situacoes} />
          </div>
          {!soUnidade && (isGestor || isAdmin) && <RelatorioCard certameId={certame.id} ano={certame.ano} tribunalId={tribunal.id} sigla={tribunal.sigla} />}
        </div>
        <div class="card" style={{ alignSelf: 'stretch', display: 'flex', flexDirection: 'column' }}>
          <div class="card-head"><div><h3>Mapa radial dos critérios<BotaoAjuda id="painel.radial" /></h3><p>Clique em uma fatia para abrir o critério</p></div></div>
          <RadialCriterios eixos={res.eixos} onSelect={abrir} tamanhoMax={460} />
        </div>
      </div>

      <div class="card flush">
        <div class="card-head"><div><h3>{res.final ? 'Maiores perdas de pontos' : 'Pontos de atenção'}<BotaoAjuda id="painel.atencao" /></h3><p>{res.final ? 'Itens com nota própria na ficha oficial e mais pontos não obtidos' : 'Em risco ou com expectativa abaixo da meta'}</p></div></div>
        {atencao.length ? (
          <div class="table-wrap"><table class="t">
            <tbody>
              {atencao.map((r) => (
                <tr class="click" onClick={() => abrir(r.criterio.id)}>
                  <td><NomeCriterio c={r.criterio} /><span class="sub">{r.criterio.titulo}</span></td>
                  <td>{res.final ? <span class="small muted">−{num(r.max - r.atual)} pts</span> : <StatusSituacao s={r.situacao} />}</td>
                  <td class="n num nowrap">{res.final ? `${num(r.atual)} / ${num(r.max)}` : `${num(r.expectativa)} / ${num(r.meta ?? r.max)}`}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty icone="checkc">{res.final ? 'Nenhuma perda de pontos em itens com nota própria.' : 'Nenhum critério em risco no momento.'}</Empty>}
      </div>

      {!res.final && (
        <div class="card">
          <div class="card-head"><div><h3>Evolução mensal por critério<BotaoAjuda id="painel.mapaCalor" /></h3><p>Percentual da pontuação máxima registrado em cada competência</p></div></div>
          <MapaCalor eixos={res.eixos} meses={mesesCertame} onSelect={abrir} />
        </div>
      )}

      {meus.length > 0 && (
        <div class="card flush">
          <div class="card-head"><div><h3>Critérios sob responsabilidade da sua unidade<BotaoAjuda id="painel.minhaUnidade" /></h3></div></div>
          <TabelaResumo itens={meus} abrir={abrir} />
        </div>
      )}

      {isGestor && res.subpremios.some((s) => s.criterios.length) && (
        <div class="card">
          <div class="card-head"><div><h3>Sub-prêmios<BotaoAjuda id="painel.subpremios" /></h3><p>Prêmios que compõem critérios do Prêmio CNJ de Qualidade</p></div></div>
          <div class="grid g3">
            {res.subpremios.filter((s) => s.criterios.length).map((s, i) => (
              <div key={s.id} class="stack" style={{ gap: 6 }}>
                <b>{s.nome}</b>
                <ProgressCell valor={s.total.atual} max={s.total.max} cor={corSerie(i)} />
                <span class="small muted">{num(s.total.atual)} de {num(s.total.max)} pts · {s.criterios.length} indicadores</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** Relatório analítico do Prêmio (gerado ao final do certame e publicado no storage privado). */
function RelatorioCard({ certameId, ano, tribunalId, sigla }: { certameId: string; ano: number; tribunalId: string; sigla: string }) {
  const [rel, setRel] = useState<RelatorioPremio | null | undefined>(undefined);
  const [baixando, setBaixando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    setRel(undefined); setMsg(null);
    getRelatorioPremio(certameId, tribunalId).then((r) => vivo && setRel(r)).catch(() => vivo && setRel(null));
    return () => { vivo = false; };
  }, [certameId, tribunalId]);

  const gerar = async () => {
    setMsg(null);
    if (!rel) { setMsg(`O relatório do ${sigla} para este certame ainda não foi gerado. Ele é produzido ao final do certame, depois da publicação das fichas avaliativas do CNJ.`); return; }
    setBaixando(true);
    try {
      const blob = await baixarRelatorio(rel.arquivo_pdf);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `relatorio-premio-${ano}-${sigla.toLowerCase()}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      setMsg('Não foi possível baixar o relatório agora. Tente de novo em instantes.');
    } finally {
      setBaixando(false);
    }
  };

  return (
    <div class="card">
      <div class="card-head"><div><h3>Relatório do Prêmio<BotaoAjuda id="painel.relatorio" /></h3><p>Resultado, comparação com o ano anterior e com os pares, análise por requisito e recomendações para os selos</p></div></div>
      <div class="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span class="small muted">
          {rel === undefined ? 'Verificando…' : rel
            ? `PDF${rel.paginas ? ` de ${rel.paginas} páginas` : ''} · gerado em ${dataBR(rel.gerado_em.slice(0, 10))}`
            : 'Disponível ao final do certame, após as fichas avaliativas do CNJ.'}
        </span>
        <Btn class="btn primary" type="button" carregando={baixando} disabled={rel === undefined} onClick={gerar}>Baixar relatório</Btn>
      </div>
      {msg && <div class="alert info small" style={{ marginTop: 10 }} role="status">{msg}</div>}
    </div>
  );
}

function Cabecalho({ tribunal, unidade, nome, certame, periodo, extra, admin }: { tribunal: string; unidade?: string; nome: string; certame: string; periodo: string; extra?: string; admin?: boolean }) {
  return (
    <div class="page-head com-arte">
      <ArteCabecalho nome="painel" />
      <div>
        {admin && <p class="small" style={{ marginTop: 0 }}><a href="/">Painel do Administrador</a> › Visão dos Tribunais</p>}
        <h1>{admin ? 'Visão dos Tribunais' : 'Painel'} · {tribunal}{unidade ? ` · ${unidade}` : ''}</h1>
        <p>{nome} — {certame} ({periodo}){extra ? ` · ${extra}` : ''}</p>
        <AjudaPagina id="pagina.painel" />
      </div>
      <div class="row no-print">
        <a class="btn" href="/criterios">Critérios</a>
        <a class="btn primary" href="/medicao">Medição do período</a>
      </div>
    </div>
  );
}

export function TabelaResumo({ itens, abrir }: { itens: import('../lib/score').ResultadoCriterio[]; abrir: (id: string) => void }) {
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>Critério</th><th>Situação</th><th>Alcance</th><th class="n">Atual</th><th class="n">Expectativa</th></tr></thead>
      <tbody>
        {itens.map((r) => {
          const rot = rotuloPontuacao(r, num);
          return (
            <tr class="click" onClick={() => abrir(r.criterio.id)}>
              <td><NomeCriterio c={r.criterio} /><span class="sub">{r.criterio.titulo}</span></td>
              <td><StatusSituacao s={r.situacao} /></td>
              <td><ProgressCell valor={r.oficial?.conjunto ? r.oficial.linhaPontuacao : r.atual} max={r.oficial?.conjunto ? r.oficial.linhaMaximo : r.max} /></td>
              <td class="n num">{rot.valor}{rot.sub && <span class="sub">{rot.sub}</span>}</td>
              <td class="n num">{r.oficial?.conjunto ? '—' : num(r.expectativa)}</td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}
