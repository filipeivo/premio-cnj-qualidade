import { AjudaPagina, BotaoAjuda } from '../components/Ajuda';
import { useState } from 'preact/hooks';
import { useApp, useAsync } from '../lib/app';
import { sb, msgErro, enviarConvite } from '../lib/supabase';
import { q, invalidar } from '../lib/data';
import type { Convite, Perfil, Unidade, UnidadeResponsavel } from '../lib/types';
import { dataBR, hojeISO, somarDias } from '../lib/format';
import { Btn, Empty, Erro, Field, Loading, Modal, toast } from '../components/ui';
import { Icon } from '../components/icons';
import { ArteCabecalho } from '../components/ArteCabecalho';

/** Responsável vigente numa data, a partir do histórico (o de início mais recente que cobre a data). */
export function responsavelVigente(hist: UnidadeResponsavel[] | undefined, data = hojeISO()) {
  return (hist ?? [])
    .filter((r) => (!r.inicio || r.inicio <= data) && (!r.fim || r.fim >= data))
    .sort((a, b) => (b.inicio ?? '').localeCompare(a.inicio ?? ''))[0] ?? null;
}
const ordenar = (h: UnidadeResponsavel[]) =>
  [...h].sort((a, b) => (b.inicio ?? '0000').localeCompare(a.inicio ?? '0000') || (b.created_at ?? '').localeCompare(a.created_at ?? ''));

export default function Unidades() {
  const { tribunal, isGestor } = useApp();
  const st = useAsync(async () => {
    if (!tribunal) return null;
    const [unidades, perfis, convites] = await Promise.all([
      q<Unidade[]>(sb.from('unidades').select('*, unidade_responsaveis(*)').eq('tribunal_id', tribunal.id).order('sigla')),
      q<Perfil[]>(sb.from('perfis').select('*').eq('tribunal_id', tribunal.id)),
      q<Convite[]>(sb.from('convites').select('*').eq('tribunal_id', tribunal.id).is('usado_em', null)),
    ]);
    return { unidades, perfis, convites };
  }, [tribunal?.id]);
  const [edit, setEdit] = useState<Partial<Unidade> | null>(null);
  const [convidar, setConvidar] = useState<Unidade | null>(null);

  if (!isGestor) return <Empty icone="cadeado">Área restrita ao gestor do Prêmio.</Empty>;
  if (st.erro) return <Erro msg={st.erro} />;
  if (st.carregando || !st.data || !tribunal) return <Loading />;
  const { unidades, perfis, convites } = st.data;
  const atualizar = () => { invalidar('unidades:'); invalidar('painel:'); st.recarregar(); };
  const hoje = hojeISO();

  return (
    <>
      <div class="page-head com-arte">
        <ArteCabecalho nome="unidades" />
        <div><h1>Unidades responsáveis</h1><p>{tribunal.sigla} · cada unidade pode ter 1 Ponto Focal com acesso aos critérios sob sua responsabilidade</p><AjudaPagina id="pagina.unidades" /></div>
        <button class="btn primary" onClick={() => setEdit({})}><Icon n="mais" />Nova unidade</button>
      </div>
      <div class="card flush">
        {unidades.length ? (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Sigla</th><th>Nome</th><th>Responsável<BotaoAjuda id="unidades.responsavel" /></th><th>Ponto Focal<BotaoAjuda id="unidades.pontoFocal" /></th><th /></tr></thead>
            <tbody>
              {unidades.map((u) => {
                const usu = perfis.find((p) => p.unidade_id === u.id && p.papel === 'usuario' && p.status === 'ativo');
                const conv = convites.find((c) => c.unidade_id === u.id);
                const vig = responsavelVigente(u.unidade_responsaveis, hoje);
                const proximo = ordenar(u.unidade_responsaveis ?? []).filter((r) => r.inicio && r.inicio > hoje).pop();
                return (
                  <tr key={u.id}>
                    <td><b>{u.sigla}</b></td>
                    <td>{u.nome}</td>
                    <td>
                      {vig ? <>{vig.nome}{vig.email && <span class="sub">{vig.email}</span>}{vig.inicio && <span class="sub faint">desde {dataBR(vig.inicio)}</span>}</>
                        : <span class="faint">—</span>}
                      {proximo && <span class="sub faint">a partir de {dataBR(proximo.inicio)}: {proximo.nome}</span>}
                    </td>
                    <td>
                      {usu ? <span>{usu.nome}<span class="sub">{usu.email}</span></span>
                        : conv ? <span class="row" style={{ gap: 6 }}><span class="badge accent">Convite: {conv.email}</span>
                            <button class="btn ghost sm" title="Envia de novo o e-mail com o link de acesso" onClick={async () => {
                              const falha = await enviarConvite(conv.id);
                              toast(falha ? `Convite não enviado: ${falha}` : `Convite reenviado para ${conv.email}.`, falha ? 'error' : undefined);
                            }}>Reenviar</button></span>
                        : <button class="btn sm" onClick={() => setConvidar(u)}><Icon n="envelope" />Liberar Ponto Focal</button>}
                    </td>
                    <td class="nowrap" style={{ textAlign: 'right' }}>
                      <button class="btn ghost sm icon" aria-label="Editar" onClick={() => setEdit(u)}><Icon n="lapis" /></button>
                      <button class="btn ghost sm icon danger" aria-label="Excluir" onClick={async () => {
                        if (!confirm(`Excluir a unidade ${u.sigla}? Os critérios atribuídos a ela ficarão sem responsável.`)) return;
                        const { error } = await sb.from('unidades').delete().eq('id', u.id);
                        if (error) toast(msgErro(error), 'error'); else { toast('Unidade excluída.'); atualizar(); }
                      }}><Icon n="lixo" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : <Empty icone="predio">Nenhuma unidade cadastrada. Cadastre as unidades responsáveis pelos critérios do Prêmio.</Empty>}
      </div>

      {edit && <FormUnidade tribunalId={tribunal.id} u={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); atualizar(); }} />}
      {convidar && <FormConvite tribunalId={tribunal.id} unidade={convidar} onClose={() => setConvidar(null)} onSaved={() => { setConvidar(null); atualizar(); }} />}
    </>
  );
}

function FormUnidade({ tribunalId, u, onClose, onSaved }: {
  tribunalId: string; u: Partial<Unidade>; onClose: () => void; onSaved: () => void;
}) {
  const [f, setF] = useState({ nome: u.nome ?? '', sigla: u.sigla ?? '' });
  // só na criação: primeiro responsável
  // (o histórico grava na hora; a lista da página é atualizada ao fechar o formulário)
  const [r, setR] = useState({ nome: '', email: '', inicio: '' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [mudouHist, setMudouHist] = useState(false);
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const setResp = (k: keyof typeof r) => (e: Event) => setR({ ...r, [k]: (e.target as HTMLInputElement).value });
  const fechar = () => (mudouHist ? onSaved() : onClose());
  const salvar = async (e: Event) => {
    e.preventDefault();
    if (!f.nome.trim() || !f.sigla.trim()) { setErro('Informe nome e sigla.'); return; }
    setSalvando(true); setErro('');
    const dados = { nome: f.nome.trim(), sigla: f.sigla.trim().toUpperCase() };
    if (u.id) {
      const { error } = await sb.from('unidades').update(dados).eq('id', u.id);
      setSalvando(false);
      if (error) setErro(msgErro(error)); else { toast('Unidade salva.'); onSaved(); }
      return;
    }
    const { data, error } = await sb.from('unidades').insert({ ...dados, tribunal_id: tribunalId }).select('id').single();
    if (error || !data) { setSalvando(false); setErro(msgErro(error)); return; }
    if (r.nome.trim()) {
      const { error: e2 } = await sb.from('unidade_responsaveis')
        .insert({ unidade_id: (data as { id: string }).id, nome: r.nome.trim(), email: r.email.trim() || null, inicio: r.inicio || null });
      if (e2) { setSalvando(false); toast('Unidade criada, mas o responsável não foi gravado: ' + msgErro(e2), 'error'); onSaved(); return; }
    }
    setSalvando(false); toast('Unidade salva.'); onSaved();
  };
  return (
    <Modal titulo={u.id ? `Editar unidade · ${u.sigla}` : 'Nova unidade'} onClose={fechar} largo={!!u.id}
      rodape={<><button class="btn" onClick={fechar}>{u.id ? 'Fechar' : 'Cancelar'}</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>{u.id ? 'Salvar sigla e nome' : 'Salvar'}</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g3">
          <Field label="Sigla" ajuda="unidades.sigla"><input class="input" required value={f.sigla} onInput={set('sigla')} placeholder="DGE" /></Field>
          <div class="span2"><Field label="Nome"><input class="input" required value={f.nome} onInput={set('nome')} placeholder="Diretoria de Gestão Estratégica" /></Field></div>
        </div>
        {!u.id && (
          <div class="grid g3">
            <Field label="Responsável" ajuda="unidades.responsavel"><input class="input" value={r.nome} onInput={setResp('nome')} /></Field>
            <Field label="E-mail do responsável"><input class="input" type="email" value={r.email} onInput={setResp('email')} /></Field>
            <Field label="Responde desde"><input class="input" type="date" value={r.inicio} onInput={setResp('inicio')} /></Field>
          </div>
        )}
      </form>
      {u.id && <HistoricoResponsaveis unidadeId={u.id} sigla={u.sigla ?? ''} inicial={u.unidade_responsaveis ?? []} onChanged={() => setMudouHist(true)} />}
    </Modal>
  );
}

/** Matriz de responsáveis da unidade: cada linha é um período (início e fim). Grava na hora. */
function HistoricoResponsaveis({ unidadeId, sigla, inicial, onChanged }: {
  unidadeId: string; sigla: string; inicial: UnidadeResponsavel[]; onChanged: () => void;
}) {
  const [lista, setLista] = useState<UnidadeResponsavel[]>(ordenar(inicial));
  const [editId, setEditId] = useState<string | null>(null);
  const [ed, setEd] = useState({ nome: '', email: '', inicio: '', fim: '' });
  const [novo, setNovo] = useState<{ nome: string; email: string; inicio: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const hoje = hojeISO();
  const vig = responsavelVigente(lista, hoje);

  const recarregar = async () => {
    const { data } = await sb.from('unidade_responsaveis').select('*').eq('unidade_id', unidadeId);
    setLista(ordenar((data ?? []) as UnidadeResponsavel[]));
    onChanged();
  };
  const editar = (r: UnidadeResponsavel) => { setErro(''); setNovo(null); setEditId(r.id); setEd({ nome: r.nome, email: r.email ?? '', inicio: r.inicio ?? '', fim: r.fim ?? '' }); };
  const salvarEdicao = async () => {
    if (!ed.nome.trim()) return setErro('Informe o nome do responsável.');
    if (ed.inicio && ed.fim && ed.fim < ed.inicio) return setErro('A data de fim não pode ser anterior à data de início.');
    setOcupado(true); setErro('');
    const { error } = await sb.from('unidade_responsaveis')
      .update({ nome: ed.nome.trim(), email: ed.email.trim() || null, inicio: ed.inicio || null, fim: ed.fim || null }).eq('id', editId!);
    setOcupado(false);
    if (error) return setErro(msgErro(error));
    setEditId(null); toast('Período atualizado.'); recarregar();
  };
  const excluir = async (r: UnidadeResponsavel) => {
    if (!confirm(`Excluir o período de ${r.nome} do histórico da ${sigla}?`)) return;
    setOcupado(true); setErro('');
    const { error } = await sb.from('unidade_responsaveis').delete().eq('id', r.id);
    setOcupado(false);
    if (error) return setErro(msgErro(error));
    toast('Período excluído.'); recarregar();
  };
  // quem será encerrado pela troca: o período aberto/que alcança a data de início
  const encerrado = novo?.inicio ? lista.find((r) => (!r.fim || r.fim >= novo.inicio) && (!r.inicio || r.inicio < novo.inicio)) : null;
  const registrarTroca = async () => {
    if (!novo) return;
    if (!novo.nome.trim()) return setErro('Informe o nome do novo responsável.');
    if (!novo.inicio) return setErro('Informe a data de início do novo responsável.');
    setOcupado(true); setErro('');
    const { error } = await sb.rpc('trocar_responsavel_unidade', { p_unidade: unidadeId, p_nome: novo.nome.trim(), p_email: novo.email.trim() || null, p_inicio: novo.inicio });
    setOcupado(false);
    if (error) return setErro(msgErro(error));
    setNovo(null); toast(encerrado ? `Responsável trocado. Período de ${encerrado.nome} encerrado em ${dataBR(somarDias(novo.inicio, -1))}.` : 'Responsável registrado.'); recarregar();
  };
  const ROT: Record<keyof typeof ed, string> = { nome: 'Responsável', email: 'E-mail', inicio: 'Início', fim: 'Fim' };
  const inp = (k: keyof typeof ed, tipo: string = 'text') => (
    <input class="input sm" type={tipo as 'text'} value={ed[k]} aria-label={ROT[k]}
      onInput={(e) => setEd({ ...ed, [k]: (e.currentTarget as HTMLInputElement).value })} />
  );

  return (
    <section class="stack resp-hist" aria-label="Responsáveis pela unidade">
      <div class="row between">
        <div><h3>Responsáveis pela unidade<BotaoAjuda id="unidades.responsavel" /></h3><p class="small muted">Um período por pessoa. Ao trocar o responsável, o atual é encerrado na véspera do início do novo.</p></div>
        {!novo && <button type="button" class="btn sm primary" disabled={ocupado} onClick={() => { setErro(''); setEditId(null); setNovo({ nome: '', email: '', inicio: hoje }); }}>
          <Icon n="mais" />{lista.length ? 'Trocar responsável' : 'Adicionar responsável'}</button>}
      </div>
      {erro && <div class="alert error" role="alert">{erro}</div>}
      {novo && (
        <div class="card stack resp-novo">
          <div class="grid g3">
            <Field label="Novo responsável"><input class="input" value={novo.nome} onInput={(e) => setNovo({ ...novo, nome: (e.target as HTMLInputElement).value })} /></Field>
            <Field label="E-mail"><input class="input" type="email" value={novo.email} onInput={(e) => setNovo({ ...novo, email: (e.target as HTMLInputElement).value })} /></Field>
            <Field label="Início"><input class="input" type="date" value={novo.inicio} onInput={(e) => setNovo({ ...novo, inicio: (e.target as HTMLInputElement).value })} /></Field>
          </div>
          {encerrado && novo.inicio && <p class="small muted">O período de <b>{encerrado.nome}</b> será encerrado em <b>{dataBR(somarDias(novo.inicio, -1))}</b>.</p>}
          <div class="row">
            <Btn class="btn primary sm" type="button" carregando={ocupado} onClick={registrarTroca}>{encerrado ? 'Registrar troca' : 'Registrar responsável'}</Btn>
            <button type="button" class="btn sm" onClick={() => { setNovo(null); setErro(''); }}>Cancelar</button>
          </div>
        </div>
      )}
      {lista.length ? (
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Responsável</th><th>E-mail</th><th>Início</th><th>Fim</th><th /></tr></thead>
          <tbody>
            {lista.map((r) => editId === r.id ? (
              <tr key={r.id} class="resp-edit">
                <td>{inp('nome')}</td>
                <td>{inp('email', 'email')}</td>
                <td>{inp('inicio', 'date')}</td>
                <td>{inp('fim', 'date')}</td>
                <td class="nowrap" style={{ textAlign: 'right' }}>
                  <button type="button" class="btn ghost sm icon" aria-label="Salvar período" disabled={ocupado} onClick={salvarEdicao}><Icon n="check" /></button>
                  <button type="button" class="btn ghost sm icon" aria-label="Cancelar edição" onClick={() => { setEditId(null); setErro(''); }}><Icon n="x" /></button>
                </td>
              </tr>
            ) : (
              <tr key={r.id} class={vig?.id === r.id ? '' : 'faint-row'}>
                <td>{r.nome}{vig?.id === r.id && <span class="badge accent" style={{ marginLeft: 8 }}>atual</span>}
                  {r.inicio && r.inicio > hoje && <span class="badge" style={{ marginLeft: 8 }}>futuro</span>}</td>
                <td>{r.email || <span class="faint">—</span>}</td>
                <td class="nowrap">{r.inicio ? dataBR(r.inicio) : <span class="faint">não informado</span>}</td>
                <td class="nowrap">{r.fim ? dataBR(r.fim) : <span class="faint">em exercício</span>}</td>
                <td class="nowrap" style={{ textAlign: 'right' }}>
                  <button type="button" class="btn ghost sm icon" aria-label={`Editar período de ${r.nome}`} disabled={ocupado} onClick={() => editar(r)}><Icon n="lapis" /></button>
                  <button type="button" class="btn ghost sm icon danger" aria-label={`Excluir período de ${r.nome}`} disabled={ocupado} onClick={() => excluir(r)}><Icon n="lixo" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      ) : !novo && <p class="small faint">Nenhum responsável registrado.</p>}
    </section>
  );
}

export function FormConvite({ tribunalId, unidade, onClose, onSaved }: { tribunalId: string; unidade: Unidade; onClose: () => void; onSaved: () => void }) {
  const [email, setEmail] = useState(responsavelVigente(unidade.unidade_responsaveis)?.email ?? unidade.email_responsavel ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const salvar = async (e: Event) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErro('Informe um e-mail válido.'); return; }
    setSalvando(true);
    const { data, error } = await sb.from('convites').insert({ email: email.trim(), papel: 'usuario', tribunal_id: tribunalId, unidade_id: unidade.id })
      .select('id').single();
    if (error) { setSalvando(false); setErro(msgErro(error)); return; }
    const falha = await enviarConvite((data as { id: string }).id);
    setSalvando(false);
    if (falha) toast(`Convite registrado, mas o e-mail não foi enviado (${falha}). Use “Reenviar” na lista de unidades.`, 'error');
    else toast(`Convite enviado para ${email.trim()}.`);
    onSaved();
  };
  return (
    <Modal titulo={`Liberar Ponto Focal · ${unidade.sigla}`} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Enviar convite</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <p class="muted">O servidor recebe neste e-mail o link <b>Aceitar convite</b>: ao abri-lo, informa o nome e escolhe a senha, e o acesso é ativado e vinculado à unidade <b>{unidade.nome}</b>. Só quem tem acesso a esta caixa de e-mail consegue entrar.</p>
        <Field label="E-mail institucional do servidor" ajuda="unidades.convite"><input class="input" type="email" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></Field>
      </form>
    </Modal>
  );
}
