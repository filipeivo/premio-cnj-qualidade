import { AjudaPagina, BotaoAjuda } from '../components/Ajuda';
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { useRoute } from 'preact-iso';
import { useApp, useAsync } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { sb, msgErro } from '../lib/supabase';
import { q, invalidar, getUnidadesTribunal } from '../lib/data';
import { competenciaAtual, dataBR, dataHoraBR, FONTE_CURTA, mesLongo, num, pct, SITUACAO, TEMPORALIDADE } from '../lib/format';
import { pendenciasValidacao } from '../lib/validacao';
import { normNumero } from '../lib/planilha';
import { enquadrar, faixasDoRamo, fmtValor, indicadorCalcula, pontosDaFaixa, rotuloFaixa, textoProxima, TIPO_INDICADOR } from '../lib/indicador';
import type { Acompanhamento, Criterio, CriterioIndicador, Historico, Medicao, MedicaoQuinzenal, Situacao } from '../lib/types';
import { Btn, CardRecolhivel, Empty, Erro, Field, Loading, Modal, NomeCriterio, ProgressCell, StatusSituacao, TagsUnidades, toast } from '../components/ui';
import { HistoricoIndicador, HistoricoPontuacao } from '../components/charts/charts';
import { corSerie } from '../components/charts/base';
import { Icon } from '../components/icons';
import { ArteCabecalho } from '../components/ArteCabecalho';
import { HistoricoSubpremio } from '../components/HistoricoSubpremio';
import { ReferenciasJN } from '../components/ReferenciasJN';
import { CardSubpremio } from '../components/CardSubpremio';

export default function CriterioDetalhe() {
  const { params } = useRoute();
  const id = params.id;
  const { tribunal, perfil, isGestor, certame, papelAtivo } = useApp();
  const { est, res, painel, mesesCertame, carregando, erro, recarregar } = usePainel();

  const det = useAsync(async () => {
    if (!tribunal) return null;
    const [acomp, meds, quinz] = await Promise.all([
      q<(Acompanhamento & { acompanhamento_stakeholders?: { unidade_id: string }[] }) | null>(sb.from('acompanhamentos')
        .select('*, acompanhamento_stakeholders(unidade_id)').eq('tribunal_id', tribunal.id).eq('criterio_id', id).maybeSingle())
        .then((a) => (a ? { ...a, stakeholders: (a.acompanhamento_stakeholders ?? []).map((s) => s.unidade_id) } : null)),
      q<Medicao[]>(sb.from('medicoes').select('*').eq('tribunal_id', tribunal.id).eq('criterio_id', id).order('competencia', { ascending: false })),
      q<MedicaoQuinzenal[]>(sb.from('medicoes_quinzenais').select('*').eq('tribunal_id', tribunal.id).eq('criterio_id', id).order('data', { ascending: false }))
        .catch(() => [] as MedicaoQuinzenal[]),
    ]);
    return { acomp, meds, quinz };
  }, [tribunal?.id, id]);

  // histórico: mesma série (ID do ano anterior encadeado) no item e no requisito
  const hist = useAsync(async () => {
    if (!tribunal) return null;
    return q<Historico>(sb.rpc('historico_criterio', { p_tribunal: tribunal.id, p_criterio: id }));
  }, [tribunal?.id, id]);

  // trilha de auditoria do critério (só gestor e admin)
  const alteracoes = useAsync(async () => {
    if (!tribunal || !isGestor) return null;
    return q<Alteracao[]>(sb.rpc('historico_alteracoes', { p_tribunal: tribunal.id, p_criterio: id, p_limite: 100 })).catch(() => null);
  }, [tribunal?.id, id, isGestor]);

  // todas as unidades do tribunal (sigla e nome): stakeholders podem ser de qualquer unidade
  // pontos focais ativos do tribunal (RLS: o gestor vê todos; o ponto focal, só o próprio perfil)
  const focais = useAsync(async () => {
    if (!tribunal) return [] as { nome: string; unidade_id: string | null }[];
    const { data } = await sb.from('perfis').select('nome, unidade_id').eq('tribunal_id', tribunal.id).eq('papel', 'usuario').eq('status', 'ativo');
    return (data ?? []) as { nome: string; unidade_id: string | null }[];
  }, [tribunal?.id]);
  const listaUni = useAsync(async () => (tribunal ? getUnidadesTribunal(tribunal.id).catch(() => []) : []), [tribunal?.id]);

  const [editAcomp, setEditAcomp] = useState(false);
  const [validando, setValidando] = useState(false);
  const [editMed, setEditMed] = useState<Partial<Medicao> | null>(null);
  const anosHist = (() => {
    const anos = (hist.data?.itens ?? []).map((h) => h.ano);
    return anos.length ? `histórico ${Math.min(...anos)}–${Math.max(...anos)}` : '';
  })();

  if (erro) return <Erro msg={erro} />;
  if (carregando || !res || !est || !painel) return <Loading />;
  const r = res.criterios.find((x) => x.criterio.id === id) ?? res.subpremios.flatMap((s) => s.criterios).find((x) => x.criterio.id === id);
  if (!r) return <Empty icone="regua">{papelAtivo === 'usuario' ? 'Este critério não está sob responsabilidade da sua unidade.' : 'Critério não encontrado ou não aplicável ao ramo deste tribunal.'} <a href="/criterios">Voltar</a></Empty>;

  const c = r.criterio;
  const eixoI = est.eixos.findIndex((e) => e.id === c.eixo_id);
  const eixo = est.eixos[eixoI];
  const sub = c.subpremio_id ? est.subpremios.find((s) => s.id === c.subpremio_id) : null;
  const subVinculado = est.subpremios.find((s) => s.criterio_id === c.id)
    ?? (c.requisito_id ? est.subpremios.find((s) => !s.criterio_id && s.requisito_id === c.requisito_id) : undefined);
  const indicadoresSub = subVinculado ? res.subpremios.find((s) => s.id === subVinculado.id) : null;
  const uni = new Map(painel.unidades.map((u) => [u.id, u]));
  const todasUnidades = listaUni.data?.length ? listaUni.data : painel.unidades;
  const uniTodas = new Map(todasUnidades.map((u) => [u.id, u]));
  const acomp = det.data?.acomp ?? null;
  const meds = det.data?.meds ?? [];
  // tabela: as medições quinzenais (report completo) e, nos meses sem quinzena, a medição mensal
  const quinz = det.data?.quinz ?? [];
  const mesesComQuinzena = new Set(quinz.map((z) => z.data.slice(0, 7)));
  const indic = (x: Medicao | MedicaoQuinzenal) => ({
    valor: x.valor_indicador == null ? null : Number(x.valor_indicador), esperado: x.valor_esperado == null ? null : Number(x.valor_esperado),
    ajuste: !!x.ajuste_manual, justificativa: x.justificativa_ajuste ?? null,
    calculada: x.pontuacao_calculada == null ? null : Number(x.pontuacao_calculada),
  });
  const linhasMed = [
    ...quinz.map((z) => ({ chave: 'q' + z.id, data: z.data, quinzenal: true, pontuacao: z.pontuacao, expectativa: z.expectativa_final, feedback: z.feedback, med: null as Medicao | null, ...indic(z) })),
    ...meds.filter((m) => !mesesComQuinzena.has(m.competencia.slice(0, 7)))
      .map((m) => ({ chave: m.id, data: m.competencia, quinzenal: false, pontuacao: m.pontuacao as number | null, expectativa: m.expectativa_final, feedback: m.feedback, med: m as Medicao | null, ...indic(m) })),
  ].sort((a, b) => b.data.localeCompare(a.data));
  const ind = c.criterio_indicadores ?? null;
  const ultimoValor = linhasMed.find((l) => l.valor != null) ?? null;
  const souResp = papelAtivo === 'usuario' && !!perfil?.unidade_id && r.unidadeCriterio === perfil.unidade_id;
  // validado pelo gestor: a unidade não altera mais nada (o banco também bloqueia)
  const validadoEm = acomp?.validado_em ?? r.validadoEm;
  const bloqueado = !!validadoEm && !isGestor;
  const podeEditar = (isGestor || souResp) && !bloqueado;
  // a unidade registra pela tela "Medição do período"; aqui, só o gestor lança ou corrige medições
  const podeManual = isGestor;
  const fonte = acomp?.fonte ?? c.fonte ?? 'manual';
  const aposSalvar = () => { invalidar('painel:'); det.recarregar(); recarregar(); alteracoes.recarregar(); };
  const pendencias = pendenciasValidacao({
    diagnostico: !!acomp?.diagnostico?.trim(), plano: !!acomp?.plano_acao?.trim(),
    pontuacao: meds.length > 0 || !!r.oficial || (painel.oficiais ?? []).some((o) => o.criterios.includes(c.id)),
    expectativa: meds.some((m) => m.expectativa_final != null),
  });
  const alterarValidacao = async (validar: boolean) => {
    if (!tribunal) return;
    if (!validar && !confirm('Desfazer a validação? A unidade responsável voltará a poder alterar o critério.')) return;
    setValidando(true);
    const { error } = await sb.rpc(validar ? 'validar_criterio' : 'desfazer_validacao', { p_tribunal: tribunal.id, p_criterio: c.id });
    setValidando(false);
    if (error) { toast(msgErro(error), 'error'); return; }
    toast(validar ? 'Critério validado. A unidade não pode mais alterá-lo.' : 'Validação desfeita.');
    aposSalvar();
  };

  // pontos em destaque: última medição (acompanhamento); sem medição, o valor do painel
  const ultMed = r.medicoes.length ? r.medicoes[r.medicoes.length - 1] : null;
  const ptsAtual = ultMed ? ultMed.pontuacao : r.atual;
  const ptsExpect = ultMed ? (ultMed.expectativa_final ?? ultMed.pontuacao) : r.expectativa;
  const quandoAtual = ultMed ? `última medição · ${mesLongo(ultMed.competencia)}` : r.oficial ? 'resultado oficial' : 'sem medição registrada';
  const btnEditar = podeEditar ? <button class="btn sm" onClick={() => setEditAcomp(true)}><Icon n="lapis" />Editar</button> : null;
  const restrito = !det.carregando && !acomp && !podeEditar;

  return (
    <>
      <div class="row" style={{ gap: 6 }}>
        <a href="/criterios" class="btn ghost sm"><Icon n="voltar" />Critérios</a>
      </div>

      <div class="page-head topo com-arte">
        <ArteCabecalho nome="criterios" />
        <div>
          <div class="row wrap" style={{ marginBottom: 6 }}>
            {eixo && <span class="badge"><span class="dot" style={{ background: corSerie(eixoI) }} />{eixo.nome}</span>}
            {sub && <span class="badge accent">Sub-prêmio: {sub.nome}</span>}
            {subVinculado && <span class="badge accent">Aferido via {subVinculado.nome}</span>}
            <span class="badge">{TEMPORALIDADE[c.temporalidade]}</span>
            <span class="badge" title="Fonte da pontuação na medição do período">Fonte: {FONTE_CURTA[fonte]}</span>
          </div>
          <h1>{c.apelido?.trim() || c.codigo}{c.apelido?.trim() && <span class="muted" style={{ fontWeight: 400 }}> ({c.codigo})</span>}</h1>
          <p>{c.titulo}</p>
          <AjudaPagina id="pagina.criterio" />
          {(c.referencia || r.requisito) && (
            <p class="muted">{c.referencia}{r.requisito && r.requisito.titulo !== c.titulo ? ` · ${r.requisito.titulo}` : ''}{r.requisito?.normas && r.requisito.normas !== '—' ? ` · ${r.requisito.normas}` : ''}</p>
          )}
        </div>
        <div class="validacao-box">
          {validadoEm ? (
            <>
              <span class="selo-validacao ok" role="status"><Icon n="check" />Validado</span>
              <span class="validacao-det">em {dataHoraBR(validadoEm)}{r.validadoPor ? ` por ${r.validadoPor}` : ''}</span>
              {isGestor
                ? <Btn class="btn ghost sm" carregando={validando} onClick={() => alterarValidacao(false)}>Desfazer validação</Btn>
                : <span class="validacao-det">Alterações bloqueadas pelo gestor</span>}
            </>
          ) : pendencias.length ? (
            <>
              <span class="selo-validacao incompleto" role="status"><Icon n="alerta" />Incompleto</span>
              <span class="validacao-det">Falta: {pendencias.join(', ')}</span>
            </>
          ) : isGestor ? (
            <Btn class="btn validar-grande" carregando={validando} onClick={() => alterarValidacao(true)}><Icon n="check" />Validar</Btn>
          ) : (
            <span class="selo-validacao aguardando" role="status"><Icon n="relogio" />Aguardando validação</span>
          )}
          <span class="row" style={{ gap: 0 }}><StatusSituacao s={r.situacao} /><BotaoAjuda id="criterio.validacao" /></span>
        </div>
      </div>

      <CardRecolhivel id="descricao" rotulo="descrição" ajuda="criterio.descricao" titulo={<h3>Descrição</h3>}>
        <p class="prose">{c.descricao || '—'}</p>
        <div class="card-head" style={{ marginTop: 16 }}><h3>Regras de medição</h3></div>
        <p class="prose">{c.regras || '—'}</p>
        {r.parametros && <><div class="card-head" style={{ marginTop: 16 }}><h3>Parâmetro do ramo</h3></div><p class="prose">{r.parametros}</p></>}
        {c.comprovacao && <><div class="card-head" style={{ marginTop: 16 }}><h3>Forma de comprovação</h3></div><p class="prose">{c.comprovacao}</p></>}
        {c.periodo_texto && <><div class="card-head" style={{ marginTop: 16 }}><h3>Período de referência</h3></div><p class="prose">{c.periodo_texto}</p></>}
        {r.requisito?.teto != null && <p class="small muted">Teto do requisito {r.requisito.referencia}: {num(r.requisito.teto)} pts (soma dos itens limitada).</p>}
        {r.foraDaBase && <div class="alert info small">Marcado como “não se aplica”: este item está fora da pontuação máxima do tribunal.</div>}
        {c.nota && <div class="alert info small" style={{ marginTop: 12 }}>{c.nota}</div>}
        {certame?.url_regulamento && <p style={{ marginTop: 12 }}><a href={certame.url_regulamento} target="_blank" rel="noopener">Regulamento oficial <Icon n="externo" style={{ width: 12, height: 12 }} /></a></p>}
      </CardRecolhivel>

      {ind && <CartaoIndicador c={c} ind={ind} ramo={tribunal?.ramo} max={r.max}
        ultimo={ultimoValor ? { valor: ultimoValor.valor!, data: ultimoValor.data, quinzenal: ultimoValor.quinzenal, esperado: ultimoValor.esperado } : null} />}

      {(sub ?? subVinculado) && <CardSubpremio s={(sub ?? subVinculado)!} vinculado={!sub} />}

      {tribunal && <ReferenciasJN c={c} tribunal={tribunal} max={r.max} />}

      {r.oficial && <CartaoOficial r={r} />}

      <div class="grid g2 topo">
        <CardRecolhivel id="diagnostico" rotulo="diagnóstico" ajuda="criterio.diagnostico" titulo={<h3>Diagnóstico</h3>} sub={`Situação atual: ${SITUACAO[r.situacao]}`} acoes={btnEditar}>
          <div class="destaque" style={{ '--cor': 'var(--s1)' }}>
            <span class="label">Pontuação atual</span>
            <div class="pontos"><b>{num(ptsAtual)}</b><span>/ {num(r.max)} pts</span></div>
            <ProgressCell valor={ptsAtual} max={r.max} />
            <span class="sub">{quandoAtual}</span>
          </div>
          {det.carregando ? <Loading /> : restrito
            ? <p class="muted">Detalhes visíveis apenas para o gestor e a unidade responsável.</p>
            : <>
              <div style={{ marginBottom: 16 }}>
                <span class="campo-rotulo">Stakeholders</span>
                <TagsUnidades ids={acomp?.stakeholders ?? []} unidades={uniTodas} vazio="Nenhum stakeholder marcado" />
              </div>
              <p class="prose">{acomp?.diagnostico || <span class="faint">Diagnóstico não registrado</span>}</p>
            </>}
        </CardRecolhivel>
        <CardRecolhivel id="plano" rotulo="plano de ação" ajuda="criterio.plano" titulo={<h3>Plano de ação</h3>} sub="Para atingimento da meta" acoes={btnEditar}>
          <div class="destaque" style={{ '--cor': 'var(--s7)' }}>
            <span class="label">Expectativa de pontuação</span>
            <div class="pontos"><b>{num(ptsExpect)}</b><span>/ {num(r.max)} pts</span></div>
            <ProgressCell valor={ptsExpect} max={r.max} cor="var(--s7)" />
            <span class="sub">{r.meta != null
              ? `Meta do tribunal: ${num(r.meta)} pts · ${ptsExpect >= r.meta ? 'expectativa atinge a meta' : `faltam ${num(r.meta - ptsExpect)} pts na expectativa`}`
              : 'Meta do tribunal não definida'}</span>
          </div>
          {det.carregando ? <Loading /> : restrito
            ? <p class="muted">Detalhes visíveis apenas para o gestor e a unidade responsável.</p>
            : <p class="prose">{acomp?.plano_acao || <span class="faint">Plano de ação não registrado</span>}</p>}
        </CardRecolhivel>
      </div>

      {ind && (
        <CardRecolhivel id="grafico-indicador" rotulo="histórico do indicador" ajuda="criterio.historicoIndicador" titulo={<h3>Histórico do indicador</h3>}
          sub={`${ind.nome} em cada medição${ind.sentido ? ` · ${ind.sentido === 'menor_melhor' ? 'quanto menor, melhor' : 'quanto maior, melhor'}` : ''}`}>
          {linhasMed.some((l) => l.valor != null || l.esperado != null)
            ? <HistoricoIndicador ind={ind} faixas={ind.tipo === 'manual' ? [] : faixasDoRamo(c, tribunal?.ramo)} max={r.max} meses={mesesCertame}
                pontos={linhasMed.map((l) => ({ data: l.data, quinzenal: l.quinzenal, valor: l.valor, esperado: l.esperado, pontuacao: l.pontuacao == null ? null : Number(l.pontuacao) }))} />
            : <p class="small faint">Nenhum valor do indicador registrado ainda. O valor é informado na Medição do período.</p>}
        </CardRecolhivel>
      )}

      <CardRecolhivel id="grafico" rotulo="histórico de pontuação" ajuda="criterio.historicoPontuacao" titulo={<h3>Histórico de pontuação</h3>}
        sub={quinz.length ? 'Pontuação de cada medição quinzenal, expectativa de pontuação final e meta' : 'Pontuação de cada medição, expectativa de pontuação final e meta'}>
        <HistoricoPontuacao r={r} meses={mesesCertame} pontos={quinz.length
          ? quinz.map((z) => ({ data: z.data, quinzenal: true, pontuacao: z.pontuacao == null ? null : Number(z.pontuacao), expectativa: z.expectativa_final == null ? null : Number(z.expectativa_final) }))
          : r.medicoes.map((md) => ({ data: md.competencia, quinzenal: false, pontuacao: md.pontuacao, expectativa: md.expectativa_final }))} />
      </CardRecolhivel>

      <CardRecolhivel id="medicoes" rotulo="histórico de medições" ajuda="criterio.historicoMedicoes" flush
        titulo={<h3>Histórico de medições</h3>}
        sub={quinz.length ? `${quinz.length} medição(ões) quinzenal(is)` : `${meds.length} registro(s)`}
        acoes={podeEditar && (podeManual
          ? <button class="btn primary sm" onClick={() => setEditMed({ competencia: proximaCompetencia(meds, mesesCertame) })}><Icon n="mais" />Registrar medição</button>
          : <a class="btn primary sm" href="/medicao"><Icon n="calendario" />Medição do período</a>)}>
        {souResp && !isGestor && <div style={{ padding: '0 16px 12px' }}><div class="alert info small">A unidade registra a pontuação, a expectativa e o feedback na <a href="/medicao">Medição do período</a>, quando o período estiver aberto (você recebe um e-mail).</div></div>}
        {fonte !== 'manual' && <div style={{ padding: '0 16px 12px' }}><div class="alert info small">Pontuação coletada automaticamente ({FONTE_CURTA[fonte]}){isGestor ? ' — o gestor pode corrigir manualmente.' : ': a unidade registra a expectativa e o feedback.'}</div></div>}
        {det.carregando ? <Loading /> : linhasMed.length ? (
          <div class="table-wrap"><table class="t medicoes">
            <thead><tr><th>Data</th>{ind && <th class="n">Indicador</th>}<th class="n">Pontuação</th><th class="n">Expectativa final</th><th>Feedback</th>{podeEditar && <th />}</tr></thead>
            <tbody>
              {linhasMed.map((l) => (
                <tr key={l.chave}>
                  <td class="nowrap"><b>{l.quinzenal ? dataBR(l.data) : mesLongo(l.data)}</b>{!l.quinzenal && <span class="sub faint">mensal</span>}</td>
                  {ind && <td class="n num nowrap">{fmtValor(l.valor, ind)}{l.esperado != null && <span class="sub faint">esperado: {fmtValor(l.esperado, ind)}</span>}</td>}
                  <td class="n num">{num(l.pontuacao)}{l.ajuste && <span class="sub" title={l.justificativa ?? ''}>ajuste manual{l.calculada != null ? ` · faixa: ${num(l.calculada)}` : ''}</span>}</td>
                  <td class="n num">{num(l.expectativa)}</td>
                  <td class="feedback">{l.feedback || <span class="faint">—</span>}</td>
                  {podeEditar && <td class="nowrap">
                    {l.med && podeManual && <button class="btn ghost sm icon" aria-label="Editar" onClick={() => setEditMed(l.med!)}><Icon n="lapis" /></button>}
                    {l.med && isGestor && <button class="btn ghost sm icon danger" aria-label="Excluir" onClick={async () => {
                      if (!confirm(`Excluir a medição de ${mesLongo(l.med!.competencia)}?`)) return;
                      const { error } = await sb.from('medicoes').delete().eq('id', l.med!.id);
                      if (error) toast(msgErro(error), 'error'); else { toast('Medição excluída.'); aposSalvar(); }
                    }}><Icon n="lixo" /></button>}
                  </td>}
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty icone="calendario">{podeEditar || acomp ? 'Nenhuma medição registrada.' : 'Os feedbacks deste critério são visíveis apenas para o gestor e a unidade responsável.'}</Empty>}
      </CardRecolhivel>

      {indicadoresSub && indicadoresSub.criterios.length > 0 && (
        <CardRecolhivel id="subpremio" rotulo={`indicadores do ${indicadoresSub.nome}`} ajuda="criterio.subpremio" flush titulo={<h3>Indicadores do {indicadoresSub.nome}</h3>} sub="Critérios próprios do sub-prêmio que compõem este item">
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Indicador</th><th>Alcance</th><th class="n">Atual</th><th class="n">Expectativa</th></tr></thead>
            <tbody>{indicadoresSub.criterios.map((s) => (
              <tr class="click" onClick={() => { location.href = '/criterios/' + s.criterio.id; }}>
                <td><NomeCriterio c={s.criterio} /><span class="sub">{s.criterio.titulo}</span></td>
                <td><ProgressCell valor={s.atual} max={s.max} /></td>
                <td class="n num">{num(s.atual)} / {num(s.max)}</td><td class="n num">{num(s.expectativa)}</td>
              </tr>))}</tbody>
          </table></div>
        </CardRecolhivel>
      )}

      {(() => {
        const sp = subVinculado ?? sub;
        return sp?.sigla && tribunal ? <HistoricoSubpremio sigla={sp.sigla} nome={sp.nome} tribunalId={tribunal.id} /> : null;
      })()}

      <CardRecolhivel id="historico" rotulo="responsáveis e histórico" ajuda="criterio.responsaveis" inicial={false} titulo={<h3>Responsáveis e histórico</h3>}
        sub={[r.unidadeCriterio ? `Unidade do critério: ${uni.get(r.unidadeCriterio)?.sigla}` : 'Unidade do critério não definida', anosHist].filter(Boolean).join(' · ')}>
        <div class="grid g2">
          <dl class="dl">
            <dt>Unidade do critério</dt><dd>{r.unidadeCriterio ? `${uni.get(r.unidadeCriterio)?.sigla} — ${uni.get(r.unidadeCriterio)?.nome}` : <span class="faint">não definida</span>}</dd>
            <dt>Ponto Focal</dt><dd>{(() => {
              const nomes = (focais.data ?? []).filter((f) => r.unidadeCriterio && f.unidade_id === r.unidadeCriterio).map((f) => f.nome).filter(Boolean);
              return nomes.length ? nomes.join(', ') : <span class="faint">{r.unidadeCriterio ? 'sem ponto focal ativo' : '—'}</span>;
            })()}</dd>
            <dt>Unidade da informação</dt><dd>{r.unidadeInformacao ? `${uni.get(r.unidadeInformacao)?.sigla} — ${uni.get(r.unidadeInformacao)?.nome}` : <span class="faint">não definida</span>}</dd>
            <dt>Unidade de medida</dt><dd>{c.unidade_medida}</dd>
            <dt>Ano anterior (informado)</dt><dd>{acomp?.pontuacao_ano_anterior != null ? num(acomp.pontuacao_ano_anterior) + ' pts' : <span class="faint">—</span>}</dd>
            {c.codigo_anterior && <><dt>ID no ano anterior</dt><dd class="num">{c.codigo_anterior}</dd></>}
            {acomp && <><dt>Atualizado em</dt><dd>{dataHoraBR(acomp.updated_at)}</dd></>}
          </dl>
          {hist.data?.itens?.length ? (
            <dl class="dl">
              {(hist.data?.itens ?? []).map((h) => <><dt>Item · {h.ano}{h.oficial && <span class="badge" style={{ marginLeft: 6 }}>final CNJ</span>}</dt><dd>{h.pontuacao != null ? `${num(h.pontuacao)} / ${num(h.maximo)} pts` : `— / ${num(h.maximo)} pts`}<span class="sub faint">{h.codigo}</span>{h.comentario && <details><summary class="small muted">comentário do CNJ</summary><p class="prose small" style={{ whiteSpace: 'pre-wrap' }}>{h.comentario}</p></details>}</dd></>)}
            </dl>
          ) : <p class="small faint">Sem histórico de edições anteriores.</p>}
        </div>
      </CardRecolhivel>

      {isGestor && alteracoes.data && (
        <CardRecolhivel id="alteracoes" rotulo="histórico de alterações" ajuda="criterio.alteracoes" flush inicial={false}
          titulo={<h3>Histórico de alterações</h3>} sub="Quem alterou o acompanhamento, os stakeholders e as medições deste critério (últimas 100)">
          {alteracoes.data.length ? <TabelaAlteracoes linhas={alteracoes.data} unidades={todasUnidades} /> : <Empty icone="calendario">Nenhuma alteração registrada desde a ativação da auditoria.</Empty>}
        </CardRecolhivel>
      )}

      {editAcomp && tribunal && (
        <FormAcompanhamento tribunalId={tribunal.id} criterioId={c.id} max={r.max} acomp={acomp} unidades={painel.unidades} todasUnidades={todasUnidades} gestor={isGestor}
          referencia={<ReferenciasJN c={c} tribunal={tribunal} max={r.max} compacto />}
          onClose={() => setEditAcomp(false)} onSaved={() => { setEditAcomp(false); aposSalvar(); }} />
      )}
      {editMed && tribunal && (
        <FormMedicao tribunalId={tribunal.id} criterio={c} ramo={tribunal.ramo} max={r.max} med={editMed} meses={mesesCertame} existentes={meds}
          onClose={() => setEditMed(null)} onSaved={() => { setEditMed(null); aposSalvar(); }} />
      )}
    </>
  );
}

/** Indicador do item: valor mais recente, faixa em que caiu, próxima faixa e a tabela de faixas do ramo. */
function CartaoIndicador({ c, ind, ramo, max, ultimo }: {
  c: Criterio; ind: CriterioIndicador; ramo: string | undefined; max: number;
  ultimo: { valor: number; data: string; quinzenal: boolean; esperado: number | null } | null;
}) {
  const faixas = faixasDoRamo(c, ramo);
  const e = ultimo ? enquadrar(c, ramo, max, ultimo.valor) : null;
  const prox = textoProxima(e, ind);
  return (
    <CardRecolhivel id="indicador" rotulo="indicador" ajuda="criterio.indicador" titulo={<h3>Indicador</h3>} sub={ind.nome}
      acoes={<span class="badge">{TIPO_INDICADOR[ind.tipo]}</span>}>
      <div class="grid g3">
        <div class="kpi"><span class="label">Último valor</span><span class="value">{ultimo ? fmtValor(ultimo.valor, ind) : '—'}</span>
          <span class="sub">{ultimo ? `medição de ${ultimo.quinzenal ? dataBR(ultimo.data) : mesLongo(ultimo.data)}` : 'nenhum valor registrado'}</span></div>
        <div class="kpi"><span class="label">Pontuação pela faixa</span><span class="value">{e ? `${num(e.pontos)} / ${num(max)}` : '—'}</span>
          <span class="sub">{e?.faixa ? (ind.tipo === 'sim_nao' ? 'requisito atendido' : `faixa ${rotuloFaixa(e.faixa, ind)}`) : e ? 'fora das faixas que pontuam' : ind.tipo === 'manual' ? 'regra composta: pontuação informada' : '—'}</span></div>
        <div class="kpi"><span class="label">Próxima faixa</span><span class="value" style={{ fontSize: 15 }}>{prox ?? (e && e.pontos >= max ? 'Pontuação máxima' : '—')}</span>
          <span class="sub">{ultimo?.esperado != null ? `valor esperado ao final: ${fmtValor(ultimo.esperado, ind)}` : ''}</span></div>
      </div>
      {ind.tipo !== 'manual' && faixas.length > 0 && (
        <div class="table-wrap" style={{ marginTop: 12 }}><table class="t">
          <thead><tr><th>Faixa {ind.unidade && ind.tipo !== 'sim_nao' ? `(${ind.unidade})` : ''}</th><th class="n">Pontos</th></tr></thead>
          <tbody>{[...faixas].sort((a, b) => pontosDaFaixa(b, max) - pontosDaFaixa(a, max)).map((f) => {
            const atual = e?.faixa?.id === f.id;
            return (
              <tr key={f.id} style={atual ? { background: 'var(--surface-2)', fontWeight: 600 } : undefined}>
                <td>{rotuloFaixa(f, ind)}{atual && <span class="badge accent" style={{ marginLeft: 8 }}>valor atual</span>}</td>
                <td class="n num">{num(pontosDaFaixa(f, max))}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
      <dl class="dl" style={{ marginTop: 12 }}>
        <dt>Unidade</dt><dd>{ind.unidade}{ind.tipo === 'faixas' ? ` · ${ind.casas_decimais} casa(s) decimal(is)${ind.sentido ? ` · ${ind.sentido === 'menor_melhor' ? 'quanto menor, melhor' : 'quanto maior, melhor'}` : ''}` : ''}</dd>
        {ind.formula && <><dt>Cálculo</dt><dd>{ind.formula}</dd></>}
        {ind.fonte && <><dt>Onde obter o valor</dt><dd>{ind.fonte}</dd></>}
      </dl>
      {ind.observacao && <div class="alert info small" style={{ marginTop: 8 }}>{ind.observacao}</div>}
      {!ind.revisado_em && <p class="small faint" style={{ marginTop: 8 }}>Faixas extraídas do texto do regulamento; ainda não conferidas pelo administrador.</p>}
    </CardRecolhivel>
  );
}

const ORIGEM: Record<string, string> = {
  ficha: 'nota própria do item na ficha',
  comentario: 'nota do item extraída do comentário da ficha (soma conferida)',
  inferencia: 'deduzida: o requisito obteve nota zero ou máxima',
};

/** Resultado final oficial do CNJ para o item (ficha avaliativa), com o comentário publicado. */
function CartaoOficial({ r }: { r: import('../lib/score').ResultadoCriterio }) {
  const o = r.oficial!;
  const grupo = o.alinea !== '-' ? `${o.inciso}, ${o.alinea}` : o.inciso;
  return (
    <CardRecolhivel id="oficial" rotulo="resultado final oficial" ajuda="criterio.oficial" titulo={<h3>Resultado final oficial (CNJ)</h3>}
      sub={`Ficha avaliativa · ${grupo}${o.descricao ? ` · ${o.descricao}` : ''}`} acoes={<span class="badge accent">final</span>}>
      <div class="grid g3">
        {o.conjunto ? (
          <div class="kpi"><span class="label">Nota publicada para o conjunto</span><span class="value">{num(o.linhaPontuacao)} / {num(o.linhaMaximo)}</span>
            <span class="sub">a ficha não separa a nota deste item ({o.itensNaLinha} itens no conjunto)</span></div>
        ) : (
          <div class="kpi"><span class="label">Pontuação final do item</span><span class="value">{num(o.pontuacao)} / {num(o.maximo)}</span>
            <span class="sub">{o.origem ? ORIGEM[o.origem] : ''}{o.maximo === 0 ? ' · fora da base (máximo 0)' : ''}</span></div>
        )}
        {!o.conjunto && o.itensNaLinha > 1 && (
          <div class="kpi"><span class="label">Linha da ficha</span><span class="value">{num(o.linhaPontuacao)} / {num(o.linhaMaximo)}</span><span class="sub">{o.itensNaLinha} itens</span></div>
        )}
        <div class="kpi"><span class="label">Alcance</span><span class="value">{pct(o.conjunto ? (o.linhaMaximo ? (o.linhaPontuacao / o.linhaMaximo) * 100 : 0) : (o.maximo ? (o.pontuacao / o.maximo) * 100 : 0))}</span>
          <span class="sub"><ProgressCell valor={o.conjunto ? o.linhaPontuacao : o.pontuacao} max={o.conjunto ? o.linhaMaximo : o.maximo} /></span></div>
      </div>
      <h4 class="muted" style={{ margin: '12px 0 4px' }}>Comentário do CNJ</h4>
      <p class="prose" style={{ whiteSpace: 'pre-wrap' }}>{o.comentario || <span class="faint">Sem comentário.</span>}</p>
    </CardRecolhivel>
  );
}

function proximaCompetencia(meds: Medicao[], meses: string[]): string {
  const atual = competenciaAtual();
  const usados = new Set(meds.map((m) => m.competencia));
  const ate = meses.filter((m) => m <= atual);
  return [...ate].reverse().find((m) => !usados.has(m)) ?? ate[ate.length - 1] ?? meses[0];
}

type UnidadeResumo = { id: string; sigla: string; nome: string };

function FormAcompanhamento({ tribunalId, criterioId, max, acomp, unidades, todasUnidades, gestor, referencia, onClose, onSaved }: {
  tribunalId: string; criterioId: string; max: number; acomp: Acompanhamento | null; referencia?: ComponentChildren;
  unidades: UnidadeResumo[]; todasUnidades: UnidadeResumo[]; gestor: boolean; onClose: () => void; onSaved: () => void;
}) {
  const inicialStake = acomp?.stakeholders ?? [];
  const [stake, setStake] = useState<string[]>(inicialStake);
  const [escolhendo, setEscolhendo] = useState(false);
  const mapaUni = new Map(todasUnidades.map((u) => [u.id, u]));
  const inicial = {
    unidade_criterio_id: acomp?.unidade_criterio_id ?? '', unidade_informacao_id: acomp?.unidade_informacao_id ?? '',
    meta_pontuacao: acomp?.meta_pontuacao?.toString() ?? '', situacao: acomp?.situacao ?? 'nao_iniciado' as Situacao,
    diagnostico: acomp?.diagnostico ?? '', plano_acao: acomp?.plano_acao ?? '',
    pontuacao_ano_anterior: acomp?.pontuacao_ano_anterior?.toString() ?? '',
  };
  const [f, setF] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [conflito, setConflito] = useState(false);
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  // rascunho no navegador: o texto digitado sobrevive a uma janela fechada sem querer, a uma queda ou a um conflito
  const chaveRascunho = `rascunho:acomp:${tribunalId}:${criterioId}`;
  const estado = JSON.stringify({ f, stake: [...stake].sort() });
  const sujo = estado !== JSON.stringify({ f: inicial, stake: [...inicialStake].sort() });
  const [rascunho, setRascunho] = useState<{ em: string; f: typeof f; stake: string[] } | null>(() => {
    try {
      const r = JSON.parse(localStorage.getItem(chaveRascunho) ?? 'null');
      return r && JSON.stringify({ f: r.f, stake: [...r.stake].sort() }) !== estado ? r : null;
    } catch { return null; }
  });
  useEffect(() => {
    if (rascunho) return;   // não sobrescreve o rascunho antigo antes de a pessoa decidir
    try { if (sujo) localStorage.setItem(chaveRascunho, JSON.stringify({ em: new Date().toISOString(), f, stake })); } catch { /* */ }
  }, [estado]);
  const descartarRascunho = () => { try { localStorage.removeItem(chaveRascunho); } catch { /* */ } setRascunho(null); };
  const fechar = () => { if (!conflito) descartarRascunho(); onClose(); };

  const salvar = async (e: Event) => {
    e.preventDefault(); setErro(''); setConflito(false);
    const meta = f.meta_pontuacao === '' ? null : Number(f.meta_pontuacao.replace(',', '.'));
    if (meta != null && (Number.isNaN(meta) || meta < 0 || meta > max)) { setErro(`A meta deve estar entre 0 e ${num(max)}.`); return; }
    const ant = f.pontuacao_ano_anterior === '' ? null : Number(f.pontuacao_ano_anterior.replace(',', '.'));
    const dados: Record<string, unknown> = {
      meta_pontuacao: meta, situacao: f.situacao, diagnostico: f.diagnostico || null, plano_acao: f.plano_acao || null, pontuacao_ano_anterior: ant,
    };
    if (gestor) { dados.unidade_criterio_id = f.unidade_criterio_id || null; dados.unidade_informacao_id = f.unidade_informacao_id || null; }
    setSalvando(true);
    // uma transação: acompanhamento + stakeholders; recusa se outra pessoa salvou depois que a tela abriu (030)
    const { error } = await sb.rpc('salvar_acompanhamento', {
      p_tribunal: tribunalId, p_criterio: criterioId, p_dados: dados, p_stakeholders: stake, p_versao: acomp?.updated_at ?? null,
    });
    setSalvando(false);
    if (error) {
      const emConflito = (error as { hint?: string }).hint === 'conflito_versao';
      setConflito(emConflito);
      if (emConflito) try { localStorage.setItem(chaveRascunho, JSON.stringify({ em: new Date().toISOString(), f, stake })); } catch { /* */ }
      setErro(msgErro(error));
      return;
    }
    descartarRascunho();
    toast('Acompanhamento salvo.');
    onSaved();
  };

  return (
    <Modal titulo="Diagnóstico, meta e plano de ação" onClose={fechar} largo sujo={sujo && !conflito}
      rodape={<><button class="btn" onClick={fechar}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {rascunho && (
          <div class="alert info small rascunho" role="status">
            <span>Há um rascunho não salvo deste critério, de {dataHoraBR(rascunho.em)}.</span>
            <button type="button" class="btn sm" onClick={() => { setF(rascunho.f); setStake(rascunho.stake); setRascunho(null); }}>Recuperar</button>
            <button type="button" class="btn sm ghost" onClick={descartarRascunho}>Descartar</button>
          </div>
        )}
        {erro && <div class="alert error">{erro}{conflito && <>
          <br />Seu texto ficou guardado como rascunho neste navegador: feche, recarregue a página e use <b>Recuperar</b> para reaproveitá-lo.
          <div style={{ marginTop: 8 }}><button type="button" class="btn sm" onClick={() => location.reload()}>Recarregar a página</button></div></>}</div>}
        <div class="grid g2">
          <Field label="Unidade responsável pelo critério" ajuda="acomp.unidadeCriterio" dica={gestor ? undefined : 'Definida pelo gestor do Prêmio'}>
            <select class="select" value={f.unidade_criterio_id} onChange={set('unidade_criterio_id')} disabled={!gestor}>
              <option value="">— selecione —</option>
              {unidades.map((u) => <option value={u.id}>{u.sigla} — {u.nome}</option>)}
            </select>
          </Field>
          <Field label="Unidade responsável pela informação" ajuda="acomp.unidadeInformacao">
            <select class="select" value={f.unidade_informacao_id} onChange={set('unidade_informacao_id')} disabled={!gestor}>
              <option value="">— selecione —</option>
              {unidades.map((u) => <option value={u.id}>{u.sigla} — {u.nome}</option>)}
            </select>
          </Field>
          <Field label={`Meta de pontuação (máx. ${num(max)})`} ajuda="acomp.meta">
            <input class="input" inputMode="decimal" value={f.meta_pontuacao} onInput={set('meta_pontuacao')} />
          </Field>
          <Field label="Situação atual" ajuda="acomp.situacao">
            <select class="select" value={f.situacao} onChange={set('situacao')}>
              {Object.entries(SITUACAO).map(([k, v]) => <option value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Pontuação no certame anterior (opcional)" ajuda="acomp.anterior">
            <input class="input" inputMode="decimal" value={f.pontuacao_ano_anterior} onInput={set('pontuacao_ano_anterior')} />
          </Field>
        </div>
        {!unidades.length && gestor && <div class="alert info small">Cadastre as unidades do tribunal em <a href="/unidades">Unidades</a> para atribuir responsáveis.</div>}
        <div>
          <span class="campo-rotulo" id="stake-rotulo">Stakeholders<BotaoAjuda id="acomp.stakeholders" /></span>
          <div class="campo-tags">
            <TagsUnidades ids={stake} unidades={mapaUni} vazio="Nenhuma unidade marcada como stakeholder" />
            <button type="button" class="btn sm" aria-describedby="stake-rotulo" onClick={() => setEscolhendo(true)}>
              <Icon n="usuarios" />Stakeholders{stake.length ? ` (${stake.length})` : ''}
            </button>
          </div>
        </div>
        {referencia /* série do JN como referência ao escrever o diagnóstico e o plano */}
        <Field label="Diagnóstico inicial" ajuda="acomp.diagnostico"><textarea class="textarea" rows={4} value={f.diagnostico} onInput={set('diagnostico')} /></Field>
        <Field label="Plano de ação para atingimento da meta" ajuda="acomp.plano"><textarea class="textarea" rows={5} value={f.plano_acao} onInput={set('plano_acao')} /></Field>
      </form>
      {escolhendo && <EscolherStakeholders unidades={todasUnidades} marcadas={stake}
        onClose={() => setEscolhendo(false)} onOk={(ids) => { setStake(ids); setEscolhendo(false); }} />}
    </Modal>
  );
}

/** Popup com todas as unidades do tribunal: clicar marca ou desmarca; OK aplica a seleção. */
function EscolherStakeholders({ unidades, marcadas, onClose, onOk }: {
  unidades: UnidadeResumo[]; marcadas: string[]; onClose: () => void; onOk: (ids: string[]) => void;
}) {
  const [sel, setSel] = useState<Set<string>>(() => new Set(marcadas));
  const [filtro, setFiltro] = useState('');
  const alternar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const f = filtro.trim().toLowerCase();
  const visiveis = [...unidades].sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt-BR'))
    .filter((u) => !f || `${u.sigla} ${u.nome}`.toLowerCase().includes(f));
  return (
    <Modal titulo="Stakeholders do critério" onClose={onClose} largo
      rodape={<>
        <span class="small muted" style={{ marginRight: 'auto' }}>{sel.size} unidade(s) marcada(s)</span>
        {sel.size > 0 && <button type="button" class="btn ghost" onClick={() => setSel(new Set())}>Limpar</button>}
        <button type="button" class="btn" onClick={onClose}>Cancelar</button>
        <button type="button" class="btn primary" onClick={() => onOk(unidades.filter((u) => sel.has(u.id)).map((u) => u.id))}>OK</button>
      </>}>
      <p class="small muted">Marque as unidades que participam do fomento deste critério. Clique de novo para desmarcar.</p>
      <input class="input" placeholder="Filtrar por sigla ou nome" aria-label="Filtrar unidades" value={filtro}
        onInput={(e) => setFiltro((e.target as HTMLInputElement).value)} />
      {visiveis.length ? (
        <div class="lista-check" role="group" aria-label="Unidades do tribunal">
          {visiveis.map((u) => (
            <label key={u.id} class={sel.has(u.id) ? 'marcada' : ''}>
              <input type="checkbox" checked={sel.has(u.id)} onChange={() => alternar(u.id)} />
              <span><b>{u.sigla}</b><small>{u.nome}</small></span>
            </label>
          ))}
        </div>
      ) : <p class="small faint">Nenhuma unidade encontrada.</p>}
    </Modal>
  );
}

const numero = (v: string) => normNumero(v);
const txt = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));

function FormMedicao({ tribunalId, criterio, ramo, max, med, meses, existentes, onClose, onSaved }: {
  tribunalId: string; criterio: Criterio; ramo: string; max: number; med: Partial<Medicao>; meses: string[]; existentes: Medicao[];
  onClose: () => void; onSaved: () => void;
}) {
  const ind = criterio.criterio_indicadores ?? null;
  const calcula = indicadorCalcula(criterio);
  const simNao = ind?.tipo === 'sim_nao';
  const [comp, setComp] = useState(med.competencia ?? meses[0]);
  const [pont, setPont] = useState(med.pontuacao?.toString() ?? '');
  const [exp, setExp] = useState(med.expectativa_final?.toString() ?? '');
  const [valor, setValor] = useState(txt(med.valor_indicador));
  const [esperado, setEsperado] = useState(txt(med.valor_esperado));
  const [ajuste, setAjuste] = useState(!!med.ajuste_manual);
  const [just, setJust] = useState(med.justificativa_ajuste ?? '');
  const [fb, setFb] = useState(med.feedback ?? '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const atual = competenciaAtual();
  const disponiveis = useMemo(() => meses.filter((m) => m <= atual || m === med.competencia), [meses]);
  const jaExiste = !med.id && existentes.some((m) => m.competencia === comp);
  useEffect(() => {
    if (!med.id) {
      const e = existentes.find((m) => m.competencia === comp);
      if (e) {
        setPont(String(e.pontuacao)); setExp(e.expectativa_final?.toString() ?? ''); setFb(e.feedback ?? '');
        setValor(txt(e.valor_indicador)); setEsperado(txt(e.valor_esperado)); setAjuste(!!e.ajuste_manual); setJust(e.justificativa_ajuste ?? '');
      }
    }
  }, [comp]);
  const nValor = numero(valor), nEsperado = numero(esperado);
  const eValor = calcula ? enquadrar(criterio, ramo, max, nValor) : null;
  const eEsperado = calcula ? enquadrar(criterio, ramo, max, nEsperado) : null;
  const manual = !calcula || ajuste;   // pontuação digitada (sem faixas, regra composta ou ajuste)
  const sujo = pont !== (med.pontuacao?.toString() ?? '') || exp !== (med.expectativa_final?.toString() ?? '') || fb !== (med.feedback ?? '')
    || valor !== txt(med.valor_indicador) || esperado !== txt(med.valor_esperado) || ajuste !== !!med.ajuste_manual
    || just !== (med.justificativa_ajuste ?? '');

  const salvar = async (e: Event) => {
    e.preventDefault(); setErro('');
    if (ind && ((valor !== '' && (nValor == null || Number.isNaN(nValor))) || (esperado !== '' && (nEsperado == null || Number.isNaN(nEsperado))))) {
      setErro('Valor do indicador inválido.'); return;
    }
    let p: number, x: number | null;
    if (manual) {
      p = Number(pont.replace(',', '.'));
      x = exp === '' ? null : Number(exp.replace(',', '.'));
      if (pont === '' || Number.isNaN(p) || p < 0 || p > max) { setErro(`Informe a pontuação entre 0 e ${num(max)}.`); return; }
      if (x != null && (Number.isNaN(x) || x < 0 || x > max)) { setErro(`A expectativa deve estar entre 0 e ${num(max)}.`); return; }
      if (calcula && ajuste && !just.trim()) { setErro('Explique o motivo do ajuste manual da pontuação.'); return; }
    } else {
      if (!eValor) { setErro(simNao ? 'Informe se o requisito foi atendido.' : 'Informe o valor do indicador no mês.'); return; }
      p = eValor.pontos;
      x = eEsperado ? eEsperado.pontos : null;
    }
    setSalvando(true);
    const { error } = await sb.from('medicoes').upsert(
      { tribunal_id: tribunalId, criterio_id: criterio.id, competencia: comp, pontuacao: p, expectativa_final: x, feedback: fb.trim() || null, origem: 'manual',
        ...(ind ? { valor_indicador: nValor, valor_esperado: nEsperado, ajuste_manual: calcula && ajuste, justificativa_ajuste: calcula && ajuste ? just.trim() : null } : {}) },
      { onConflict: 'tribunal_id,criterio_id,competencia' });
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Medição registrada.'); onSaved(); }
  };
  const campoValor = (rotulo: string, v: string, set: (s: string) => void) => simNao ? (
    <Field label={rotulo}>
      <select class="select" value={v} onChange={(e) => set((e.target as HTMLSelectElement).value)}>
        <option value="">— selecione —</option><option value="1">Atendido</option><option value="0">Não atendido</option>
      </select>
    </Field>
  ) : (
    <Field label={`${rotulo}${ind?.unidade && ind.unidade !== 'quantidade' ? ` (${ind.unidade})` : ''}`}>
      <input class="input" inputMode="decimal" value={v} onInput={(e) => set((e.target as HTMLInputElement).value)} />
    </Field>
  );

  return (
    <Modal titulo={med.id ? 'Editar medição' : 'Registrar medição mensal'} onClose={onClose} sujo={sujo}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <Field label="Competência (mês de referência)" ajuda="medicao.mensal">
          <select class="select" value={comp} onChange={(e) => setComp((e.target as HTMLSelectElement).value)} disabled={!!med.id}>
            {disponiveis.map((m) => <option value={m}>{mesLongo(m)}</option>)}
          </select>
        </Field>
        {jaExiste && <div class="alert info small">Já existe medição nesta competência — ela será atualizada.</div>}
        {ind && (
          <div class="stack" style={{ gap: 8 }}>
            <span class="campo-rotulo">Indicador: {ind.nome}</span>
            <div class="grid g2">
              {campoValor(simNao ? 'Situação no mês' : 'Valor do indicador no mês', valor, setValor)}
              {campoValor(simNao ? 'Situação esperada ao final' : 'Valor esperado ao final do período', esperado, setEsperado)}
            </div>
            {calcula && (
              <div class="alert info small">
                Pontuação pela faixa: <b>{eValor ? `${num(eValor.pontos)} / ${num(max)} pts` : '—'}</b>
                {eValor?.faixa && !simNao && <> (faixa {rotuloFaixa(eValor.faixa, ind)})</>}
                {' · '}Expectativa: <b>{eEsperado ? `${num(eEsperado.pontos)} pts` : '—'}</b>
                {textoProxima(eValor, ind) && <div>{textoProxima(eValor, ind)}</div>}
              </div>
            )}
            {!calcula && <p class="small muted">{ind.tipo === 'manual' ? 'Regra composta: informe a pontuação; o valor do indicador fica registrado.' : 'Sem faixas cadastradas: informe a pontuação.'}</p>}
            {calcula && (
              <label class="check small"><input type="checkbox" checked={ajuste} onChange={(e) => setAjuste((e.target as HTMLInputElement).checked)} />
                Ajustar a pontuação manualmente (ex.: dado inconsistente, decisão da Comissão)</label>
            )}
          </div>
        )}
        {manual && (
          <div class="grid g2">
            <Field label={`Pontuação no mês (máx. ${num(max)})`}><input class="input" inputMode="decimal" required value={pont} onInput={(e) => setPont((e.target as HTMLInputElement).value)} /></Field>
            <Field label="Expectativa de pontuação final"><input class="input" inputMode="decimal" value={exp} onInput={(e) => setExp((e.target as HTMLInputElement).value)} /></Field>
          </div>
        )}
        {calcula && ajuste && (
          <Field label="Justificativa do ajuste (obrigatória)">
            <textarea class="textarea" rows={2} value={just} onInput={(e) => setJust((e.target as HTMLTextAreaElement).value)} />
          </Field>
        )}
        <Field label={`Feedback (${fb.length}/1000)`}>
          <textarea class="textarea" maxLength={1000} rows={3} value={fb} onInput={(e) => setFb((e.target as HTMLTextAreaElement).value)} placeholder="Ex.: dados extraídos do DataJud; aguardando validação da unidade." />
        </Field>
      </form>
    </Modal>
  );
}

interface Alteracao { em: string; quem: string; tabela: string; operacao: 'INSERT' | 'UPDATE' | 'DELETE'; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null }

const NOME_TABELA: Record<string, string> = {
  acompanhamentos: 'Acompanhamento', acompanhamento_stakeholders: 'Stakeholder', medicoes: 'Medição mensal', medicoes_quinzenais: 'Medição do período',
};
const NOME_CAMPO: Record<string, string> = {
  diagnostico: 'diagnóstico', plano_acao: 'plano de ação', meta_pontuacao: 'meta', situacao: 'situação', pontuacao: 'pontuação',
  expectativa_final: 'expectativa', feedback: 'feedback', valor_indicador: 'valor do indicador', valor_esperado: 'valor esperado',
  unidade_criterio_id: 'unidade responsável', unidade_informacao_id: 'unidade da informação', validado_em: 'validação',
  pontuacao_ano_anterior: 'pontuação anterior', fonte: 'fonte', ajuste_manual: 'ajuste manual', justificativa_ajuste: 'justificativa',
};
const OCULTOS = new Set(['id', 'tribunal_id', 'criterio_id', 'registrado_por', 'validado_por', 'ciclo_id', 'origem', 'pontuacao_calculada']);

/** Tabela da trilha de auditoria: data, quem, o quê e os campos alterados (valor novo; o anterior no título). */
function TabelaAlteracoes({ linhas, unidades }: { linhas: Alteracao[]; unidades: { id: string; sigla: string }[] }) {
  const sigla = (v: unknown) => unidades.find((u) => u.id === v)?.sigla ?? null;
  const valor = (k: string, v: unknown) => {
    if (v == null || v === '') return '—';
    if (k.endsWith('unidade_id') || k.startsWith('unidade_')) return sigla(v) ?? String(v).slice(0, 8);
    if (k === 'situacao') return SITUACAO[v as Situacao] ?? String(v);
    const t = typeof v === 'string' ? v : JSON.stringify(v);
    return t.length > 140 ? t.slice(0, 140) + '…' : t;
  };
  const resumo = (l: Alteracao) => {
    const base = l.operacao === 'DELETE' ? l.antes : l.depois;
    if (!base) return '';
    if (l.tabela === 'acompanhamento_stakeholders') return `${l.operacao === 'DELETE' ? 'removido' : 'incluído'}: ${valor('unidade_id', base.unidade_id)}`;
    return Object.entries(base).filter(([k]) => !OCULTOS.has(k))
      .map(([k, v]) => `${NOME_CAMPO[k] ?? k}: ${valor(k, v)}`).join(' · ');
  };
  const titulo = (l: Alteracao) => (l.operacao === 'UPDATE' && l.antes
    ? 'Antes: ' + Object.entries(l.antes).filter(([k]) => !OCULTOS.has(k)).map(([k, v]) => `${NOME_CAMPO[k] ?? k}: ${valor(k, v)}`).join(' · ')
    : undefined);
  return (
    <div class="table-wrap"><table class="t auditoria">
      <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Alteração</th></tr></thead>
      <tbody>{linhas.map((l, i) => (
        <tr key={i}>
          <td class="nowrap small">{dataHoraBR(l.em)}</td>
          <td class="small">{l.quem}</td>
          <td class="small nowrap">{NOME_TABELA[l.tabela] ?? l.tabela}<span class="sub faint">{l.operacao === 'INSERT' ? 'inclusão' : l.operacao === 'UPDATE' ? 'alteração' : 'exclusão'}</span></td>
          <td class="mudancas" title={titulo(l)}>{resumo(l)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
