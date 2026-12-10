import { useEffect, useMemo, useState } from 'preact/hooks';
import { useRoute } from 'preact-iso';
import { useApp, useAsync } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { sb, msgErro } from '../lib/supabase';
import { q, invalidar } from '../lib/data';
import { competenciaAtual, dataHoraBR, mesLongo, num, pct, SITUACAO, TEMPORALIDADE } from '../lib/format';
import type { Acompanhamento, Historico, Medicao, Situacao } from '../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, NomeCriterio, ProgressCell, StatusSituacao, toast } from '../components/ui';
import { CriterioMensal } from '../components/charts/charts';
import { corSerie } from '../components/charts/base';
import { Icon } from '../components/icons';

export default function CriterioDetalhe() {
  const { params } = useRoute();
  const id = params.id;
  const { tribunal, perfil, isGestor, certame, papelAtivo } = useApp();
  const { est, res, painel, mesesCertame, carregando, erro, recarregar } = usePainel();

  const det = useAsync(async () => {
    if (!tribunal) return null;
    const [acomp, meds] = await Promise.all([
      q<Acompanhamento | null>(sb.from('acompanhamentos').select('*').eq('tribunal_id', tribunal.id).eq('criterio_id', id).maybeSingle()),
      q<Medicao[]>(sb.from('medicoes').select('*').eq('tribunal_id', tribunal.id).eq('criterio_id', id).order('competencia', { ascending: false })),
    ]);
    return { acomp, meds };
  }, [tribunal?.id, id]);

  // histórico: mesma série (ID do ano anterior encadeado) no item e no requisito
  const hist = useAsync(async () => {
    if (!tribunal) return null;
    return q<Historico>(sb.rpc('historico_criterio', { p_tribunal: tribunal.id, p_criterio: id }));
  }, [tribunal?.id, id]);

  const [editAcomp, setEditAcomp] = useState(false);
  const [editMed, setEditMed] = useState<Partial<Medicao> | null>(null);
  // card "Responsáveis e histórico": recolhido por padrão; a escolha fica salva no navegador
  const [histAberto, setHistAberto] = useState(() => { try { return localStorage.getItem('criterio.historico') === 'aberto'; } catch { return false; } });
  const alternarHist = () => setHistAberto((v) => { try { localStorage.setItem('criterio.historico', v ? 'recolhido' : 'aberto'); } catch { /* */ } return !v; });
  const anosHist = (() => {
    const anos = [...(hist.data?.itens ?? []), ...(hist.data?.requisitos ?? [])].map((h) => h.ano);
    return anos.length ? `histórico ${Math.min(...anos)}–${Math.max(...anos)}` : '';
  })();

  if (erro) return <Erro msg={erro} />;
  if (carregando || !res || !est || !painel) return <Loading />;
  const r = res.criterios.find((x) => x.criterio.id === id) ?? res.subpremios.flatMap((s) => s.criterios).find((x) => x.criterio.id === id);
  if (!r) return <Empty icone="regua">Critério não encontrado ou não aplicável ao ramo deste tribunal. <a href="/criterios">Voltar</a></Empty>;

  const c = r.criterio;
  const eixoI = est.eixos.findIndex((e) => e.id === c.eixo_id);
  const eixo = est.eixos[eixoI];
  const sub = c.subpremio_id ? est.subpremios.find((s) => s.id === c.subpremio_id) : null;
  const subVinculado = est.subpremios.find((s) => s.criterio_id === c.id);
  const indicadoresSub = subVinculado ? res.subpremios.find((s) => s.id === subVinculado.id) : null;
  const uni = new Map(painel.unidades.map((u) => [u.id, u]));
  const acomp = det.data?.acomp ?? null;
  const meds = det.data?.meds ?? [];
  const souResp = papelAtivo === 'usuario' && !!perfil?.unidade_id && (r.unidadeCriterio === perfil.unidade_id || r.unidadeInformacao === perfil.unidade_id);
  const podeEditar = isGestor || souResp;
  const podeManual = c.preenchimento === 'manual' || isGestor;
  const aposSalvar = () => { invalidar('painel:'); det.recarregar(); recarregar(); };

  return (
    <>
      <div class="row" style={{ gap: 6 }}>
        <a href="/criterios" class="btn ghost sm"><Icon n="voltar" />Critérios</a>
      </div>
      <div class="page-head">
        <div style={{ maxWidth: 860 }}>
          <div class="row wrap" style={{ marginBottom: 6 }}>
            {eixo && <span class="badge"><span class="dot" style={{ background: corSerie(eixoI) }} />{eixo.nome}</span>}
            {sub && <span class="badge accent">Sub-prêmio: {sub.nome}</span>}
            {subVinculado && <span class="badge accent">Aferido via {subVinculado.nome}</span>}
            <span class="badge">{TEMPORALIDADE[c.temporalidade]}</span>
            <span class="badge">{c.preenchimento === 'importacao' ? 'Preenchimento por importação' : 'Preenchimento manual'}</span>
          </div>
          <h1>{c.apelido?.trim() || c.codigo}{c.apelido?.trim() && <span class="muted" style={{ fontWeight: 400 }}> ({c.codigo})</span>}</h1>
          <p>{c.titulo}</p>
          {(c.referencia || r.requisito) && (
            <p class="muted">{c.referencia}{r.requisito && r.requisito.titulo !== c.titulo ? ` · ${r.requisito.titulo}` : ''}{r.requisito?.normas && r.requisito.normas !== '—' ? ` · ${r.requisito.normas}` : ''}</p>
          )}
        </div>
        <StatusSituacao s={r.situacao} />
      </div>

      {r.oficial ? <CartaoOficial r={r} /> : (
        <div class="grid g4">
          <div class="card kpi"><span class="label">Pontuação atual</span><span class="value">{num(r.atual)}</span><span class="sub">{r.ultima ? mesLongo(r.ultima) : 'sem medição'}</span></div>
          <div class="card kpi"><span class="label">Expectativa final</span><span class="value">{num(r.expectativa)}</span><span class="sub">{pct((r.expectativa / r.max) * 100)} do máximo</span></div>
          <div class="card kpi"><span class="label">Meta do tribunal</span><span class="value">{num(r.meta)}</span><span class="sub">{r.meta != null ? (r.expectativa >= r.meta ? 'expectativa atinge a meta' : `faltam ${num(r.meta - r.expectativa)} pts na expectativa`) : 'meta não definida'}</span></div>
          <div class="card kpi"><span class="label">Pontuação máxima</span><span class="value">{num(r.max)}</span><span class="sub"><ProgressCell valor={r.atual} max={r.max} /></span></div>
        </div>
      )}

      <div class="card">
        <div class="card-head"><div><h3>Pontuação mensal</h3><p>Medições por competência, expectativa de pontuação final e meta</p></div></div>
        <CriterioMensal r={r} meses={mesesCertame} />
      </div>

      <div class="grid g2">
        <div class="card">
          <div class="card-head"><h3>Descrição</h3></div>
          <p class="prose">{c.descricao || '—'}</p>
          <div class="card-head" style={{ marginTop: 16 }}><h3>Regras de medição</h3></div>
          <p class="prose">{c.regras || '—'}</p>
          {r.parametros && <><div class="card-head" style={{ marginTop: 16 }}><h3>Parâmetro do ramo</h3></div><p class="prose">{r.parametros}</p></>}
          {c.comprovacao && <><div class="card-head" style={{ marginTop: 16 }}><h3>Forma de comprovação</h3></div><p class="prose">{c.comprovacao}</p></>}
          {c.periodo_texto && <><div class="card-head" style={{ marginTop: 16 }}><h3>Período de referência</h3></div><p class="prose">{c.periodo_texto}</p></>}
          {r.requisito?.teto != null && <p class="small muted">Teto do requisito {r.requisito.referencia}: {num(r.requisito.teto)} pts (soma dos itens limitada).</p>}
          {r.foraDaBase && <div class="alert info small">Marcado como “não se aplica”: este item está fora da pontuação máxima do tribunal.</div>}
          {c.nota && <div class="alert info small" style={{ marginTop: 12 }}>{c.nota}</div>}
          {(sub?.regras || subVinculado?.regras) && <><div class="card-head" style={{ marginTop: 16 }}><h3>Regras do sub-prêmio</h3></div><p class="prose">{sub?.regras || subVinculado?.regras}</p></>}
          {certame?.url_regulamento && <p style={{ marginTop: 12 }}><a href={certame.url_regulamento} target="_blank" rel="noopener">Regulamento oficial <Icon n="externo" style={{ width: 12, height: 12 }} /></a></p>}
        </div>
        <div class="card">
          <div class="card-head">
            <div><h3>Diagnóstico e plano de ação</h3><p>Situação atual: {SITUACAO[r.situacao]}</p></div>
            {podeEditar && <button class="btn sm" onClick={() => setEditAcomp(true)}><Icon n="lapis" />Editar</button>}
          </div>
          {det.carregando ? <Loading /> : acomp || podeEditar ? (
            <div class="stack">
              <div><h4 class="muted" style={{ marginBottom: 4 }}>Diagnóstico inicial</h4><p class="prose">{acomp?.diagnostico || <span class="faint">Não registrado</span>}</p></div>
              <div><h4 class="muted" style={{ marginBottom: 4 }}>Plano de ação</h4><p class="prose">{acomp?.plano_acao || <span class="faint">Não registrado</span>}</p></div>
            </div>
          ) : <p class="muted">Detalhes visíveis apenas para o gestor e a unidade responsável.</p>}
        </div>
      </div>

      {indicadoresSub && indicadoresSub.criterios.length > 0 && (
        <div class="card flush">
          <div class="card-head"><div><h3>Indicadores do {indicadoresSub.nome}</h3><p>Critérios próprios do sub-prêmio que compõem este item</p></div></div>
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Indicador</th><th>Alcance</th><th class="n">Atual</th><th class="n">Expectativa</th></tr></thead>
            <tbody>{indicadoresSub.criterios.map((s) => (
              <tr class="click" onClick={() => { location.href = '/criterios/' + s.criterio.id; }}>
                <td><NomeCriterio c={s.criterio} /><span class="sub">{s.criterio.titulo}</span></td>
                <td><ProgressCell valor={s.atual} max={s.max} /></td>
                <td class="n num">{num(s.atual)} / {num(s.max)}</td><td class="n num">{num(s.expectativa)}</td>
              </tr>))}</tbody>
          </table></div>
        </div>
      )}

      <div class="card flush">
        <div class="card-head">
          <div><h3>Medições mensais e feedbacks</h3><p>{meds.length} registro(s)</p></div>
          {podeEditar && (podeManual
            ? <button class="btn primary sm" onClick={() => setEditMed({ competencia: proximaCompetencia(meds, mesesCertame) })}><Icon n="mais" />Registrar medição</button>
            : <a class="btn sm" href="/importar"><Icon n="upload" />Importar resultados</a>)}
        </div>
        {c.preenchimento === 'importacao' && <div style={{ padding: '0 16px 12px' }}><div class="alert info small">Critério configurado para preenchimento por importação de tabela{isGestor ? ' — o gestor pode corrigir manualmente.' : '.'}</div></div>}
        {det.carregando ? <Loading /> : meds.length ? (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Competência</th><th class="n">Pontuação</th><th class="n">Expectativa final</th><th>Feedback</th><th>Origem</th><th>Atualizado</th>{podeEditar && <th />}</tr></thead>
            <tbody>
              {meds.map((m) => (
                <tr key={m.id}>
                  <td class="nowrap"><b>{mesLongo(m.competencia)}</b></td>
                  <td class="n num">{num(m.pontuacao)}</td>
                  <td class="n num">{num(m.expectativa_final)}</td>
                  <td style={{ minWidth: 220 }}>{m.feedback || <span class="faint">—</span>}</td>
                  <td><span class="badge">{m.origem === 'importacao' ? 'importação' : 'manual'}</span></td>
                  <td class="small muted nowrap">{dataHoraBR(m.updated_at)}</td>
                  {podeEditar && <td class="nowrap">
                    {podeManual && <button class="btn ghost sm icon" aria-label="Editar" onClick={() => setEditMed(m)}><Icon n="lapis" /></button>}
                    {isGestor && <button class="btn ghost sm icon danger" aria-label="Excluir" onClick={async () => {
                      if (!confirm(`Excluir a medição de ${mesLongo(m.competencia)}?`)) return;
                      const { error } = await sb.from('medicoes').delete().eq('id', m.id);
                      if (error) toast(msgErro(error), 'error'); else { toast('Medição excluída.'); aposSalvar(); }
                    }}><Icon n="lixo" /></button>}
                  </td>}
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Empty icone="calendario">{podeEditar || acomp ? 'Nenhuma medição registrada.' : 'Os feedbacks deste critério são visíveis apenas para o gestor e a unidade responsável.'}</Empty>}
      </div>

      <div class="card">
        <div class="card-head">
          <div>
            <h3 id="resp-hist-titulo">Responsáveis e histórico</h3>
            <p>{[r.unidadeCriterio ? `Unidade do critério: ${uni.get(r.unidadeCriterio)?.sigla}` : 'Unidade do critério não definida', anosHist].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" class="btn ghost sm" aria-expanded={histAberto} aria-controls="resp-hist" onClick={alternarHist}>
            <Icon n={histAberto ? 'menos' : 'mais'} />{histAberto ? 'Recolher' : 'Expandir'}
          </button>
        </div>
        {histAberto && (
          <div id="resp-hist" class="grid g2" role="region" aria-labelledby="resp-hist-titulo">
            <dl class="dl">
              <dt>Unidade do critério</dt><dd>{r.unidadeCriterio ? `${uni.get(r.unidadeCriterio)?.sigla} — ${uni.get(r.unidadeCriterio)?.nome}` : <span class="faint">não definida</span>}</dd>
              <dt>Unidade da informação</dt><dd>{r.unidadeInformacao ? `${uni.get(r.unidadeInformacao)?.sigla} — ${uni.get(r.unidadeInformacao)?.nome}` : <span class="faint">não definida</span>}</dd>
              <dt>Unidade de medida</dt><dd>{c.unidade_medida}</dd>
              <dt>Ano anterior (informado)</dt><dd>{acomp?.pontuacao_ano_anterior != null ? num(acomp.pontuacao_ano_anterior) + ' pts' : <span class="faint">—</span>}</dd>
              {c.codigo_anterior && <><dt>ID no ano anterior</dt><dd class="num">{c.codigo_anterior}</dd></>}
              {acomp && <><dt>Atualizado em</dt><dd>{dataHoraBR(acomp.updated_at)}</dd></>}
            </dl>
            {(hist.data?.itens?.length || hist.data?.requisitos?.length) ? (
              <dl class="dl">
                {(hist.data?.itens ?? []).map((h) => <><dt>Item · {h.ano}{h.oficial && <span class="badge" style={{ marginLeft: 6 }}>final CNJ</span>}</dt><dd>{h.pontuacao != null ? `${num(h.pontuacao)} / ${num(h.maximo)} pts` : `— / ${num(h.maximo)} pts`}<span class="sub faint">{h.codigo}</span>{h.comentario && <details><summary class="small muted">comentário do CNJ</summary><p class="prose small" style={{ whiteSpace: 'pre-wrap' }}>{h.comentario}</p></details>}</dd></>)}
                {(hist.data?.requisitos ?? []).filter((h) => h.codigo !== r.requisito?.codigo).map((h) => <><dt>Requisito · {h.ano}{h.oficial && <span class="badge" style={{ marginLeft: 6 }}>final CNJ</span>}</dt><dd>{h.pontuacao != null ? `${num(h.pontuacao)} / ${num(h.maximo)} pts` : `— / ${num(h.maximo)} pts`}<span class="sub faint">{h.codigo} · {h.itens} item(ns)</span>{h.comentario && <details><summary class="small muted">comentário do CNJ</summary><p class="prose small" style={{ whiteSpace: 'pre-wrap' }}>{h.comentario}</p></details>}</dd></>)}
              </dl>
            ) : <p class="small faint">Sem histórico de edições anteriores.</p>}
          </div>
        )}
      </div>

      {editAcomp && tribunal && (
        <FormAcompanhamento tribunalId={tribunal.id} criterioId={c.id} max={r.max} acomp={acomp} unidades={painel.unidades} gestor={isGestor}
          onClose={() => setEditAcomp(false)} onSaved={() => { setEditAcomp(false); aposSalvar(); }} />
      )}
      {editMed && tribunal && (
        <FormMedicao tribunalId={tribunal.id} criterioId={c.id} max={r.max} med={editMed} meses={mesesCertame} existentes={meds}
          onClose={() => setEditMed(null)} onSaved={() => { setEditMed(null); aposSalvar(); }} />
      )}
    </>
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
    <div class="card">
      <div class="card-head">
        <div><h3>Resultado final oficial (CNJ)</h3><p>Ficha avaliativa · {grupo}{o.descricao ? ` · ${o.descricao}` : ''}</p></div>
        <span class="badge accent">final</span>
      </div>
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
    </div>
  );
}

function proximaCompetencia(meds: Medicao[], meses: string[]): string {
  const atual = competenciaAtual();
  const usados = new Set(meds.map((m) => m.competencia));
  const ate = meses.filter((m) => m <= atual);
  return [...ate].reverse().find((m) => !usados.has(m)) ?? ate[ate.length - 1] ?? meses[0];
}

function FormAcompanhamento({ tribunalId, criterioId, max, acomp, unidades, gestor, onClose, onSaved }: {
  tribunalId: string; criterioId: string; max: number; acomp: Acompanhamento | null;
  unidades: { id: string; sigla: string; nome: string }[]; gestor: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [f, setF] = useState({
    unidade_criterio_id: acomp?.unidade_criterio_id ?? '', unidade_informacao_id: acomp?.unidade_informacao_id ?? '',
    meta_pontuacao: acomp?.meta_pontuacao?.toString() ?? '', situacao: acomp?.situacao ?? 'nao_iniciado' as Situacao,
    diagnostico: acomp?.diagnostico ?? '', plano_acao: acomp?.plano_acao ?? '',
    pontuacao_ano_anterior: acomp?.pontuacao_ano_anterior?.toString() ?? '',
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  const salvar = async (e: Event) => {
    e.preventDefault(); setErro('');
    const meta = f.meta_pontuacao === '' ? null : Number(f.meta_pontuacao.replace(',', '.'));
    if (meta != null && (Number.isNaN(meta) || meta < 0 || meta > max)) { setErro(`A meta deve estar entre 0 e ${num(max)}.`); return; }
    const ant = f.pontuacao_ano_anterior === '' ? null : Number(f.pontuacao_ano_anterior.replace(',', '.'));
    const dados: Record<string, unknown> = {
      meta_pontuacao: meta, situacao: f.situacao, diagnostico: f.diagnostico || null, plano_acao: f.plano_acao || null, pontuacao_ano_anterior: ant,
    };
    if (gestor) { dados.unidade_criterio_id = f.unidade_criterio_id || null; dados.unidade_informacao_id = f.unidade_informacao_id || null; }
    setSalvando(true);
    const { error } = acomp
      ? await sb.from('acompanhamentos').update(dados).eq('id', acomp.id)
      : await sb.from('acompanhamentos').insert({ ...dados, tribunal_id: tribunalId, criterio_id: criterioId });
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Acompanhamento salvo.'); onSaved(); }
  };

  return (
    <Modal titulo="Diagnóstico, meta e plano de ação" onClose={onClose} largo
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g2">
          <Field label="Unidade responsável pelo critério" dica={gestor ? undefined : 'Definida pelo gestor do Prêmio'}>
            <select class="select" value={f.unidade_criterio_id} onChange={set('unidade_criterio_id')} disabled={!gestor}>
              <option value="">— selecione —</option>
              {unidades.map((u) => <option value={u.id}>{u.sigla} — {u.nome}</option>)}
            </select>
          </Field>
          <Field label="Unidade responsável pela informação">
            <select class="select" value={f.unidade_informacao_id} onChange={set('unidade_informacao_id')} disabled={!gestor}>
              <option value="">— selecione —</option>
              {unidades.map((u) => <option value={u.id}>{u.sigla} — {u.nome}</option>)}
            </select>
          </Field>
          <Field label={`Meta de pontuação (máx. ${num(max)})`}>
            <input class="input" inputMode="decimal" value={f.meta_pontuacao} onInput={set('meta_pontuacao')} />
          </Field>
          <Field label="Situação atual">
            <select class="select" value={f.situacao} onChange={set('situacao')}>
              {Object.entries(SITUACAO).map(([k, v]) => <option value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Pontuação no certame anterior (opcional)">
            <input class="input" inputMode="decimal" value={f.pontuacao_ano_anterior} onInput={set('pontuacao_ano_anterior')} />
          </Field>
        </div>
        {!unidades.length && gestor && <div class="alert info small">Cadastre as unidades do tribunal em <a href="/unidades">Unidades</a> para atribuir responsáveis.</div>}
        <Field label="Diagnóstico inicial"><textarea class="textarea" rows={4} value={f.diagnostico} onInput={set('diagnostico')} /></Field>
        <Field label="Plano de ação para atingimento da meta"><textarea class="textarea" rows={5} value={f.plano_acao} onInput={set('plano_acao')} /></Field>
      </form>
    </Modal>
  );
}

function FormMedicao({ tribunalId, criterioId, max, med, meses, existentes, onClose, onSaved }: {
  tribunalId: string; criterioId: string; max: number; med: Partial<Medicao>; meses: string[]; existentes: Medicao[];
  onClose: () => void; onSaved: () => void;
}) {
  const [comp, setComp] = useState(med.competencia ?? meses[0]);
  const [pont, setPont] = useState(med.pontuacao?.toString() ?? '');
  const [exp, setExp] = useState(med.expectativa_final?.toString() ?? '');
  const [fb, setFb] = useState(med.feedback ?? '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const atual = competenciaAtual();
  const disponiveis = useMemo(() => meses.filter((m) => m <= atual || m === med.competencia), [meses]);
  const jaExiste = !med.id && existentes.some((m) => m.competencia === comp);
  useEffect(() => {
    if (!med.id) {
      const e = existentes.find((m) => m.competencia === comp);
      if (e) { setPont(String(e.pontuacao)); setExp(e.expectativa_final?.toString() ?? ''); setFb(e.feedback ?? ''); }
    }
  }, [comp]);

  const salvar = async (e: Event) => {
    e.preventDefault(); setErro('');
    const p = Number(pont.replace(',', '.'));
    const x = exp === '' ? null : Number(exp.replace(',', '.'));
    if (pont === '' || Number.isNaN(p) || p < 0 || p > max) { setErro(`Informe a pontuação entre 0 e ${num(max)}.`); return; }
    if (x != null && (Number.isNaN(x) || x < 0 || x > max)) { setErro(`A expectativa deve estar entre 0 e ${num(max)}.`); return; }
    setSalvando(true);
    const { error } = await sb.from('medicoes').upsert(
      { tribunal_id: tribunalId, criterio_id: criterioId, competencia: comp, pontuacao: p, expectativa_final: x, feedback: fb.trim() || null, origem: 'manual' },
      { onConflict: 'tribunal_id,criterio_id,competencia' });
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Medição registrada.'); onSaved(); }
  };

  return (
    <Modal titulo={med.id ? 'Editar medição' : 'Registrar medição mensal'} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <Field label="Competência (mês de referência)">
          <select class="select" value={comp} onChange={(e) => setComp((e.target as HTMLSelectElement).value)} disabled={!!med.id}>
            {disponiveis.map((m) => <option value={m}>{mesLongo(m)}</option>)}
          </select>
        </Field>
        {jaExiste && <div class="alert info small">Já existe medição nesta competência — ela será atualizada.</div>}
        <div class="grid g2">
          <Field label={`Pontuação no mês (máx. ${num(max)})`}><input class="input" inputMode="decimal" required value={pont} onInput={(e) => setPont((e.target as HTMLInputElement).value)} /></Field>
          <Field label="Expectativa de pontuação final"><input class="input" inputMode="decimal" value={exp} onInput={(e) => setExp((e.target as HTMLInputElement).value)} /></Field>
        </div>
        <Field label={`Feedback (${fb.length}/200)`}>
          <textarea class="textarea" maxLength={200} rows={3} value={fb} onInput={(e) => setFb((e.target as HTMLTextAreaElement).value)} placeholder="Ex.: dados extraídos do DataJud; aguardando validação da unidade." />
        </Field>
      </form>
    </Modal>
  );
}
