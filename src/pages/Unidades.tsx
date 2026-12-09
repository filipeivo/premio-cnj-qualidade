import { useState } from 'preact/hooks';
import { useApp, useAsync } from '../lib/app';
import { sb, msgErro } from '../lib/supabase';
import { q, invalidar } from '../lib/data';
import type { Convite, Perfil, Unidade } from '../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, toast } from '../components/ui';
import { Icon } from '../components/icons';

export default function Unidades() {
  const { tribunal, isGestor } = useApp();
  const st = useAsync(async () => {
    if (!tribunal) return null;
    const [unidades, perfis, convites] = await Promise.all([
      q<Unidade[]>(sb.from('unidades').select('*').eq('tribunal_id', tribunal.id).order('sigla')),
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

  return (
    <>
      <div class="page-head">
        <div><h1>Unidades responsáveis</h1><p>{tribunal.sigla} · cada unidade pode ter 1 usuário com acesso aos critérios sob sua responsabilidade</p></div>
        <button class="btn primary" onClick={() => setEdit({})}><Icon n="mais" />Nova unidade</button>
      </div>
      <div class="card flush">
        {unidades.length ? (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Sigla</th><th>Nome</th><th>Responsável</th><th>Usuário da unidade</th><th /></tr></thead>
            <tbody>
              {unidades.map((u) => {
                const usu = perfis.find((p) => p.unidade_id === u.id && p.papel === 'usuario' && p.status === 'ativo');
                const conv = convites.find((c) => c.unidade_id === u.id);
                return (
                  <tr key={u.id}>
                    <td><b>{u.sigla}</b></td>
                    <td>{u.nome}</td>
                    <td>{u.responsavel || <span class="faint">—</span>}{u.email_responsavel && <span class="sub">{u.email_responsavel}</span>}</td>
                    <td>
                      {usu ? <span>{usu.nome}<span class="sub">{usu.email}</span></span>
                        : conv ? <span class="badge accent">Convite liberado: {conv.email}</span>
                        : <button class="btn sm" onClick={() => setConvidar(u)}><Icon n="envelope" />Liberar usuário</button>}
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

function FormUnidade({ tribunalId, u, onClose, onSaved }: { tribunalId: string; u: Partial<Unidade>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ nome: u.nome ?? '', sigla: u.sigla ?? '', responsavel: u.responsavel ?? '', email_responsavel: u.email_responsavel ?? '' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const salvar = async (e: Event) => {
    e.preventDefault();
    if (!f.nome.trim() || !f.sigla.trim()) { setErro('Informe nome e sigla.'); return; }
    setSalvando(true);
    const dados = { nome: f.nome.trim(), sigla: f.sigla.trim().toUpperCase(), responsavel: f.responsavel.trim() || null, email_responsavel: f.email_responsavel.trim() || null };
    const { error } = u.id ? await sb.from('unidades').update(dados).eq('id', u.id) : await sb.from('unidades').insert({ ...dados, tribunal_id: tribunalId });
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Unidade salva.'); onSaved(); }
  };
  return (
    <Modal titulo={u.id ? 'Editar unidade' : 'Nova unidade'} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g3">
          <Field label="Sigla"><input class="input" required value={f.sigla} onInput={set('sigla')} placeholder="DGE" /></Field>
          <div class="span2"><Field label="Nome"><input class="input" required value={f.nome} onInput={set('nome')} placeholder="Diretoria de Gestão Estratégica" /></Field></div>
        </div>
        <div class="grid g2">
          <Field label="Responsável"><input class="input" value={f.responsavel} onInput={set('responsavel')} /></Field>
          <Field label="E-mail do responsável"><input class="input" type="email" value={f.email_responsavel} onInput={set('email_responsavel')} /></Field>
        </div>
      </form>
    </Modal>
  );
}

export function FormConvite({ tribunalId, unidade, onClose, onSaved }: { tribunalId: string; unidade: Unidade; onClose: () => void; onSaved: () => void }) {
  const [email, setEmail] = useState(unidade.email_responsavel ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const salvar = async (e: Event) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setErro('Informe um e-mail válido.'); return; }
    setSalvando(true);
    const { error } = await sb.from('convites').insert({ email: email.trim(), papel: 'usuario', tribunal_id: tribunalId, unidade_id: unidade.id });
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Usuário liberado. Ele já pode se cadastrar com este e-mail.'); onSaved(); }
  };
  return (
    <Modal titulo={`Liberar usuário · ${unidade.sigla}`} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Liberar cadastro</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <p class="muted">O servidor indicado deverá acessar a página de entrada, escolher <b>Cadastrar</b> e usar exatamente este e-mail. O acesso será ativado automaticamente e vinculado à unidade <b>{unidade.nome}</b>.</p>
        <Field label="E-mail institucional do servidor"><input class="input" type="email" required value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></Field>
      </form>
    </Modal>
  );
}
