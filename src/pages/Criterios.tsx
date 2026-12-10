import { useMemo, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, useAsync } from '../lib/app';
import { sb, msgErro } from '../lib/supabase';
import { invalidar, getPreenchimento } from '../lib/data';
import { usePainel } from '../lib/usePainel';
import { dataBR, dataLocalBR, mesCurto, num, SITUACAO, TEMPORALIDADE } from '../lib/format';
import { pendenciasValidacao } from '../lib/validacao';
import { rotuloPontuacao, type ResultadoCriterio } from '../lib/score';
import { Empty, Erro, Loading, NomeCriterio, ProgressCell, toast } from '../components/ui';
import { corSerie } from '../components/charts/base';
import { Icon } from '../components/icons';

export default function Criterios() {
  const { perfil, isGestor, certame, tribunal } = useApp();
  const { est, res, painel, carregando, erro, soUnidade } = usePainel();
  const { route } = useLocation();
  const [aba, setAba] = useState<'premio' | 'sub'>('premio');
  const [busca, setBusca] = useState('');
  const [eixo, setEixo] = useState('');
  const [sit, setSit] = useState('');
  const [uni, setUni] = useState('');
  // responsável escolhido direto na tabela (gestor), antes de o painel ser recarregado
  const [respLocal, setRespLocal] = useState<Record<string, string | null>>({});
  const [salvandoResp, setSalvandoResp] = useState<string | null>(null);
  // usuário ativo de cada unidade, para identificar o responsável na lista
  const usuariosUnidade = useAsync(async () => {
    if (!isGestor || !tribunal) return [] as { nome: string; unidade_id: string | null }[];
    const { data } = await sb.from('perfis').select('nome, unidade_id').eq('tribunal_id', tribunal.id).eq('papel', 'usuario').eq('status', 'ativo');
    return (data ?? []) as { nome: string; unidade_id: string | null }[];
  }, [isGestor, tribunal?.id]);
  const usuarioDa = new Map((usuariosUnidade.data ?? []).filter((u) => u.unidade_id).map((u) => [u.unidade_id as string, u.nome]));
  // situação do preenchimento: diagnóstico e plano (RPC, só sim/não) + medições do painel
  const preench = useAsync(async () => (certame && tribunal ? getPreenchimento(certame.id, tribunal.id).catch(() => []) : []), [certame?.id, tribunal?.id]);
  const preenchDe = new Map((preench.data ?? []).map((x) => [x.criterio_id, x]));
  const respDe = (r: ResultadoCriterio) => (r.criterio.id in respLocal ? respLocal[r.criterio.id] : r.unidadeCriterio);
  // validação do gestor feita nesta tela, antes de o painel ser recarregado
  const [validLocal, setValidLocal] = useState<Record<string, string | null>>({});
  const [validando, setValidando] = useState<string | null>(null);
  const validadoDe = (r: ResultadoCriterio) => (r.criterio.id in validLocal ? validLocal[r.criterio.id] : r.validadoEm);
  const comOficial = new Set((painel?.oficiais ?? []).flatMap((o) => o.criterios));
  const pendDe = (r: ResultadoCriterio) => pendenciasValidacao({
    diagnostico: !!preenchDe.get(r.criterio.id)?.diagnostico, plano: !!preenchDe.get(r.criterio.id)?.plano_acao,
    situacao: r.situacao, pontuacao: r.medicoes.length > 0 || !!r.oficial || comOficial.has(r.criterio.id),
  });
  const validar = async (r: ResultadoCriterio) => {
    if (!tribunal) return;
    setValidando(r.criterio.id);
    const { data, error } = await sb.rpc('validar_criterio', { p_tribunal: tribunal.id, p_criterio: r.criterio.id });
    setValidando(null);
    if (error) { toast(msgErro(error), 'error'); return; }
    setValidLocal((m) => ({ ...m, [r.criterio.id]: (data as string) ?? new Date().toISOString() }));
    invalidar('painel:');
    toast(`${r.criterio.codigo} validado. A unidade não pode mais alterar este critério.`);
  };

  const unidades = new Map((painel?.unidades ?? []).map((u) => [u.id, u]));
  const eixoIdx = new Map((est?.eixos ?? []).map((e, i) => [e.id, i]));

  const lista = useMemo(() => {
    if (!res) return [];
    let l: ResultadoCriterio[] = aba === 'premio' ? res.criterios : res.subpremios.flatMap((s) => s.criterios);
    // usuário de unidade: somente os itens em que a sua unidade é a responsável (o painel já vem filtrado)
    if (soUnidade) l = l.filter((r) => !!perfil?.unidade_id && r.unidadeCriterio === perfil.unidade_id);
    if (eixo) l = l.filter((r) => r.criterio.eixo_id === eixo);
    if (sit === '_validado') l = l.filter((r) => !!validadoDe(r));
    else if (sit === '_pronto') l = l.filter((r) => !validadoDe(r) && pendDe(r).length === 0);
    else if (sit) l = l.filter((r) => r.situacao === sit);
    if (uni) l = l.filter((r) => (uni === '-' ? !respDe(r) : respDe(r) === uni || r.unidadeInformacao === uni));
    const b = busca.trim().toLowerCase();
    if (b) l = l.filter((r) => [r.criterio.codigo, r.criterio.referencia, r.criterio.apelido, r.criterio.titulo, r.criterio.descricao, r.requisito?.titulo].join(' ').toLowerCase().includes(b));
    return l;
  }, [res, aba, soUnidade, eixo, sit, uni, busca, perfil?.unidade_id, respLocal, validLocal, preench.data]);

  const definirResponsavel = async (r: ResultadoCriterio, valor: string) => {
    if (!tribunal) return;
    const novo = valor || null;
    const anterior = respDe(r);
    if (novo === anterior) return;
    const id = r.criterio.id;
    setSalvandoResp(id);
    setRespLocal((m) => ({ ...m, [id]: novo }));
    const { error } = await sb.from('acompanhamentos')
      .upsert({ tribunal_id: tribunal.id, criterio_id: id, unidade_criterio_id: novo }, { onConflict: 'tribunal_id,criterio_id' });
    setSalvandoResp(null);
    if (error) { setRespLocal((m) => ({ ...m, [id]: anterior })); toast(msgErro(error), 'error'); return; }
    invalidar('painel:');
    const sigla = novo ? unidades.get(novo)?.sigla : null;
    toast(sigla ? `${r.criterio.codigo}: responsável agora é ${sigla}.` : `${r.criterio.codigo}: responsável removido.`);
  };

  if (erro) return <Erro msg={erro} />;
  if (carregando || !res || !est) return <Loading />;
  const sub = new Map(est.subpremios.map((s) => [s.id, s.nome]));

  return (
    <>
      <div class="page-head">
        <div>
          <h1>{isGestor ? 'Critérios' : 'Meus critérios'}</h1>
          <p>{certame?.nome} · clique em um critério para ver o painel completo, registrar medições e o plano de ação{isGestor ? '; escolha a unidade responsável direto na coluna “Responsável”' : ''}</p>
        </div>
      </div>

      <div class="tabs" role="tablist">
        <button role="tab" aria-selected={aba === 'premio'} onClick={() => setAba('premio')}>Prêmio CNJ de Qualidade ({res.criterios.length})</button>
        <button role="tab" aria-selected={aba === 'sub'} onClick={() => setAba('sub')}>Sub-prêmios ({res.subpremios.reduce((a, s) => a + s.criterios.length, 0)})</button>
      </div>

      <div class="row wrap">
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 340 }}>
          <Icon n="busca" style={{ position: 'absolute', left: 11, top: 8, width: 15, color: 'var(--text-3)' }} />
          <input class="input sm" style={{ paddingLeft: 32 }} placeholder="Buscar por ID, artigo ou título" value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} aria-label="Buscar" />
        </div>
        <select class="select sm" style={{ width: 'auto' }} value={eixo} onChange={(e) => setEixo((e.target as HTMLSelectElement).value)} aria-label="Eixo">
          <option value="">Todos os eixos</option>
          {est.eixos.map((e) => <option value={e.id}>{e.nome}</option>)}
        </select>
        <select class="select sm" style={{ width: 'auto' }} value={sit} onChange={(e) => setSit((e.target as HTMLSelectElement).value)} aria-label="Situação">
          <option value="">Todas as situações</option>
          {Object.entries(SITUACAO).map(([k, v]) => <option value={k}>{v}</option>)}
          <option value="_validado">Validados pelo gestor</option>
          <option value="_pronto">Prontos para validar</option>
        </select>
        {!soUnidade && <select class="select sm" style={{ width: 'auto' }} value={uni} onChange={(e) => setUni((e.target as HTMLSelectElement).value)} aria-label="Unidade">
          <option value="">Todas as unidades</option>
          <option value="-">Sem unidade responsável</option>
          {[...unidades.values()].map((u) => <option value={u.id}>{u.sigla}</option>)}
        </select>}
        <span class="small muted">{lista.length} critério(s)</span>
      </div>

      <div class="card flush">
        {lista.length ? (
          <div class="table-wrap"><table class="t">
            <thead><tr>
              <th>Critério</th><th>Eixo</th><th>Responsável</th><th>Situação</th><th>Alcance</th>
              <th class="n">Atual</th><th class="n">Expectativa</th><th>Última</th>
            </tr></thead>
            <tbody>
              {lista.map((r) => {
                const ei = r.criterio.eixo_id ? eixoIdx.get(r.criterio.eixo_id) ?? -1 : -1;
                return (
                  <tr class="click" key={r.criterio.id} onClick={() => route('/criterios/' + r.criterio.id)}>
                    <td style={{ minWidth: 180 }}>
                      <NomeCriterio c={r.criterio} />
                      {r.criterio.subpremio_id && <span class="badge" style={{ marginLeft: 6 }}>{sub.get(r.criterio.subpremio_id)}</span>}
                      <span class="sub">{r.criterio.titulo}</span>
                      {r.criterio.referencia && <span class="sub faint">{r.criterio.referencia}{r.requisito && r.requisito.titulo !== r.criterio.titulo ? ` · ${r.requisito.titulo}` : ''}</span>}
                      <span class="sub faint">{r.foraDaBase ? 'fora da base · ' : ''}{TEMPORALIDADE[r.criterio.temporalidade]} · {r.criterio.unidade_medida} · {r.criterio.preenchimento === 'importacao' ? 'importação' : 'manual'}</span>
                    </td>
                    <td class="nowrap"><span class="status"><i style={{ width: 8, height: 8, borderRadius: 2, background: ei >= 0 ? corSerie(ei) : 'var(--neutral)' }} />{ei >= 0 ? est.eixos[ei].nome : '—'}</span></td>
                    {isGestor ? (
                      <td class="nowrap" onClick={(e) => e.stopPropagation()}>
                        <select class={'select sm resp-select' + (respDe(r) ? '' : ' vazio')} value={respDe(r) ?? ''}
                          disabled={salvandoResp === r.criterio.id} aria-busy={salvandoResp === r.criterio.id}
                          aria-label={`Unidade responsável por ${r.criterio.codigo}`}
                          title={(() => { const u = respDe(r) ? unidades.get(respDe(r) as string) : null; return u ? `${u.nome}${usuarioDa.get(u.id) ? ` — ${usuarioDa.get(u.id)}` : ' — sem usuário cadastrado'}` : 'Escolha a unidade responsável'; })()}
                          onChange={(e) => definirResponsavel(r, (e.target as HTMLSelectElement).value)}>
                          <option value="">definir…</option>
                          {[...unidades.values()].map((u) => <option value={u.id}>{u.sigla}{usuarioDa.get(u.id) ? ` · ${usuarioDa.get(u.id)}` : ''}</option>)}
                        </select>
                      </td>
                    ) : (
                      <td class="nowrap">{respDe(r) ? unidades.get(respDe(r) as string)?.sigla ?? '—' : <span class="faint">definir</span>}</td>
                    )}
                    <td title={`Situação: ${SITUACAO[r.situacao]}${validadoDe(r) ? ` · validado em ${dataLocalBR(validadoDe(r))}` : ''}`}>
                      <Preenchimento itens={[
                        ['Diagnóstico', !!preenchDe.get(r.criterio.id)?.diagnostico],
                        ['Plano de Ação', !!preenchDe.get(r.criterio.id)?.plano_acao],
                        ['Pontuação Atual', r.medicoes.length > 0 || !!r.oficial],
                        ['Expectativa Final', r.medicoes.some((m) => m.expectativa_final != null)],
                        ['Validado', !!validadoDe(r), validadoDe(r) ? dataLocalBR(validadoDe(r)) : undefined],
                      ]} />
                      {isGestor && !validadoDe(r) && (() => {
                        const falta = pendDe(r);
                        return (
                          <button type="button" class="btn sm validar" disabled={falta.length > 0 || validando === r.criterio.id}
                            aria-busy={validando === r.criterio.id}
                            title={falta.length ? `Para validar, falta: ${falta.join(', ')}` : 'Validar o trabalho feito neste critério'}
                            aria-label={`Validar ${r.criterio.codigo}${falta.length ? ` (falta: ${falta.join(', ')})` : ''}`}
                            onClick={(e) => { e.stopPropagation(); validar(r); }}>
                            <Icon n="check" />Validar
                          </button>
                        );
                      })()}
                    </td>
                    <td><ProgressCell valor={r.oficial?.conjunto ? r.oficial.linhaPontuacao : r.atual} max={r.oficial?.conjunto ? r.oficial.linhaMaximo : r.max} cor={ei >= 0 ? corSerie(ei) : undefined} /></td>
                    <td class="n num nowrap">{(() => { const rot = rotuloPontuacao(r, num); return <>{rot.valor}{rot.sub && <span class="sub">{rot.sub}</span>}</>; })()}</td>
                    <td class="n num">{r.oficial ? <span class="badge">final CNJ</span> : num(r.expectativa)}{r.meta != null && <span class="sub">meta {num(r.meta)}</span>}</td>
                    <td class="nowrap small muted">{r.ultima ? mesCurto(r.ultima, true) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : (
          <Empty icone="lista">
            {soUnidade && !busca && !eixo && !sit ? 'Nenhum critério atribuído à sua unidade. O gestor do Prêmio define as unidades responsáveis em cada critério.' : 'Nenhum critério encontrado com esses filtros.'}
          </Empty>
        )}
      </div>
      <p class="small faint">Período do certame: {certame ? `${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}` : '—'}</p>
    </>
  );
}

/** Itens do acompanhamento já preenchidos (✅) ou pendentes (círculo vazio), em letra pequena. */
function Preenchimento({ itens }: { itens: [string, boolean, string?][] }) {
  return (
    <ul class="preench" aria-label="Preenchimento do acompanhamento">
      {itens.map(([rotulo, ok, detalhe]) => (
        <li class={ok ? 'ok' : ''} key={rotulo}>
          <span class="preench-ic" role="img" aria-label={ok ? 'preenchido' : 'pendente'}>{ok ? '✅' : ''}</span>{rotulo}
          {detalhe && <span class="preench-det">{detalhe}</span>}
        </li>
      ))}
    </ul>
  );
}
