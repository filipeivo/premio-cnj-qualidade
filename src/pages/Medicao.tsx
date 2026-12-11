import { AjudaPagina, BotaoAjuda } from '../components/Ajuda';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { useApp, useAsync } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { fimPrazo, textoPrazo, useCiclos } from '../lib/ciclos';
import { sb, msgErro } from '../lib/supabase';
import { q, invalidar } from '../lib/data';
import { dataBR, dataHoraBR, FONTE, FONTE_CURTA } from '../lib/format';
import { datasMedicao, descreverRegra, DIAS_SEMANA, DIAS_SEMANA_CURTO, regraDaConfig, sobreposicoes, ULTIMA_SEMANA, ULTIMO_DIA, validarRegra,
  type Periodicidade, type RegraDatas, type RegraMedicao } from '../lib/regraMedicao';
import type { Certame, CicloResumo, FonteMedicao, MedicaoConfig } from '../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, NomeCriterio, Seg, toast } from '../components/ui';
import { Icon } from '../components/icons';
import { ArteCabecalho } from '../components/ArteCabecalho';
import { IntegracaoTribunal } from './MedicaoIntegracao';

/** Medição do período: lista dos períodos (quinzenais ou mensais) e, para o gestor, a fonte de cada critério. */
export default function Medicao() {
  const { certame, tribunal, isGestor, papelAtivo, perfil } = useApp();
  const [aba, setAba] = useState<'periodos' | 'fontes' | 'integracao'>('periodos');
  const cic = useCiclos();
  const [todos, setTodos] = useState(false);
  const [configurar, setConfigurar] = useState(false);

  if (!certame || !tribunal) return <Empty icone="calendario">Selecione um certame.</Empty>;
  const soUnidade = papelAtivo === 'usuario';
  const cfg = cic.config;
  const periodicidade = cfg?.periodicidade === 'mensal' ? 'mensal' : 'quinzenal';
  const recarregar = () => { invalidar('painel:'); cic.recarregar(); };

  return (
    <>
      <div class="page-head com-arte">
        <ArteCabecalho nome="medicao" />
        <div>
          <h1>Medição do período</h1>
          <p>{soUnidade
            ? `Registro ${periodicidade} da pontuação atual, da expectativa e do feedback dos critérios da unidade ${perfil?.unidade?.sigla ?? ''}, numa só tela.`
            : `Registro ${periodicidade} da pontuação atual, da expectativa e do feedback de cada critério pelas unidades responsáveis.`}</p>
          <AjudaPagina id="pagina.medicao" />
        </div>
      </div>
      {isGestor && (
        <Seg label="Seção" valor={aba} onChange={setAba} opcoes={[['periodos', 'Períodos'], ['fontes', 'Fonte dos critérios'], ['integracao', 'Integração com o tribunal']]} />
      )}
      {aba === 'fontes' && isGestor ? <FontesCriterios /> : aba === 'integracao' && isGestor ? <IntegracaoTribunal /> : cic.carregando ? <Loading /> : !cic.disponivel ? (
        <div class="alert info">A medição do período ainda não está disponível neste banco de dados (migração 028 pendente).</div>
      ) : (
        <>
          {isGestor && !soUnidade && (
            <div class="card row between wrap">
              <div>
                <span class="campo-rotulo">Medição do período no {tribunal.sigla} · definida pelo gestor do Prêmio<BotaoAjuda id="medicao.config" /></span>
                {cfg ? (
                  <p style={{ margin: 0 }}><b>{cfg.periodicidade === 'quinzenal' ? 'Quinzenal' : 'Mensal'}</b>
                    {' '}({descreverConfig(cfg)}) · prazo de <b>{cfg.prazo_dias} dia(s)</b> · a partir de <b>{dataBR(cfg.inicio)}</b>
                    <span class="sub faint">Atualizado em {dataHoraBR(cfg.atualizado_em)}{cfg.atualizado_por_nome ? ` por ${cfg.atualizado_por_nome}` : ''}</span></p>
                ) : <p class="muted" style={{ margin: 0 }}>Ainda não configurada: defina a periodicidade, a regra da data (dia fixo do mês ou dia da semana), o prazo e o início.</p>}
              </div>
              <button class={'btn' + (cfg ? '' : ' primary')} onClick={() => setConfigurar(true)}><Icon n="engrenagem" />{cfg ? 'Alterar' : 'Configurar medição'}</button>
            </div>
          )}
          {!cic.ciclos.length ? (
            <Empty icone="calendario">
              {isGestor && !soUnidade ? 'Nenhum período gerado. Configure a medição para gerar os períodos.' : 'O gestor do Prêmio do tribunal ainda não definiu os períodos de medição.'}
            </Empty>
          ) : <>
          {cic.abertos.map((c) => <CartaoAberto key={c.id} c={c} hoje={cic.hoje} soUnidade={soUnidade} />)}
          {!cic.abertos.length && (
            <div class="alert info">
              Nenhum período aberto agora.{cic.proximo ? ` Próxima medição: data de referência ${dataBR(cic.proximo.data_referencia)}, ${textoPrazo(cic.proximo, cic.hoje)}${soUnidade ? '; você receberá um e-mail na abertura.' : '.'}` : ''}
            </div>
          )}
          <div class="card flush">
            <div class="card-head" style={{ padding: '14px 16px 0' }}>
              <div class="card-titulo"><h3>Períodos de {certame.nome}<BotaoAjuda id="medicao.periodos" /></h3>
                <p>{cfg ? `${descreverConfig(cfg)} · prazo de ${cfg.prazo_dias} dia(s) para registrar` : ''}</p></div>
              <div class="card-acoes"><button class="btn sm ghost" onClick={() => setTodos(!todos)}>{todos ? 'Mostrar só os recentes' : 'Mostrar todos'}</button></div>
            </div>
            <TabelaPeriodos ciclos={cic.ciclos} hoje={cic.hoje} soUnidade={soUnidade} todos={todos} gestor={isGestor && !soUnidade} onChange={recarregar} />
          </div>
          </>}
        </>
      )}
      {configurar && <FormConfig certame={certame} tribunalId={tribunal.id} sigla={tribunal.sigla} cfg={cfg} hoje={cic.hoje}
        onClose={() => setConfigurar(false)} onSaved={() => { setConfigurar(false); recarregar(); }} />}
    </>
  );
}

/** "Quinzenal · 1ª e 3ª quarta-feira de cada mês". */
const descreverConfig = (c: MedicaoConfig) => descreverRegra(regraDaConfig(c));

const SEMANAS = [1, 2, 3, 4, ULTIMA_SEMANA];
const DIAS_MES = [...Array.from({ length: 30 }, (_, i) => i + 1), ULTIMO_DIA];
const diaSemanaCurto = (iso: string) => DIAS_SEMANA_CURTO[new Date(iso + 'T12:00:00Z').getUTCDay()];
const maiorData = (...d: string[]) => d.filter(Boolean).sort().pop() ?? '';

function SelDia({ valor, onChange, rotulo }: { valor: number; onChange: (v: number) => void; rotulo: string }) {
  return (
    <select class="select" aria-label={rotulo} value={valor} onChange={(e) => onChange(Number((e.target as HTMLSelectElement).value))}>
      {DIAS_MES.map((d) => <option value={d}>{d >= ULTIMO_DIA ? 'Último dia do mês' : `Dia ${d}`}</option>)}
    </select>
  );
}
/** "1ª quarta-feira do mês" … "Última quarta-feira do mês". */
function SelSemana({ valor, onChange, rotulo, diaSemana }: { valor: number; onChange: (v: number) => void; rotulo: string; diaSemana: number }) {
  return (
    <select class="select" aria-label={rotulo} value={valor} onChange={(e) => onChange(Number((e.target as HTMLSelectElement).value))}>
      {SEMANAS.map((s) => <option value={s}>{s === ULTIMA_SEMANA ? 'Última' : `${s}ª`} {DIAS_SEMANA[diaSemana]} do mês</option>)}
    </select>
  );
}
/** Rótulo + controle sem <label> em volta (o <label> acionaria o 1º botão do Seg ao clicar no texto). */
const Grupo = ({ rotulo, dica, ajuda, children }: { rotulo: string; dica?: string; ajuda?: string; children: ComponentChildren }) => (
  <div class="field"><span>{rotulo}{ajuda && <BotaoAjuda id={ajuda} rotulo={rotulo} />}</span><div>{children}</div>{dica && <small>{dica}</small>}</div>
);

/** Gestor define a periodicidade (mensal ou quinzenal), a regra da data (dia fixo do mês ou dia da semana), o prazo e o início;
 *  os períodos futuros sem medição são gerados de novo. A prévia usa a mesma regra do banco (lib/regraMedicao). */
function FormConfig({ certame, tribunalId, sigla, cfg, hoje, onClose, onSaved }: {
  certame: Certame; tribunalId: string; sigla: string; cfg: MedicaoConfig | null; hoje: string; onClose: () => void; onSaved: () => void;
}) {
  const atual = cfg ? regraDaConfig(cfg) : null;
  const mensalAtual = atual?.periodicidade === 'mensal';
  const [per, setPer] = useState<Periodicidade>(atual?.periodicidade ?? 'quinzenal');
  const [regra, setRegra] = useState<RegraMedicao>(atual?.regra ?? 'dia_fixo');
  // escolhas guardadas por periodicidade: alternar mensal ↔ quinzenal não perde o que foi escolhido
  const [diaMensal, setDiaMensal] = useState(mensalAtual && atual?.dias?.length ? atual.dias[0] : ULTIMO_DIA);
  const [diasQuinz, setDiasQuinz] = useState<number[]>(!mensalAtual && atual?.dias?.length === 2 ? atual.dias : [15, ULTIMO_DIA]);
  const [semanaMensal, setSemanaMensal] = useState(mensalAtual && atual?.semanas?.length ? atual.semanas[0] : 1);
  const [semanasQuinz, setSemanasQuinz] = useState<number[]>(!mensalAtual && atual?.semanas?.length === 2 ? atual.semanas : [1, 3]);
  const [diaSemana, setDiaSemana] = useState(atual?.dia_semana ?? 3);
  const [prazo, setPrazo] = useState(String(cfg?.prazo_dias ?? 3));
  const [inicio, setInicio] = useState(cfg?.inicio ?? (maiorData(hoje, certame.data_inicio) > certame.data_fim ? certame.data_inicio : maiorData(hoje, certame.data_inicio)));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const ordem = (v: number[]) => [...v].sort((a, b) => a - b);
  const r: RegraDatas = regra === 'dia_fixo'
    ? { periodicidade: per, regra, dias: per === 'mensal' ? [diaMensal] : ordem(diasQuinz), semanas: null, dia_semana: null }
    : { periodicidade: per, regra, dias: null, semanas: per === 'mensal' ? [semanaMensal] : ordem(semanasQuinz), dia_semana: diaSemana };
  const erroRegra = validarRegra(r);
  const p = Number(prazo);
  const desde = maiorData(inicio, certame.data_inicio, hoje);
  const datas = useMemo(() => (erroRegra || !inicio ? [] : datasMedicao(r, desde, certame.data_fim)), [JSON.stringify(r), desde, certame.data_fim, erroRegra, inicio]);
  const sobre = Number.isInteger(p) && p >= 1 ? sobreposicoes(datas, p) : [];

  const salvar = async () => {
    setErro('');
    if (!Number.isInteger(p) || p < 1 || p > 15) { setErro('O prazo vai de 1 a 15 dias.'); return; }
    if (!inicio) { setErro('Informe a partir de quando valem as medições.'); return; }
    if (erroRegra) { setErro(erroRegra); return; }
    setSalvando(true);
    const { data, error } = await sb.rpc('configurar_medicao', {
      p_certame: certame.id, p_tribunal: tribunalId, p_periodicidade: per, p_prazo: p, p_inicio: inicio,
      p_regra: r.regra, p_dias: r.dias, p_semanas: r.semanas, p_dia_semana: r.dia_semana,
    });
    setSalvando(false);
    if (error) {
      setErro(error.code === 'PGRST202' ? 'Estas opções de data ainda não estão disponíveis neste banco de dados (migração 033 pendente).' : msgErro(error));
      return;
    }
    toast(`Medição configurada: ${data} período(s) gerado(s).`);
    onSaved();
  };

  const MOSTRAR = 8;
  return (
    <Modal titulo={`Medição do período · ${sigla}`} onClose={onClose} largo
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} disabled={!!erroRegra} onClick={salvar}>Salvar e gerar períodos</Btn></>}>
      <div class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g2">
          <Grupo rotulo="Periodicidade" ajuda="medicao.periodicidade" dica={per === 'mensal' ? 'Uma medição por mês.' : 'Duas medições por mês.'}>
            <Seg label="Periodicidade" valor={per} onChange={setPer} opcoes={[['mensal', 'Mensal'], ['quinzenal', 'Quinzenal']]} />
          </Grupo>
          <Grupo rotulo="Data de referência" ajuda="medicao.dataReferencia" dica={regra === 'dia_fixo' ? 'Sempre no mesmo dia do mês (ex.: dia 10, último dia).' : 'Sempre no mesmo dia da semana (ex.: 1ª quarta-feira).'}>
            <Seg label="Data de referência" valor={regra} onChange={setRegra} opcoes={[['dia_fixo', 'Dia fixo do mês'], ['dia_semana', 'Dia da semana']]} />
          </Grupo>
        </div>

        {regra === 'dia_fixo' ? (
          per === 'mensal' ? (
            <div class="grid g2">
              <Field label="Dia do mês" dica="Nos meses mais curtos, dias 29 a 31 viram o último dia do mês."><SelDia rotulo="Dia do mês" valor={diaMensal} onChange={setDiaMensal} /></Field>
            </div>
          ) : (
            <div class="grid g2">
              <Field label="1ª medição do mês"><SelDia rotulo="Dia da 1ª medição do mês" valor={diasQuinz[0]} onChange={(v) => setDiasQuinz([v, diasQuinz[1]])} /></Field>
              <Field label="2ª medição do mês" dica="Pelo menos 7 dias depois da 1ª."><SelDia rotulo="Dia da 2ª medição do mês" valor={diasQuinz[1]} onChange={(v) => setDiasQuinz([diasQuinz[0], v])} /></Field>
            </div>
          )
        ) : (
          <div class="grid g2">
            <Field label="Dia da semana">
              <select class="select" value={diaSemana} onChange={(e) => setDiaSemana(Number((e.target as HTMLSelectElement).value))}>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => <option value={d}>{DIAS_SEMANA[d][0].toUpperCase() + DIAS_SEMANA[d].slice(1)}</option>)}
              </select>
            </Field>
            {per === 'mensal' ? (
              <Field label="Medição no mês"><SelSemana rotulo="Medição no mês" diaSemana={diaSemana} valor={semanaMensal} onChange={setSemanaMensal} /></Field>
            ) : (
              <div class="span2 grid g2">
                <Field label="1ª medição do mês"><SelSemana rotulo="1ª medição do mês" diaSemana={diaSemana} valor={semanasQuinz[0]} onChange={(v) => setSemanasQuinz([v, semanasQuinz[1]])} /></Field>
                <Field label="2ª medição do mês"><SelSemana rotulo="2ª medição do mês" diaSemana={diaSemana} valor={semanasQuinz[1]} onChange={(v) => setSemanasQuinz([semanasQuinz[0], v])} /></Field>
              </div>
            )}
          </div>
        )}

        <div class="grid g2">
          <Field label="Prazo para registrar (dias)" ajuda="medicao.prazo" dica="Contados a partir da data de referência, que é o 1º dia do prazo.">
            <input class="input" type="number" min={1} max={15} value={prazo} onInput={(e) => setPrazo((e.target as HTMLInputElement).value)} />
          </Field>
          <Field label="Medições a partir de" ajuda="medicao.inicio" dica={`Dentro do certame (${dataBR(certame.data_inicio)} a ${dataBR(certame.data_fim)}). A primeira medição é a primeira data da regra a partir deste dia.`}>
            <input class="input" type="date" min={certame.data_inicio} max={certame.data_fim} value={inicio} onInput={(e) => setInicio((e.target as HTMLInputElement).value)} />
          </Field>
        </div>

        {erroRegra ? <div class="alert error" role="alert">{erroRegra}</div> : (
          <div class="alert info stack" style={{ gap: 6 }} aria-live="polite">
            <span><b>{per === 'mensal' ? 'Mensal' : 'Quinzenal'}</b> · {descreverRegra(r)}</span>
            {datas.length ? <>
              <span>Primeira medição em <b>{diaSemanaCurto(datas[0])} {dataBR(datas[0])}</b> · <b>{datas.length}</b> período(s) até {dataBR(certame.data_fim)}</span>
              <span class="row wrap" style={{ gap: 6 }}>
                {datas.slice(0, MOSTRAR).map((d) => <span class="badge num">{diaSemanaCurto(d)} {dataBR(d)}</span>)}
                {datas.length > MOSTRAR && <span class="muted small">e mais {datas.length - MOSTRAR}</span>}
              </span>
            </> : <span class="muted">Nenhuma data da regra entre {dataBR(desde)} e o fim do certame ({dataBR(certame.data_fim)}).</span>}
          </div>
        )}
        {!erroRegra && sobre.length > 0 && (
          <div class="alert small" role="status"><Icon n="alerta" width={16} height={16} style={{ color: 'var(--warning)', verticalAlign: '-3px', marginRight: 6 }} />
            Com prazo de {p} dia(s), o período de {dataBR(sobre[0][0])} ainda estará aberto quando o de {dataBR(sobre[0][1])} abrir
            {sobre.length > 1 ? ` (${sobre.length} vezes no certame)` : ''}. Reduza o prazo se as unidades não devem ter dois períodos abertos ao mesmo tempo.
          </div>
        )}
        <p class="small muted">Ao salvar, os períodos futuros que ainda não têm medição são gerados de novo até o fim do certame. Períodos já abertos ou com medição são mantidos.
          Em cada abertura, as unidades recebem um e-mail com o link da medição.</p>
      </div>
    </Modal>
  );
}

function CartaoAberto({ c, hoje, soUnidade }: { c: CicloResumo; hoje: string; soUnidade: boolean }) {
  const enviado = soUnidade && c.enviados > 0;
  return (
    <div class="card row between wrap medicao-aberta">
      <div class="stack" style={{ gap: 4 }}>
        <span class="row" style={{ gap: 0 }}><span class="badge accent" style={{ alignSelf: 'flex-start' }}><span class="dot" style={{ background: 'var(--good)' }} />Período aberto</span><BotaoAjuda id="medicao.aberto" /></span>
        <h2>Medição de {dataBR(c.data_referencia)}</h2>
        <p class="muted">{textoPrazo(c, hoje, c.reaberto_ate)}
          {soUnidade ? (enviado ? ' · medição enviada (você ainda pode corrigir até o fim do prazo)' : ' · ainda não enviada')
            : ` · ${c.enviados} de ${c.unidades} unidade(s) enviaram`}</p>
      </div>
      <a class="btn primary" href={'/medicao/' + c.id}><Icon n={soUnidade && !enviado ? 'lapis' : 'olho'} />{soUnidade ? (enviado ? 'Revisar medição' : 'Registrar medição') : 'Acompanhar'}</a>
    </div>
  );
}

function TabelaPeriodos({ ciclos, hoje, soUnidade, todos, gestor, onChange }: {
  ciclos: CicloResumo[]; hoje: string; soUnidade: boolean; todos: boolean; gestor: boolean; onChange: () => void;
}) {
  const [editar, setEditar] = useState<CicloResumo | null>(null);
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
            <td class="nowrap" style={{ textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
              {!ag && <a class="btn ghost sm" href={'/medicao/' + c.id}>Abrir</a>}
              {gestor && fimPrazo(c, c.reaberto_ate) >= hoje && <button class="btn ghost sm icon" aria-label={`Alterar prazo de ${dataBR(c.data_referencia)}`} onClick={() => setEditar(c)}><Icon n="lapis" /></button>}
            </td>
          </tr>
        );
      })}</tbody>
    </table>
    {editar && <FormPrazo c={editar} hoje={hoje} onClose={() => setEditar(null)} onSaved={() => { setEditar(null); onChange(); }} />}
    </div>
  );
}

/** Gestor ajusta o prazo de um período (ex.: feriado) ou exclui um período ainda sem medição. */
function FormPrazo({ c, hoje, onClose, onSaved }: { c: CicloResumo; hoje: string; onClose: () => void; onSaved: () => void }) {
  const [abre, setAbre] = useState(c.abre_em);
  const [fecha, setFecha] = useState(c.fecha_em);
  const [salvando, setSalvando] = useState(false);
  const iniciado = c.abre_em <= hoje;
  const salvar = async () => {
    if (!abre || !fecha || fecha < abre) { toast('O fim do prazo não pode ser antes da abertura.', 'error'); return; }
    setSalvando(true);
    const { error } = await sb.from('ciclos_medicao').update({ abre_em: abre, fecha_em: fecha }).eq('id', c.id);
    setSalvando(false);
    if (error) toast(msgErro(error), 'error'); else { toast('Prazo atualizado.'); onSaved(); }
  };
  const excluir = async () => {
    if (!confirm(`Excluir o período de ${dataBR(c.data_referencia)}?`)) return;
    setSalvando(true);
    const { error } = await sb.from('ciclos_medicao').delete().eq('id', c.id);
    setSalvando(false);
    if (error) toast(msgErro(error), 'error'); else { toast('Período excluído.'); onSaved(); }
  };
  return (
    <Modal titulo={`Período de ${dataBR(c.data_referencia)}`} onClose={onClose}
      rodape={<>
        {!iniciado && !c.medicoes && <Btn class="btn danger" carregando={salvando} onClick={excluir}>Excluir período</Btn>}
        <div class="grow" />
        <button class="btn" onClick={onClose}>Cancelar</button>
        <Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn>
      </>}>
      <div class="grid g2">
        <Field label="Abre em" ajuda="medicao.prazoPeriodo"><input class="input" type="date" value={abre} disabled={iniciado} onInput={(e) => setAbre((e.target as HTMLInputElement).value)} /></Field>
        <Field label="Fecha em (inclusive)"><input class="input" type="date" min={abre} value={fecha} onInput={(e) => setFecha((e.target as HTMLInputElement).value)} /></Field>
      </div>
      <p class="small muted">Para reabrir só para uma unidade depois do fim do prazo, use “Reabrir” na tela do período.</p>
    </Modal>
  );
}

const somarMeses = (iso: string, n: number) => {
  const d = new Date(iso + 'T12:00:00');
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
};

/** Gestor: fonte da pontuação de cada critério no tribunal. O padrão vem do certame (administrador);
 *  o gestor pode trocar para qualquer fonte. Escolher a fonte padrão grava "sem alteração" (segue o administrador). */
function FontesCriterios() {
  const { tribunal } = useApp();
  const { res, painel, carregando, erro } = usePainel();
  const st = useAsync(async () => (tribunal
    ? q<{ criterio_id: string; fonte: FonteMedicao | null }[]>(sb.from('acompanhamentos').select('criterio_id, fonte').eq('tribunal_id', tribunal.id))
    : []), [tribunal?.id]);
  const [local, setLocal] = useState<Record<string, FonteMedicao | null>>({});
  const [filtro, setFiltro] = useState('');
  const [salvando, setSalvando] = useState<string | null>(null);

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

  const mudar = async (criterioId: string, valor: FonteMedicao | null) => {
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
        <BotaoAjuda id="medicao.fontes" /> O administrador define a fonte padrão de cada critério no certame; aqui você pode alterá-la para o {tribunal.sigla}: <b>Manual</b> (a unidade informa),
        <b>DataJud</b> ou <b>Sistema do tribunal</b> (EPROC, PJe, SAJ, data warehouse). Nos critérios automáticos, a unidade não digita o valor atual:
        registra só a expectativa e o feedback. A leitura da tabela padronizada do tribunal será ligada na etapa de integração.
      </div>
      <div class="row wrap">
        <input class="input sm" style={{ width: 260 }} placeholder="Filtrar critérios ou unidade" value={filtro} onInput={(e) => setFiltro((e.target as HTMLInputElement).value)} />
        <span class="badge">Manual: {cont.manual}</span><span class="badge">DataJud: {cont.datajud}</span><span class="badge">Sistema do tribunal: {cont.tribunal}</span>
      </div>
      <div class="card flush">
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Critério</th><th>Unidade</th><th>Padrão do administrador</th><th>Fonte no {tribunal.sigla}</th></tr></thead>
          <tbody>{visiveis.map(({ r, padrao, escolha, efetiva }) => (
            <tr key={r.criterio.id}>
              <td style={{ minWidth: 260 }}><NomeCriterio c={r.criterio} /><span class="sub">{r.criterio.titulo}</span></td>
              <td class="nowrap">{uni.get(r.unidadeCriterio ?? '')?.sigla ?? <span class="faint">—</span>}</td>
              <td class="nowrap">{FONTE_CURTA[padrao]}</td>
              <td>
                <select class="select sm" style={{ width: 'auto' }} value={efetiva} disabled={salvando === r.criterio.id}
                  aria-label={`Fonte de ${r.criterio.apelido || r.criterio.codigo}`}
                  onChange={(e) => { const v = (e.target as HTMLSelectElement).value as FonteMedicao; mudar(r.criterio.id, v === padrao ? null : v); }}>
                  {(Object.keys(FONTE_CURTA) as FonteMedicao[]).map((k) => <option value={k}>{FONTE_CURTA[k]}{k === padrao ? ' (padrão)' : ''}</option>)}
                </select>
                {escolha && escolha !== padrao && <span class="sub" style={{ color: 'var(--warning-text, var(--text-2))' }}>alterado pelo gestor</span>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
    </>
  );
}
