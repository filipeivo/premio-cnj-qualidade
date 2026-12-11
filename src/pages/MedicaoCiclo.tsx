import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useRoute } from 'preact-iso';
import { useApp, useAsync, useMedia } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { fimPrazo, textoPrazo } from '../lib/ciclos';
import { sb, msgErro } from '../lib/supabase';
import { q, invalidar } from '../lib/data';
import { dataBR, dataHoraBR, FONTE_CURTA, num, situacaoCiclo, somarDias } from '../lib/format';
import { normNumero } from '../lib/planilha';
import { enquadrar, fmtValor, indicadorCalcula, textoProxima } from '../lib/indicador';
import type { CicloItem, Criterio, MedicaoCicloDados, MedicaoQuinzenal } from '../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, NomeCriterio, Seg, toast } from '../components/ui';
import { Sparkline } from '../components/charts/charts';
import { corSerie } from '../components/charts/base';
import { Icon } from '../components/icons';
import { ArteCabecalho } from '../components/ArteCabecalho';

const FEEDBACK_MAX = 1000;
/** Critérios exibidos por vez: a lista do gestor (todas as unidades) chega a centenas de itens com 3 campos cada. */
const PAGINA = 30;

/** Valores digitados de um item (texto, como no campo) e o último estado gravado.
 *  p/e = pontos (atual e expectativa); vi/ve = valor do indicador (atual e esperado), quando o item tem faixas:
 *  aí o banco calcula pontuação e expectativa (pts/exp = o que ficou gravado). */
type Valores = { p: string; e: string; vi: string; ve: string; f: string };
interface Linha extends Valores {
  salvo: Valores; pts: number | null; exp: number | null; ajuste: boolean;
  estado: 'ok' | 'salvando' | 'erro'; erro?: string; salvoEm?: string;
}
const txt = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));
const CAMPOS: (keyof Valores)[] = ['p', 'e', 'vi', 've', 'f'];
const sujo = (l: Linha) => CAMPOS.some((k) => l[k] !== l.salvo[k]);
const vazio = (v: string) => v.trim() === '';

/** Medição do período: todos os critérios da unidade numa só tela, com o histórico de cada um. */
export default function MedicaoCiclo() {
  const { params } = useRoute();
  const cicloId = params.id;
  const { tribunal, certame, isGestor, papelAtivo, perfil, setCertameId } = useApp();
  const { est, painel, carregando: cPainel, erro: ePainel } = usePainel();
  const st = useAsync(async () => (tribunal
    ? q<MedicaoCicloDados>(sb.rpc('medicao_ciclo', { p_ciclo: cicloId, p_tribunal: tribunal.id }))
    : null), [cicloId, tribunal?.id]);
  const dados = st.data;
  const [unidadeSel, setUnidadeSel] = useState('');
  const [linhas, setLinhas] = useState<Record<string, Linha>>({});
  const [faltando, setFaltando] = useState<Set<string>>(new Set());
  const [enviando, setEnviando] = useState(false);
  const [reabrir, setReabrir] = useState<{ id: string; sigla: string; ate: string | null } | null>(null);
  const [lembrando, setLembrando] = useState(false);
  // "Pendentes": guarda os pendentes do momento do clique, para o item não sumir enquanto a pessoa ainda o preenche
  const [soPend, setSoPend] = useState<Set<string> | null>(null);
  const [limite, setLimite] = useState(PAGINA);
  const celular = useMedia('(max-width: 760px)');
  useEffect(() => { setSoPend(null); setLimite(PAGINA); }, [unidadeSel, cicloId]);
  const linhasRef = useRef(linhas);
  linhasRef.current = linhas;

  // o período pode ser de outro certame (link do e-mail): troca o certame em foco
  useEffect(() => {
    if (dados && certame && dados.ciclo.certame_id !== certame.id) setCertameId(dados.ciclo.certame_id);
  }, [dados?.ciclo.certame_id, certame?.id]);

  // valores do período (data de referência) em cada item
  useEffect(() => {
    if (!dados) return;
    const ref = dados.ciclo.data_referencia;
    const novo: Record<string, Linha> = {};
    for (const it of dados.itens) {
      const m = dados.medicoes.find((x) => x.criterio_id === it.criterio_id && x.data === ref);
      const v: Valores = { p: txt(m?.pontuacao), e: txt(m?.expectativa_final), vi: txt(m?.valor_indicador), ve: txt(m?.valor_esperado), f: m?.feedback ?? '' };
      novo[it.criterio_id] = { ...v, salvo: { ...v }, pts: m?.pontuacao ?? null, exp: m?.expectativa_final ?? null, ajuste: !!m?.ajuste_manual,
        estado: 'ok', salvoEm: m?.updated_at };
    }
    setLinhas(novo);
  }, [dados]);

  // avisa ao sair da página com alteração não gravada
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (Object.values(linhasRef.current).some(sujo)) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, []);

  const crit = useMemo(() => new Map((est?.criterios ?? []).map((c) => [c.id, c])), [est]);
  const eixoIdx = useMemo(() => new Map((est?.eixos ?? []).map((e, i) => [e.id, i])), [est]);
  const unidades = useMemo(() => new Map((painel?.unidades ?? []).map((u) => [u.id, u])), [painel]);

  if (st.erro || ePainel) return <Erro msg={msgErro({ message: st.erro || ePainel || '' })} />;
  if (st.carregando || cPainel || !dados || !est || !tribunal) return <Loading />;

  const { ciclo } = dados;
  const hoje = ciclo.hoje;
  const ref = ciclo.data_referencia;
  const soUnidade = papelAtivo === 'usuario';
  const minhaUni = soUnidade ? perfil?.unidade_id ?? null : null;
  const reabMinha = dados.reaberturas.find((r) => r.unidade_id === (minhaUni ?? unidadeSel))?.ate ?? null;
  const situacao = situacaoCiclo(ciclo, hoje, reabMinha);
  const abertoUnidade = situacao === 'aberto';
  const ordem = (a: CicloItem, b: CicloItem) => {
    const ca = crit.get(a.criterio_id), cb = crit.get(b.criterio_id);
    return (ca?.ordem ?? 0) - (cb?.ordem ?? 0) || (ca?.codigo ?? '').localeCompare(cb?.codigo ?? '');
  };
  const itensTodos = dados.itens.filter((i) => crit.has(i.criterio_id)).sort(ordem);
  const filtroUni = soUnidade ? minhaUni : unidadeSel || null;
  const itens = filtroUni ? itensTodos.filter((i) => i.unidade_id === filtroUni) : itensTodos;
  const editavel = (it: CicloItem) => isGestor || (abertoUnidade && !it.validado_em);
  // todo critério não validado entra no envio; nos de coleta automática a nota vem do sistema e a unidade
  // registra só a expectativa (ou o valor esperado) e o feedback
  const exigido = (it: CicloItem) => !it.validado_em;
  // item com indicador por faixas: a unidade informa o valor (atual e esperado) e o banco calcula os pontos
  const porValor = (it: CicloItem) => { const c = crit.get(it.criterio_id); return !!c && indicadorCalcula(c); };
  const faltaEm = (it: CicloItem, v: Valores) => {
    const auto = it.fonte !== 'manual';
    const campos = porValor(it) ? [v.ve, v.f, ...(auto ? [] : [v.vi])] : [v.e, v.f, ...(auto ? [] : [v.p])];
    return campos.some(vazio);
  };
  const completo = (it: CicloItem) => { const l = linhas[it.criterio_id]; return !!l && !faltaEm(it, l.salvo); };
  const exigidos = itens.filter(exigido);
  const prontos = exigidos.filter(completo).length;
  const envioDe = (u: string | null) => (u ? dados.envios.find((e) => e.unidade_id === u) ?? null : null);
  const envio = envioDe(filtroUni);

  const salvar = async (it: CicloItem): Promise<boolean> => {
    const l = linhasRef.current[it.criterio_id];
    if (!l || !sujo(l)) return true;
    const ind = porValor(it), manual = it.fonte === 'manual';
    const pont = normNumero(l.p), exp = normNumero(l.e), vi = normNumero(l.vi), ve = normNumero(l.ve);
    const naoNum = ind ? ((manual && !vazio(l.vi) && vi == null) || (!vazio(l.ve) && ve == null))
      : ((manual && !vazio(l.p) && pont == null) || (!vazio(l.e) && exp == null));
    const erro = naoNum ? 'Use apenas números (ex.: 42,5).'
      : !ind && ((pont != null && (pont < 0 || pont > it.maximo)) || (exp != null && (exp < 0 || exp > it.maximo))) ? `Os valores vão de 0 a ${num(it.maximo)} pontos.`
      : l.f.length > FEEDBACK_MAX ? `O feedback tem no máximo ${FEEDBACK_MAX} caracteres.` : '';
    if (erro) { setLinhas((x) => ({ ...x, [it.criterio_id]: { ...x[it.criterio_id], estado: 'erro', erro } })); return false; }
    setLinhas((x) => ({ ...x, [it.criterio_id]: { ...x[it.criterio_id], estado: 'salvando', erro: undefined } }));
    const reg: Record<string, unknown> = {
      tribunal_id: tribunal.id, criterio_id: it.criterio_id, data: ref, ciclo_id: ciclo.id, feedback: l.f.trim() || null,
    };
    // com indicador: valores (o banco calcula os pontos); sem: pontos. Critério automático: o valor/pontuação
    // atual vem da coleta e a unidade não envia o campo.
    if (ind) { reg.valor_esperado = ve; if (manual) reg.valor_indicador = vi; } else reg.expectativa_final = exp;
    if (manual) { reg.origem = 'manual'; if (!ind) reg.pontuacao = pont; }
    const { data: gravado, error } = await sb.from('medicoes_quinzenais').upsert(reg, { onConflict: 'tribunal_id,criterio_id,data' })
      .select('pontuacao, expectativa_final, ajuste_manual').single();
    if (error) {
      setLinhas((x) => ({ ...x, [it.criterio_id]: { ...x[it.criterio_id], estado: 'erro', erro: msgErro(error) } }));
      return false;
    }
    invalidar('painel:');
    const g = gravado as { pontuacao: number | null; expectativa_final: number | null; ajuste_manual?: boolean } | null;
    const pts = g?.pontuacao == null ? null : Number(g.pontuacao), expG = g?.expectativa_final == null ? null : Number(g.expectativa_final);
    // sem indicador, os pontos digitados são os gravados; com indicador, guarda os calculados pelo banco
    const salvo: Valores = { p: ind ? txt(pts) : l.p, e: ind ? txt(expG) : l.e, vi: l.vi, ve: l.ve, f: l.f };
    setLinhas((x) => ({ ...x, [it.criterio_id]: { ...x[it.criterio_id], ...(ind ? { p: salvo.p, e: salvo.e } : {}), salvo, pts, exp: expG,
      ajuste: !!g?.ajuste_manual, estado: 'ok', erro: undefined, salvoEm: new Date().toISOString() } }));
    setFaltando((s) => { if (!s.has(it.criterio_id)) return s; const n = new Set(s); n.delete(it.criterio_id); return n; });
    return true;
  };

  const enviar = async () => {
    if (!filtroUni) return;
    setEnviando(true);
    const oks = await Promise.all(itens.filter((it) => editavel(it)).map((it) => salvar(it)));
    if (oks.some((ok) => !ok)) { setEnviando(false); toast('Corrija os campos destacados antes de enviar.', 'error'); return; }
    const faltam = exigidos.filter((it) => { const l = linhasRef.current[it.criterio_id]; return !l || faltaEm(it, l); });
    if (faltam.length) {
      setFaltando(new Set(faltam.map((i) => i.criterio_id)));
      setSoPend(new Set(faltam.map((i) => i.criterio_id)));
      setLimite(PAGINA);
      setEnviando(false);
      toast(`Preencha o que falta em ${faltam.length} critério(s) destacado(s): valor atual (ou pontos), expectativa e feedback; nos de coleta automática, só a expectativa e o feedback.`, 'error');
      setTimeout(() => document.getElementById('item-' + faltam[0].criterio_id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
      return;
    }
    const { error } = await sb.rpc('enviar_medicao_ciclo', { p_ciclo: ciclo.id, p_tribunal: tribunal.id, p_unidade: filtroUni });
    setEnviando(false);
    if (error) { toast(msgErro(error), 'error'); return; }
    invalidar('painel:');
    toast('Medição enviada. Obrigado!');
    st.recarregar();
  };

  const lembrar = async () => {
    setLembrando(true);
    const { data, error } = await sb.rpc('lembrar_pendentes', { p_ciclo: ciclo.id, p_tribunal: tribunal.id });
    setLembrando(false);
    if (error) toast(msgErro(error), 'error');
    else toast(data ? `${data} lembrete(s) na fila de envio.` : 'Nenhum lembrete novo: as unidades pendentes já foram lembradas hoje ou não têm Ponto Focal ativo.');
  };

  // resumo por unidade (gestor)
  const porUnidade = [...new Set(itensTodos.map((i) => i.unidade_id))].map((u) => {
    const its = itensTodos.filter((i) => i.unidade_id === u);
    const ex = its.filter(exigido);
    return { id: u, sigla: unidades.get(u)?.sigla ?? '—', nome: unidades.get(u)?.nome ?? '', itens: its.length, exigidos: ex.length,
      prontos: ex.filter(completo).length, envio: envioDe(u), reab: dados.reaberturas.find((r) => r.unidade_id === u)?.ate ?? null };
  }).sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt-BR'));

  const pendentes = itens.filter((it) => exigido(it) && !completo(it));
  const visiveis = soPend ? itens.filter((it) => soPend.has(it.criterio_id)) : itens;
  const mostrados = visiveis.slice(0, limite);
  const podeEnviar = !!filtroUni && (abertoUnidade || isGestor) && itens.length > 0;
  /** Rola até o próximo critério pendente abaixo da posição atual (ou o primeiro, se não houver abaixo). */
  const proximoPendente = () => {
    const pend = visiveis.filter((it) => exigido(it) && !completo(it));
    if (!pend.length) { toast(exigidos.length ? 'Todos os critérios estão preenchidos.' : 'Nenhum critério a preencher.'); return; }
    // item ainda não exibido (além do limite) conta como "abaixo": a lista é sempre um começo da ordem
    const prox = pend.find((it) => { const el = document.getElementById('item-' + it.criterio_id); return el ? el.getBoundingClientRect().top > 110 : true; }) ?? pend[0];
    const i = visiveis.indexOf(prox);
    if (i >= limite) setLimite(i + 1 + PAGINA - ((i + 1) % PAGINA || PAGINA));
    setTimeout(() => {
      const el = document.getElementById('item-' + prox.criterio_id);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el?.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')?.focus({ preventScroll: true });
    }, 50);
  };

  const titSituacao = situacao === 'aberto' ? 'Aberta' : situacao === 'agendado' ? 'Agendada' : 'Encerrada';
  const corSit = situacao === 'aberto' ? 'var(--good)' : 'var(--neutral)';

  return (
    <>
      <div class="row" style={{ gap: 6 }}><a href="/medicao" class="btn ghost sm"><Icon n="voltar" />Medição do período</a></div>
      <div class="page-head topo com-arte">
        <ArteCabecalho nome="medicao" />
        <div>
          <div class="row wrap" style={{ marginBottom: 6 }}>
            <span class="badge"><span class="dot" style={{ background: corSit }} />{titSituacao}</span>
            <span class="badge">{tribunal.sigla}{soUnidade && perfil?.unidade?.sigla ? ` · ${perfil.unidade.sigla}` : ''}</span>
          </div>
          <h1>Medição de {dataBR(ref)}</h1>
          <p>Prazo: {dataBR(ciclo.abre_em)} a {dataBR(fimPrazo(ciclo, reabMinha))} · {textoPrazo(ciclo, hoje, reabMinha)}</p>
        </div>
        {filtroUni && (
          <div class="validacao-box">
            {envio
              ? <span class="selo-validacao ok" role="status"><Icon n="check" />Enviada</span>
              : <span class="selo-validacao aguardando" role="status"><Icon n="relogio" />Não enviada</span>}
            {envio && <span class="validacao-det">em {dataHoraBR(envio.enviado_em)}{envio.por ? ` por ${envio.por}` : ''}</span>}
            {(abertoUnidade || isGestor) && itens.length > 0 && (
              <Btn class="btn primary" carregando={enviando} onClick={enviar}><Icon n="envelope" />{envio ? 'Enviar novamente' : 'Enviar medição'}</Btn>
            )}
          </div>
        )}
      </div>

      {situacao === 'agendado' && <div class="alert info">Este período abre em {dataBR(ciclo.abre_em)}. Você poderá registrar a medição a partir dessa data.</div>}
      {situacao === 'encerrado' && !isGestor && <div class="alert info">O prazo terminou em {dataBR(fimPrazo(ciclo, reabMinha))}. Para corrigir algo, peça ao gestor do Prêmio para reabrir o período para a sua unidade.</div>}
      {isGestor && !soUnidade && (
        <section class="card flush">
          <div class="card-head" style={{ padding: '14px 16px 0' }}>
            <div class="card-titulo"><h3>Unidades</h3><p>{porUnidade.filter((u) => u.envio).length} de {porUnidade.length} enviaram · clique numa unidade para ver os critérios dela</p></div>
            <div class="card-acoes">
              {situacao !== 'agendado' && <Btn class="btn sm" carregando={lembrando} onClick={lembrar}><Icon n="envelope" />Lembrar pendentes</Btn>}
            </div>
          </div>
          <div class="table-wrap"><table class="t cartoes">
            <thead><tr><th>Unidade</th><th class="n">Critérios</th><th>Preenchidos</th><th>Envio</th><th /></tr></thead>
            <tbody>{porUnidade.map((u) => (
              <tr key={u.id} class={'click' + (unidadeSel === u.id ? ' sel' : '')} onClick={() => setUnidadeSel(unidadeSel === u.id ? '' : u.id)}>
                <td><b>{u.sigla}</b><span class="sub">{u.nome}</span></td>
                <td class="n num" data-rot="Critérios">{u.itens}</td>
                <td class="nowrap" data-rot="Preenchidos"><span class="num">{u.prontos} / {u.exigidos}</span>{u.itens > u.exigidos && <span class="sub faint">{u.itens - u.exigidos} automático(s) ou validado(s)</span>}</td>
                <td class="nowrap" data-rot="Envio">{u.envio ? <span class="badge validado"><Icon n="check" />{dataHoraBR(u.envio.enviado_em)}</span>
                  : <span class="muted">{situacao === 'encerrado' && !(u.reab && u.reab >= hoje) ? 'Não enviou' : 'Pendente'}</span>}
                  {u.reab && u.reab >= hoje && <span class="sub">reaberto até {dataBR(u.reab)}</span>}</td>
                <td class="nowrap acoes" style={{ textAlign: 'right' }}>
                  {situacao !== 'agendado' && <button class="btn ghost sm" onClick={(e) => { e.stopPropagation(); setReabrir({ id: u.id, sigla: u.sigla, ate: u.reab }); }}>
                    {u.reab && u.reab >= hoje ? 'Alterar reabertura' : 'Reabrir'}</button>}
                </td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      {filtroUni && exigidos.length > 0 && (
        <div class="card row wrap medicao-progresso">
          <div class="grow">
            <span class="campo-rotulo">Preenchimento {soUnidade ? 'da unidade' : `de ${unidades.get(filtroUni)?.sigla ?? ''}`}</span>
            <div class="prog-cell"><div class="bar-track"><div class="bar-fill" style={{ width: `${exigidos.length ? (prontos / exigidos.length) * 100 : 0}%`, background: 'var(--good)' }} /></div>
              <span class="num small muted" style={{ minWidth: 90, textAlign: 'right' }}>{prontos} de {exigidos.length}</span></div>
          </div>
          {(() => { const ajuda = <>Cada campo é salvo ao sair dele. Em cada critério informe o <b>valor atual do indicador</b> e o <b>valor esperado ao final</b> (o sistema calcula os pontos pelas faixas) ou, sem indicador, a <b>pontuação atual</b> e a <b>expectativa</b>; e o <b>feedback</b> do período. Nos critérios com coleta automática, o valor atual vem do sistema: informe a expectativa e o feedback. Depois clique em “Enviar medição”.</>;
            return celular
              ? <details class="small muted med-ajuda"><summary>Como preencher</summary><p>{ajuda}</p></details>
              : <p class="small muted" style={{ maxWidth: 560 }}>{ajuda}</p>; })()}
        </div>
      )}

      {!itens.length ? (
        <Empty icone="regua">{soUnidade ? 'Nenhum critério deste período está sob responsabilidade da sua unidade.' : 'Nenhum critério com unidade responsável neste período.'}</Empty>
      ) : (
        <section class="card flush" aria-label="Critérios do período">
          <div class="card-head" style={{ padding: '14px 16px 4px' }}>
            <div class="card-titulo"><h3>Critérios{filtroUni && !soUnidade ? ` de ${unidades.get(filtroUni)?.sigla ?? ''}` : ''}</h3>
              <p>{itens.length} critério(s) · histórico das últimas medições à esquerda, registro do período à direita</p></div>
            <div class="card-acoes">
              {exigidos.length > 0 && <Seg label="Critérios exibidos" valor={soPend ? 'pend' : 'todos'}
                opcoes={[['todos', `Todos (${itens.length})`], ['pend', `Pendentes (${pendentes.length})`]]}
                onChange={(v) => { setSoPend(v === 'pend' ? new Set(pendentes.map((it) => it.criterio_id)) : null); setLimite(PAGINA); }} />}
              {!soUnidade && unidadeSel && <button class="btn ghost sm" onClick={() => setUnidadeSel('')}>Ver todas as unidades</button>}
            </div>
          </div>
          {soPend && !visiveis.length && <Empty icone="checkc">Nenhum critério pendente.</Empty>}
          {mostrados.map((it) => (
            <ItemMedicao key={it.criterio_id} it={it} c={crit.get(it.criterio_id)!} cor={corSerie(eixoIdx.get(crit.get(it.criterio_id)!.eixo_id ?? '') ?? 8)}
              linha={linhas[it.criterio_id]} historico={dados.medicoes.filter((m) => m.criterio_id === it.criterio_id && m.data < ref)}
              unidade={!filtroUni ? unidades.get(it.unidade_id)?.sigla : undefined}
              editavel={editavel(it)} falta={faltando.has(it.criterio_id)} ramo={tribunal.ramo}
              onChange={(campo, v) => setLinhas((x) => ({ ...x, [it.criterio_id]: { ...x[it.criterio_id], [campo]: v } }))}
              onBlur={() => salvar(it)} />
          ))}
          {visiveis.length > limite && (
            <div class="med-mais">
              <button class="btn" onClick={() => setLimite((l) => l + PAGINA)}>
                Mostrar mais {Math.min(PAGINA, visiveis.length - limite)} <span class="muted">· {limite} de {visiveis.length} exibidos</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* barra fixa no rodapé: progresso, próximo pendente e envio sem voltar ao topo */}
      {filtroUni && exigidos.length > 0 && (
        <div class="med-barra" role="region" aria-label="Progresso da medição">
          <div class="med-barra-prog">
            <span class="num"><b>{prontos}</b> de {exigidos.length}</span>
            <div class="bar-track"><div class="bar-fill" style={{ width: `${(prontos / exigidos.length) * 100}%`, background: 'var(--good)' }} /></div>
          </div>
          {prontos < exigidos.length && <button class="btn" onClick={proximoPendente}><Icon n="seta-baixo" />Próximo pendente</button>}
          {podeEnviar && <Btn class={'btn' + (prontos === exigidos.length ? ' primary' : '')} carregando={enviando} onClick={enviar}><Icon n="envelope" />{envio ? 'Reenviar' : 'Enviar'}</Btn>}
        </div>
      )}

      {reabrir && <FormReabrir ciclo={ciclo.id} tribunal={tribunal.id} unidade={reabrir} hoje={hoje}
        onClose={() => setReabrir(null)} onDone={() => { setReabrir(null); invalidar('painel:'); st.recarregar(); }} />}
    </>
  );
}

function ItemMedicao({ it, c, cor, linha, historico, unidade, editavel, falta, ramo, onChange, onBlur }: {
  it: CicloItem; c: Criterio; cor: string; linha: Linha | undefined; historico: MedicaoQuinzenal[]; unidade?: string;
  editavel: boolean; falta: boolean; ramo: string; onChange: (campo: keyof Valores, v: string) => void; onBlur: () => void;
}) {
  if (!linha) return null;
  const auto = it.fonte !== 'manual';
  const ind = c.criterio_indicadores ?? null;
  const porValor = indicadorCalcula(c);
  const ult = historico.slice(0, 3);
  const serie = [...historico].reverse().map((m) => m.pontuacao).filter((v): v is number => v != null).map(Number);
  const atualPts = porValor ? linha.pts : normNumero(linha.p);
  if (atualPts != null) serie.push(atualPts);
  const idBase = 'item-' + it.criterio_id;
  const estado = linha.estado === 'salvando' ? 'Salvando…' : linha.estado === 'erro' ? linha.erro
    : sujo(linha) ? 'Alteração não salva' : linha.salvoEm ? `Salvo em ${dataHoraBR(linha.salvoEm)}` : 'Ainda não registrado';
  const marca = (v: string, coletado = false) => (falta && !coletado && vazio(v) ? ' invalido' : '');
  // prévia dos pontos pelo valor digitado (o banco grava o mesmo cálculo)
  const prevAtual = porValor ? enquadrar(c, ramo, it.maximo, normNumero(linha.vi)) : null;
  const prevEsperado = porValor ? enquadrar(c, ramo, it.maximo, normNumero(linha.ve)) : null;
  const campoValor = (campo: 'vi' | 've', rotulo: string, desabilitado: boolean, placeholder: string) => (
    <Field label={rotulo}>
      {ind?.tipo === 'sim_nao' ? (
        <select class={'select' + marca(linha[campo], auto && campo === 'vi')} value={normNumero(linha[campo]) == null ? '' : String(Number(normNumero(linha[campo]) ?? 0) >= 1 ? 1 : 0)} disabled={desabilitado}
          onChange={(e) => { onChange(campo, (e.target as HTMLSelectElement).value); setTimeout(onBlur, 0); }}>
          <option value="">{desabilitado ? placeholder : 'Selecione'}</option><option value="1">Atendido</option><option value="0">Não atendido</option>
        </select>
      ) : (
        <input class={'input num' + marca(linha[campo], auto && campo === 'vi')} inputMode="decimal" value={linha[campo]} placeholder={placeholder} disabled={desabilitado}
          onInput={(e) => onChange(campo, (e.target as HTMLInputElement).value)} onBlur={onBlur} />
      )}
    </Field>
  );
  const unidadeInd = ind && ind.tipo !== 'sim_nao' && ind.unidade ? ` (${ind.unidade})` : '';
  return (
    <div id={idBase} class={'med-item' + (falta ? ' falta' : '')}>
      <div class="med-crit">
        <div class="row wrap" style={{ gap: 6 }}>
          <span class="dot" style={{ background: cor }} aria-hidden="true" />
          <a href={'/criterios/' + c.id}><NomeCriterio c={c} /></a>
        </div>
        <p class="small muted med-titulo" title={c.titulo}>{c.titulo}</p>
        {ind && <p class="small med-ind" title={ind.formula ?? undefined}><b>Indicador:</b> {ind.nome}{unidadeInd}</p>}
        <div class="row wrap" style={{ gap: 6 }}>
          <span class="badge">máx. {num(it.maximo)} pts</span>
          {unidade && <span class="badge accent">{unidade}</span>}
          {auto && <span class="badge" title="O valor atual vem da coleta automática; a unidade registra a expectativa e o feedback.">Fonte: {FONTE_CURTA[it.fonte]}</span>}
          {it.validado_em && <span class="badge validado"><Icon n="check" />Validado</span>}
        </div>
      </div>
      <div class="med-hist">
        <div class="row between" style={{ gap: 8 }}>
          <span class="campo-rotulo" style={{ margin: 0 }}>Histórico</span>
          {serie.length > 1 && <Sparkline valores={serie} max={it.maximo} w={110} h={28} />}
        </div>
        {ult.length ? (
          <ul class="med-hist-lista">
            {ult.map((m) => (
              <li key={m.id}>
                <span class="nowrap"><b>{dataBR(m.data).slice(0, 5)}</b> · {m.valor_indicador != null && ind ? `${fmtValor(Number(m.valor_indicador), ind)} → ` : ''}{num(m.pontuacao)} pts{m.expectativa_final != null ? ` · exp. ${num(m.expectativa_final)}` : ''}</span>
                {m.feedback && <span class="med-fb" title={m.feedback}>{m.feedback}</span>}
              </li>
            ))}
          </ul>
        ) : <p class="small faint">Sem medições anteriores.</p>}
      </div>
      <div class="med-campos">
        {porValor ? (
          <>
            <div class="grid g2" style={{ gap: 10 }}>
              {campoValor('vi', auto ? 'Valor atual (coleta)' : 'Valor atual', !editavel || auto, auto ? 'aguardando coleta' : '0')}
              {campoValor('ve', 'Valor esperado ao final', !editavel, '0')}
            </div>
            <div class="grid g2 med-calc" style={{ gap: 10 }}>
              <span>{linha.ajuste ? <>= <b>{num(linha.pts)} pts</b> (ajuste do gestor)</> : prevAtual ? <>= <b>{num(prevAtual.pontos)} pts</b></> : <span class="faint">pontos calculados pelas faixas</span>}
                {!linha.ajuste && prevAtual && textoProxima(prevAtual, ind) && <span class="sub faint">{textoProxima(prevAtual, ind)}</span>}</span>
              <span>{prevEsperado ? <>= <b>{num(prevEsperado.pontos)} pts</b> esperados</> : <span class="faint">expectativa calculada pelas faixas</span>}</span>
            </div>
          </>
        ) : (
          <div class="grid g2" style={{ gap: 10 }}>
            <Field label={auto ? 'Pontuação atual (coleta)' : 'Pontuação atual'}>
              <input id={idBase + '-p'} class={'input num' + (auto ? '' : marca(linha.p))} inputMode="decimal"
                value={linha.p} placeholder={auto ? 'aguardando coleta' : '0'} disabled={!editavel || auto}
                onInput={(e) => onChange('p', (e.target as HTMLInputElement).value)} onBlur={onBlur} />
            </Field>
            <Field label="Expectativa final (pts)">
              <input class={'input num' + marca(linha.e)} inputMode="decimal" value={linha.e} placeholder="0" disabled={!editavel}
                onInput={(e) => onChange('e', (e.target as HTMLInputElement).value)} onBlur={onBlur} />
            </Field>
          </div>
        )}
        <Field label={`Feedback do período (${linha.f.length}/${FEEDBACK_MAX})`}>
          <textarea class={'textarea' + marca(linha.f)} rows={3} maxLength={FEEDBACK_MAX} value={linha.f} disabled={!editavel}
            placeholder="O que mudou desde a última medição, causas e próximos passos."
            onInput={(e) => onChange('f', (e.target as HTMLTextAreaElement).value)} onBlur={onBlur} />
        </Field>
        <span class={'small ' + (linha.estado === 'erro' ? 'med-erro' : 'faint')} role={linha.estado === 'erro' ? 'alert' : undefined}>{estado}</span>
      </div>
    </div>
  );
}

function FormReabrir({ ciclo, tribunal, unidade, hoje, onClose, onDone }: {
  ciclo: string; tribunal: string; unidade: { id: string; sigla: string; ate: string | null }; hoje: string; onClose: () => void; onDone: () => void;
}) {
  const [ate, setAte] = useState(unidade.ate && unidade.ate >= hoje ? unidade.ate : somarDias(hoje, 2));
  const [salvando, setSalvando] = useState(false);
  const gravar = async (valor: string | null) => {
    setSalvando(true);
    const { error } = await sb.rpc('reabrir_ciclo', { p_ciclo: ciclo, p_tribunal: tribunal, p_unidade: unidade.id, p_ate: valor });
    setSalvando(false);
    if (error) { toast(msgErro(error), 'error'); return; }
    toast(valor ? `Período reaberto para ${unidade.sigla} até ${dataBR(valor)}. A unidade foi avisada por e-mail.` : `Reabertura de ${unidade.sigla} cancelada.`);
    onDone();
  };
  return (
    <Modal titulo={`Reabrir para ${unidade.sigla}`} onClose={onClose}
      rodape={<>
        {unidade.ate && unidade.ate >= hoje && <Btn class="btn danger" carregando={salvando} onClick={() => gravar(null)}>Cancelar reabertura</Btn>}
        <div class="grow" />
        <button class="btn" onClick={onClose}>Fechar</button>
        <Btn class="btn primary" carregando={salvando} disabled={!ate || ate < hoje} onClick={() => gravar(ate)}>Reabrir</Btn>
      </>}>
      <p class="muted">A unidade volta a poder registrar e enviar a medição deste período até a data escolhida. Ela recebe um e-mail avisando.</p>
      <Field label="Aberto até (inclusive)"><input class="input" type="date" min={hoje} value={ate} onInput={(e) => setAte((e.target as HTMLInputElement).value)} /></Field>
    </Modal>
  );
}
