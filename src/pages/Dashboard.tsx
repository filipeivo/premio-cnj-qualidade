import { useLocation } from 'preact-iso';
import { useApp } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { dataBR, mesLongo, num, pct } from '../lib/format';
import { percentual } from '../lib/score';
import { Empty, Erro, Loading, NomeCriterio, SeloChip, StatusSituacao, ProgressCell } from '../components/ui';
import { MedidorSelo, Trajetoria, EixosBullet, RadialCriterios, MapaCalor, BarraSituacao } from '../components/charts/charts';
import { corSerie } from '../components/charts/base';

export default function Dashboard() {
  const { tribunal, certame, perfil, isGestor, isAdmin } = useApp();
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
  const atencao = res.criterios
    .filter((r) => r.situacao === 'em_risco' || (r.meta != null && r.expectativa < r.meta))
    .sort((a, b) => (b.max - b.expectativa) - (a.max - a.expectativa)).slice(0, 6);
  const minhaUnidade = perfil?.papel === 'usuario' ? perfil.unidade_id : null;
  const meus = minhaUnidade ? res.criterios.filter((r) => r.unidadeCriterio === minhaUnidade || r.unidadeInformacao === minhaUnidade) : [];

  if (!res.criterios.length) {
    return (
      <>
        <Cabecalho tribunal={tribunal.sigla} nome={tribunal.nome} certame={certame.nome} periodo={`${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}`} />
        <Empty icone="regua">Este certame ainda não tem critérios para a {tribunal.ramo === 'estadual' ? 'Justiça Estadual' : 'justiça deste tribunal'}.</Empty>
      </>
    );
  }

  return (
    <>
      <Cabecalho tribunal={tribunal.sigla} nome={tribunal.nome} certame={certame.nome}
        periodo={`${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}`}
        extra={ultimaComp ? `Última competência registrada: ${mesLongo(ultimaComp)}` : 'Nenhuma medição registrada ainda'} />

      <div class="grid g4">
        <div class="card kpi">
          <span class="label">Pontuação atual</span>
          <span class="value">{num(total.atual)}</span>
          <span class="sub">{pct(pA)} de {num(total.max)} pontos possíveis</span>
        </div>
        <div class="card kpi">
          <span class="label">Expectativa de pontuação final</span>
          <span class="value">{num(total.expectativa)}</span>
          <span class="sub">{pct(pE)} · meta somada {num(total.meta)}</span>
        </div>
        <div class="card kpi">
          <span class="label">Selo hoje → projetado</span>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
            <SeloChip selo={res.seloAtual} />
            <SeloChip selo={res.seloProjetado} vazio="Sem selo projetado" />
          </span>
        </div>
        <div class="card kpi">
          <span class="label">Critérios com medição</span>
          <span class="value">{comMedicao}<span class="faint" style={{ fontSize: 18 }}> / {res.criterios.length}</span></span>
          <span class="sub">{res.situacoes.em_risco} em risco · {res.situacoes.concluido} concluídos</span>
        </div>
      </div>

      <div class="grid g3">
        <div class="card">
          <div class="card-head"><div><h3>Medidor de selo</h3><p>Atual e projeção frente às faixas de selo do certame</p></div></div>
          <MedidorSelo atual={total.atual} expectativa={total.expectativa} max={total.max} selos={est.selos} />
        </div>
        <div class="card span2">
          <div class="card-head"><div><h3>Trajetória mensal</h3><p>Pontuação acumulada por competência e perspectiva até o fim do certame</p></div></div>
          <Trajetoria serie={res.serie} mesesCertame={mesesCertame} max={total.max} selos={est.selos} />
        </div>
      </div>

      <div class="grid g2 topo">
        <div class="stack" style={{ gap: 16 }}>
          <div class="card">
            <div class="card-head"><div><h3>Desempenho por eixo</h3><p>Pontos obtidos, expectativa e meta sobre o máximo de cada eixo</p></div></div>
            <EixosBullet eixos={res.eixos} />
          </div>
          <div class="card">
            <div class="card-head"><div><h3>Situação dos planos de ação</h3><p>Distribuição dos critérios por situação</p></div></div>
            <BarraSituacao situacoes={res.situacoes} />
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>Mapa radial dos critérios</h3><p>Clique em uma fatia para abrir o critério</p></div></div>
          <RadialCriterios eixos={res.eixos} onSelect={abrir} />
        </div>
      </div>

      <div class="card flush">
        <div class="card-head"><div><h3>Pontos de atenção</h3><p>Em risco ou com expectativa abaixo da meta</p></div></div>
        {atencao.length ? (
          <div class="table-wrap"><table class="t">
            <tbody>
              {atencao.map((r) => (
                <tr class="click" onClick={() => abrir(r.criterio.id)}>
                  <td><NomeCriterio c={r.criterio} /><span class="sub">{r.criterio.titulo}</span></td>
                  <td><StatusSituacao s={r.situacao} /></td>
                  <td class="n num nowrap">{num(r.expectativa)} / {num(r.meta ?? r.max)}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty icone="checkc">Nenhum critério em risco no momento.</Empty>}
      </div>

      <div class="card">
        <div class="card-head"><div><h3>Evolução mensal por critério</h3><p>Percentual da pontuação máxima registrado em cada competência</p></div></div>
        <MapaCalor eixos={res.eixos} meses={mesesCertame} onSelect={abrir} />
      </div>

      {meus.length > 0 && (
        <div class="card flush">
          <div class="card-head"><div><h3>Critérios sob responsabilidade da sua unidade</h3></div></div>
          <TabelaResumo itens={meus} abrir={abrir} />
        </div>
      )}

      {isGestor && res.subpremios.some((s) => s.criterios.length) && (
        <div class="card">
          <div class="card-head"><div><h3>Sub-prêmios</h3><p>Prêmios que compõem critérios do Prêmio CNJ de Qualidade</p></div></div>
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

function Cabecalho({ tribunal, nome, certame, periodo, extra }: { tribunal: string; nome: string; certame: string; periodo: string; extra?: string }) {
  return (
    <div class="page-head">
      <div>
        <h1>Painel · {tribunal}</h1>
        <p>{nome} — {certame} ({periodo}){extra ? ` · ${extra}` : ''}</p>
      </div>
      <div class="row no-print">
        <a class="btn" href="/importar">Importar resultados</a>
        <a class="btn primary" href="/criterios">Registrar medições</a>
      </div>
    </div>
  );
}

export function TabelaResumo({ itens, abrir }: { itens: import('../lib/score').ResultadoCriterio[]; abrir: (id: string) => void }) {
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>Critério</th><th>Situação</th><th>Alcance</th><th class="n">Atual</th><th class="n">Expectativa</th></tr></thead>
      <tbody>
        {itens.map((r) => (
          <tr class="click" onClick={() => abrir(r.criterio.id)}>
            <td><NomeCriterio c={r.criterio} /><span class="sub">{r.criterio.titulo}</span></td>
            <td><StatusSituacao s={r.situacao} /></td>
            <td><ProgressCell valor={r.atual} max={r.max} /></td>
            <td class="n num">{num(r.atual)} / {num(r.max)}</td>
            <td class="n num">{num(r.expectativa)}</td>
          </tr>
        ))}
      </tbody>
    </table></div>
  );
}
