import { useMemo, useState } from 'preact/hooks';
import { useApp, useAsync } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { fimPrazo, textoPrazo, useCiclos } from '../lib/ciclos';
import { sb, msgErro } from '../lib/supabase';
import { q, invalidar } from '../lib/data';
import { dataBR, FONTE, FONTE_CURTA } from '../lib/format';
import type { CicloResumo, FonteMedicao } from '../lib/types';
import { Empty, Erro, Loading, NomeCriterio, Seg, toast } from '../components/ui';
import { Icon } from '../components/icons';
import { PainelColetaDatajud } from '../components/ColetaDatajud';
import { useColetaDatajud } from '../lib/datajud';

/** Medição do período: lista dos períodos (quinzenais ou mensais) e, para o gestor, a fonte de cada critério. */
export default function Medicao() {
  const { certame, tribunal, isGestor, isAdmin, papelAtivo, perfil } = useApp();
  const [aba, setAba] = useState<'periodos' | 'fontes'>('periodos');
  const cic = useCiclos();
  const [todos, setTodos] = useState(false);

  if (!certame || !tribunal) return <Empty icone="calendario">Selecione um certame.</Empty>;
  const soUnidade = papelAtivo === 'usuario';
  const periodicidade = certame.medicao_periodicidade === 'mensal' ? 'mensal' : 'quinzenal';

  return (
    <>
      <div class="page-head">
        <div>
          <h1>Medição do período</h1>
          <p>{soUnidade
            ? `Registro ${periodicidade} da pontuação atual, da expectativa e do feedback dos critérios da unidade ${perfil?.unidade?.sigla ?? ''}, numa só tela.`
            : `Registro ${periodicidade} da pontuação atual, da expectativa e do feedback de cada critério pelas unidades responsáveis.`}</p>
        </div>
      </div>
      {isGestor && (
        <Seg label="Seção" valor={aba} onChange={setAba} opcoes={[['periodos', 'Períodos'], ['fontes', 'Fonte dos critérios']]} />
      )}
      {aba === 'fontes' && isGestor ? <FontesCriterios /> : cic.carregando ? <Loading /> : !cic.disponivel ? (
        <div class="alert info">A medição do período ainda não está disponível neste banco de dados (migração 027 pendente).</div>
      ) : !cic.ciclos.length ? (
        <Empty icone="calendario">
          Os períodos de medição de {certame.nome} ainda não foram gerados.{' '}
          {isAdmin ? <a href="/admin/certames">Gerar em Certames</a> : 'O administrador do sistema gera os períodos em Certames.'}
        </Empty>
      ) : (
        <>
          {cic.abertos.map((c) => <CartaoAberto key={c.id} c={c} hoje={cic.hoje} soUnidade={soUnidade} />)}
          {!cic.abertos.length && (
            <div class="alert info">
              Nenhum período aberto agora.{cic.proximo ? ` Próxima medição: data de referência ${dataBR(cic.proximo.data_referencia)}, ${textoPrazo(cic.proximo, cic.hoje)}${soUnidade ? '; você receberá um e-mail na abertura.' : '.'}` : ''}
            </div>
          )}
          <div class="card flush">
            <div class="card-head" style={{ padding: '14px 16px 0' }}>
              <div class="card-titulo"><h3>Períodos de {certame.nome}</h3>
                <p>{periodicidade === 'quinzenal' ? 'Dia 15 e último dia de cada mês' : 'Último dia de cada mês'} · prazo de {certame.medicao_prazo_dias ?? 3} dia(s) para registrar</p></div>
              <div class="card-acoes"><button class="btn sm ghost" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar só os recentes' : 'Mostrar todos'}</button></div>
            </div>
            <TabelaPeriodos ciclos={cic.ciclos} hoje={cic.hoje} soUnidade={soUnidade} todos={todos} />
          </div>
        </>
      )}
    </>
  );
}

function CartaoAberto({ c, hoje, soUnidade }: { c: CicloResumo; hoje: string; soUnidade: boolean }) {
  const enviado = soUnidade && c.enviados > 0;
  return (
    <div class="card row between wrap medicao-aberta">
      <div class="stack" style={{ gap: 4 }}>
        <span class="badge accent" style={{ alignSelf: 'flex-start' }}><span class="dot" style={{ background: 'var(--good)' }} />Período aberto</span>
        <h2>Medição de {dataBR(c.data_referencia)}</h2>
        <p class="muted">{textoPrazo(c, hoje, c.reaberto_ate)}
          {soUnidade ? (enviado ? ' · medição enviada (você ainda pode corrigir até o fim do prazo)' : ' · ainda não enviada')
            : ` · ${c.enviados} de ${c.unidades} unidade(s) enviaram`}</p>
      </div>
      <a class="btn primary" href={'/medicao/' + c.id}><Icon n={soUnidade && !enviado ? 'lapis' : 'olho'} />{soUnidade ? (enviado ? 'Revisar medição' : 'Registrar medição') : 'Acompanhar'}</a>
    </div>
  );
}

function TabelaPeriodos({ ciclos, hoje, soUnidade, todos }: { ciclos: CicloResumo[]; hoje: string; soUnidade: boolean; todos: boolean }) {
  // recentes: os encerrados dos últimos 3 meses, os abertos e os 2 próximos
  const lista = useMemo(() => {
    if (todos) return ciclos;
    const futuros = ciclos.filter((c) => c.abre_em > hoje).slice(0, 2).map((c) => c.id);
    return ciclos.filter((c) => futuros.includes(c.id) || (c.abre_em <= hoje && c.data_referencia >= somarMeses(hoje, -3)));
  }, [ciclos, hoje, todos]);
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>Data de referência</th><th>Prazo para registrar</th><th>Situação</th><th>{soUnidade ? 'Envio da unidade' : 'Unidades que enviaram'}</th><th /></tr></thead>
      <tbody>{[...lista].reverse().map((c) => {
        const ab = c.abre_em <= hoje && fimPrazo(c, c.reaberto_ate) >= hoje;
        const ag = c.abre_em > hoje;
        return (
          <tr key={c.id} class={ag ? '' : 'click'} onClick={() => { if (!ag) location.href = '/medicao/' + c.id; }}>
            <td class="nowrap"><b>{dataBR(c.data_referencia)}</b></td>
            <td class="nowrap">{dataBR(c.abre_em)} a {dataBR(fimPrazo(c, c.reaberto_ate))}</td>
            <td><span class="status"><Icon n={ab ? 'relogio' : ag ? 'calendario' : 'check'} style={{ color: ab ? 'var(--good)' : 'var(--neutral)' }} />
              {ab ? (c.reaberto_ate && c.reaberto_ate > c.fecha_em ? 'Reaberto' : 'Aberto') : ag ? 'Agendado' : 'Encerrado'}</span></td>
            <td>{ag ? <span class="faint">—</span> : soUnidade
              ? (c.enviados ? <span class="badge validado"><Icon n="check" />Enviada</span> : ab ? <span class="muted">Pendente</span> : <span style={{ color: 'var(--critical)' }}>Não enviada</span>)
              : <span class="num">{c.enviados} / {c.unidades}</span>}</td>
            <td class="nowrap" style={{ textAlign: 'right' }}>{!ag && <a class="btn ghost sm" href={'/medicao/' + c.id} onClick={(e) => e.stopPropagation()}>Abrir</a>}</td>
          </tr>
        );
      })}</tbody>
    </table></div>
  );
}

const somarMeses = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
};

/** Gestor: fonte da pontuação de cada critério no tribunal. O padrão vem do certame (administrador);
 *  o gestor pode trocar para "Sistema do tribunal" nos critérios que o tribunal coleta do próprio sistema. */
function FontesCriterios() {
  const { tribunal } = useApp();
  const { res, painel, carregando, erro } = usePainel();
  const st = useAsync(async () => (tribunal
    ? q<{ criterio_id: string; fonte: 'tribunal' | null }[]>(sb.from('acompanhamentos').select('criterio_id, fonte').eq('tribunal_id', tribunal.id))
    : []), [tribunal?.id]);
  const [local, setLocal] = useState<Record<string, 'tribunal' | null>>({});
  const [filtro, setFiltro] = useState('');
  const [salvando, setSalvando] = useState<string | null>(null);
  const coleta = useColetaDatajud(tribunal?.id);

  if (erro || st.erro) return <Erro msg={erro || st.erro || ''} />;
  if (carregando || st.carregando || !res || !painel || !tribunal) return <Loading />;
  const gravado = new Map((st.data ?? []).map((a) => [a.criterio_id, a.fonte]));
  const uni = new Map(painel.unidades.map((u) => [u.id, u]));
  const linhas = [...res.criterios, ...res.subpremios.flatMap((s) => s.criterios)].map((r) => {
    const padrao = (r.criterio.fonte ?? 'manual') as FonteMedicao;
    const escolha = r.criterio.id in local ? local[r.criterio.id] : gravado.get(r.criterio.id) ?? null;
    return { r, padrao, escolha, efetiva: (escolha ?? padrao) as FonteMedicao };
  });
  const cont = { manual: 0, datajud: 0, tribunal: 0 } as Record<FonteMedicao, number>;
  for (const l of linhas) cont[l.efetiva]++;
  const f = filtro.toLowerCase();
  const visiveis = linhas.filter((l) => !f || [l.r.criterio.codigo, l.r.criterio.apelido, l.r.criterio.titulo, uni.get(l.r.unidadeCriterio ?? '')?.sigla, FONTE[l.efetiva]].join(' ').toLowerCase().includes(f));

  const mudar = async (criterioId: string, valor: 'tribunal' | null) => {
    setSalvando(criterioId);
    const { error } = await sb.from('acompanhamentos').upsert({ tribunal_id: tribunal.id, criterio_id: criterioId, fonte: valor }, { onConflict: 'tribunal_id,criterio_id' });
    setSalvando(null);
    if (error) { toast(msgErro(error), 'error'); return; }
    setLocal((l) => ({ ...l, [criterioId]: valor }));
    invalidar('painel:');
    toast('Fonte do critério atualizada.');
  };

  return (
    <>
      <div class="alert info small">
        O administrador define a fonte padrão de cada critério no certame. Aqui você pode marcar como <b>Sistema do tribunal</b> os critérios que o {tribunal.sigla} vai
        coletar automaticamente do próprio sistema (EPROC, PJe, SAGE, data warehouse). Nos critérios automáticos, a unidade não digita a pontuação:
        registra só a expectativa e o feedback. A leitura da tabela padronizada do tribunal será ligada na etapa de integração.
      </div>
      {coleta.data !== null && !coleta.carregando && <PainelColetaDatajud dados={coleta.data} />}
      <div class="row wrap">
        <input class="input sm" style={{ width: 260 }} placeholder="Filtrar critérios ou unidade" value={filtro} onInput={(e) => setFiltro((e.target as HTMLInputElement).value)} />
        <span class="badge">Manual: {cont.manual}</span><span class="badge">DataJud: {cont.datajud}</span><span class="badge">Sistema do tribunal: {cont.tribunal}</span>
      </div>
      <div class="card flush">
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Critério</th><th>Unidade</th><th>Padrão do certame</th><th>Fonte no {tribunal.sigla}</th></tr></thead>
          <tbody>{visiveis.map(({ r, padrao, escolha }) => (
            <tr key={r.criterio.id}>
              <td style={{ minWidth: 260 }}><NomeCriterio c={r.criterio} /><span class="sub">{r.criterio.titulo}</span></td>
              <td class="nowrap">{uni.get(r.unidadeCriterio ?? '')?.sigla ?? <span class="faint">—</span>}</td>
              <td class="nowrap">{FONTE_CURTA[padrao]}</td>
              <td>
                <select class="select sm" style={{ width: 'auto' }} value={escolha ?? ''} disabled={salvando === r.criterio.id}
                  aria-label={`Fonte de ${r.criterio.apelido || r.criterio.codigo}`}
                  onChange={(e) => mudar(r.criterio.id, ((e.target as HTMLSelectElement).value || null) as 'tribunal' | null)}>
                  <option value="">Padrão ({FONTE_CURTA[padrao]})</option>
                  <option value="tribunal">Sistema do tribunal</option>
                </select>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
    </>
  );
}
