import { AjudaPagina, BotaoAjuda } from '../components/Ajuda';
import { useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, useAsync } from '../lib/app';
import { sb, msgErro, enviarConvite } from '../lib/supabase';
import { q } from '../lib/data';
import { dataBR, PAPEL } from '../lib/format';
import type { Convite, Papel, Perfil, StatusUsuario, Unidade } from '../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, toast } from '../components/ui';
import { Icon } from '../components/icons';
import { ArteCabecalho } from '../components/ArteCabecalho';

export default function Usuarios() {
  const { tribunal, tribunais, isGestor, isAdmin, perfil: eu } = useApp();
  const { path } = useLocation();
  const global = isAdmin && path.startsWith('/admin');
  const st = useAsync(async () => {
    let pq = sb.from('perfis').select('*').order('status').order('nome');
    let cq = sb.from('convites').select('*').is('usado_em', null).order('created_at', { ascending: false });
    let uq = sb.from('unidades').select('*').order('sigla');
    if (!global && tribunal) { pq = pq.eq('tribunal_id', tribunal.id); cq = cq.eq('tribunal_id', tribunal.id); uq = uq.eq('tribunal_id', tribunal.id); }
    // contas que ainda não abriram o link de confirmação do cadastro (045); sem a função no banco, nenhum aviso
    const semConfirmar = sb.rpc('emails_nao_confirmados').then(({ data }) => new Set((data as string[] | null) ?? []));
    const [perfis, convites, unidades, naoConfirmados] = await Promise.all([q<Perfil[]>(pq), q<Convite[]>(cq), q<Unidade[]>(uq), semConfirmar]);
    return { perfis, convites, unidades, naoConfirmados };
  }, [tribunal?.id, global]);
  const [aprovar, setAprovar] = useState<Perfil | null>(null);
  const [editar, setEditar] = useState<Perfil | null>(null);
  const [convGestor, setConvGestor] = useState(false);
  const [filtro, setFiltro] = useState('');

  if (!isGestor) return <Empty icone="cadeado">Área restrita ao gestor do Prêmio.</Empty>;
  if (st.erro) return <Erro msg={st.erro} />;
  if (st.carregando || !st.data) return <Loading />;
  const { perfis, convites, unidades, naoConfirmados } = st.data;
  const avisoEmail = (p: Perfil) => p.status !== 'inativo' && naoConfirmados.has(p.id) && (
    <span class="badge aviso" title="A pessoa ainda não abriu o link de confirmação enviado no cadastro e não consegue entrar, mesmo aprovada. Peça para conferir o spam e a quarentena ou usar “Reenviar e-mail de confirmação” na tela de login.">
      e-mail não confirmado</span>);
  const trib = new Map(tribunais.map((t) => [t.id, t]));
  const uni = new Map(unidades.map((u) => [u.id, u]));
  const visiveis = perfis.filter((p) => !filtro || (p.nome + p.email + (trib.get(p.tribunal_id ?? '')?.sigla ?? '')).toLowerCase().includes(filtro.toLowerCase()));
  // conta criada pelo convite e ainda não aceita: aparece no convite ("aguardando aceite"), não na aprovação
  const convidados = new Set(convites.map((c) => c.email.toLowerCase()));
  const aguardandoAceite = new Set(perfis.filter((p) => p.status === 'pendente' && convidados.has(p.email.toLowerCase())).map((p) => p.email.toLowerCase()));
  const pendentes = visiveis.filter((p) => p.status === 'pendente' && !aguardandoAceite.has(p.email.toLowerCase()));
  const demais = visiveis.filter((p) => p.status !== 'pendente');
  const reenviar = async (c: Convite) => {
    const falha = await enviarConvite(c.id);
    if (falha) toast(`Convite não enviado: ${falha}`, 'error'); else { toast(`Convite enviado para ${c.email}.`); st.recarregar(); }
  };
  const gestoresAtivos = tribunal ? perfis.filter((p) => p.tribunal_id === tribunal.id && (p.papel === 'gestor' || p.papel === 'admin') && p.status === 'ativo').length : 0;
  const podeGerir = (p: Perfil) => isAdmin || (p.papel === 'usuario' && p.id !== eu?.id);

  const rpc = async (fn: string, args: Record<string, unknown>, ok: string) => {
    const { error } = await sb.rpc(fn, args);
    if (error) toast(msgErro(error), 'error'); else { toast(ok); st.recarregar(); }
  };

  return (
    <>
      <div class="page-head com-arte">
        <ArteCabecalho nome="usuarios" />
        <div>
          <h1>{global ? 'Todos os usuários' : 'Usuários do tribunal'}</h1>
          <p>{global ? 'Aprovação de gestores, papéis e acessos de todos os tribunais' : `${tribunal?.sigla} · gestores ativos: ${gestoresAtivos}/2 · 1 Ponto Focal por unidade`}</p>
          {!global && <AjudaPagina id="pagina.usuarios" />}
        </div>
        <div class="row">
          <input class="input sm" style={{ width: 220 }} placeholder="Filtrar por nome, e-mail ou tribunal" value={filtro} onInput={(e) => setFiltro((e.target as HTMLInputElement).value)} />
          {isAdmin && <button class="btn primary" onClick={() => setConvGestor(true)}><Icon n="envelope" />Liberar gestor</button>}
          {!global && <a class="btn" href="/unidades"><Icon n="predio" />Liberar Ponto Focal por unidade</a>}
        </div>
      </div>

      {pendentes.length > 0 && (
        <div class="card flush">
          <div class="card-head"><div><h3>Aguardando aprovação ({pendentes.length})<BotaoAjuda id="usuarios.pendentes" /></h3><p>{isAdmin ? 'Gestores são aprovados pela administração; Pontos Focais pelo gestor do tribunal.' : 'Aprove e vincule cada servidor a uma unidade.'}</p></div></div>
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Nome</th>{global && <th>Tribunal</th>}<th>Perfil solicitado</th><th>Cadastro</th><th /></tr></thead>
            <tbody>{pendentes.map((p) => (
              <tr key={p.id}>
                <td><b>{p.nome}</b>{avisoEmail(p)}<span class="sub">{p.email}</span></td>
                {global && <td>{trib.get(p.tribunal_id ?? '')?.sigla ?? '—'}</td>}
                <td>{p.papel === 'admin' && p.tribunal_id ? 'Administrador e gestor' : PAPEL[p.papel]}</td>
                <td class="small muted">{dataBR(p.created_at)}</td>
                <td class="nowrap" style={{ textAlign: 'right' }}>
                  {podeGerir(p) ? <>
                    <button class="btn sm primary" onClick={() => (p.papel === 'usuario' ? setAprovar(p) : rpc('aprovar_usuario', { p_perfil: p.id, p_unidade: null }, 'Cadastro aprovado.'))}><Icon n="check" />Aprovar</button>{' '}
                    <button class="btn sm danger" onClick={() => rpc('alterar_status_usuario', { p_perfil: p.id, p_status: 'inativo' }, 'Cadastro recusado.')}>Recusar</button>
                  </> : <span class="small faint">aprovação pela administração</span>}
                </td>
              </tr>))}
            </tbody>
          </table></div>
        </div>
      )}

      <div class="card flush">
        <div class="card-head"><h3>Usuários<BotaoAjuda id="usuarios.lista" /></h3></div>
        {demais.length ? (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Nome</th>{global && <th>Tribunal</th>}<th>Papel</th><th>Unidade</th><th>Situação</th><th /></tr></thead>
            <tbody>{demais.map((p) => (
              <tr key={p.id}>
                <td><b>{p.nome}</b>{p.id === eu?.id && <span class="badge" style={{ marginLeft: 6 }}>você</span>}{avisoEmail(p)}<span class="sub">{p.email}</span></td>
                {global && <td>{trib.get(p.tribunal_id ?? '')?.sigla ?? '—'}</td>}
                <td>{p.papel === 'admin' && p.tribunal_id ? 'Administrador e gestor' : PAPEL[p.papel]}</td>
                <td>{p.unidade_id ? uni.get(p.unidade_id)?.sigla ?? '—' : <span class="faint">—</span>}</td>
                <td><span class="badge"><span class="dot" style={{ background: p.status === 'ativo' ? 'var(--good)' : 'var(--neutral)' }} />{p.status === 'ativo' ? 'Ativo' : 'Inativo'}</span></td>
                <td class="nowrap" style={{ textAlign: 'right' }}>
                  {podeGerir(p) && <>
                    <button class="btn ghost sm" onClick={() => setEditar(p)}><Icon n="lapis" />Editar</button>
                    {p.status === 'ativo'
                      ? <button class="btn ghost sm danger" onClick={() => confirm(`Inativar ${p.nome}?`) && rpc('alterar_status_usuario', { p_perfil: p.id, p_status: 'inativo' }, 'Usuário inativado.')}>Inativar</button>
                      : <button class="btn ghost sm" onClick={() => rpc('alterar_status_usuario', { p_perfil: p.id, p_status: 'ativo' }, 'Usuário reativado.')}>Reativar</button>}
                  </>}
                </td>
              </tr>))}
            </tbody>
          </table></div>
        ) : <Empty icone="usuarios">Nenhum usuário.</Empty>}
      </div>

      <div class="card flush">
        <div class="card-head"><div><h3>Convites abertos<BotaoAjuda id="usuarios.convites" /></h3><p>Só quem abre o link enviado ao e-mail entra; o convite se encerra quando a pessoa o aceita</p></div></div>
        {convites.length ? (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>E-mail</th>{global && <th>Tribunal</th>}<th>Papel</th><th>Unidade</th><th>Liberado em</th><th>Situação</th><th /></tr></thead>
            <tbody>{convites.map((c) => (
              <tr key={c.id}>
                <td>{c.email}</td>{global && <td>{trib.get(c.tribunal_id)?.sigla}</td>}
                <td>{PAPEL[c.papel]}</td><td>{c.unidade_id ? uni.get(c.unidade_id)?.sigla ?? '—' : '—'}</td>
                <td class="small muted">{dataBR(c.created_at)}</td>
                <td class="small">{aguardandoAceite.has(c.email.toLowerCase()) ? 'E-mail enviado; aguardando aceite' : <span class="faint">E-mail ainda não enviado</span>}</td>
                <td class="nowrap" style={{ textAlign: 'right' }}>
                  <button class="btn ghost sm" onClick={() => reenviar(c)}>{aguardandoAceite.has(c.email.toLowerCase()) ? 'Reenviar' : 'Enviar'}</button>
                  <button class="btn ghost sm danger" onClick={async () => {
                    const { error } = await sb.from('convites').delete().eq('id', c.id);
                    if (error) toast(msgErro(error), 'error'); else { toast('Convite cancelado.'); st.recarregar(); }
                  }}>Cancelar</button>
                </td>
              </tr>))}
            </tbody>
          </table></div>
        ) : <Empty icone="envelope">Nenhum convite aberto.</Empty>}
      </div>

      {aprovar && <FormAprovar p={aprovar} unidades={unidades.filter((u) => u.tribunal_id === aprovar.tribunal_id)} perfis={perfis}
        onClose={() => setAprovar(null)} onDone={() => { setAprovar(null); st.recarregar(); }} />}
      {editar && <FormEditar p={editar} admin={isAdmin} unidades={unidades} onClose={() => setEditar(null)} onDone={() => { setEditar(null); st.recarregar(); }} />}
      {convGestor && <FormConviteGestor onClose={() => setConvGestor(false)} onDone={() => { setConvGestor(false); st.recarregar(); }} />}
    </>
  );
}

function FormAprovar({ p, unidades, perfis, onClose, onDone }: { p: Perfil; unidades: Unidade[]; perfis: Perfil[]; onClose: () => void; onDone: () => void }) {
  const ocupadas = new Set(perfis.filter((x) => x.papel === 'usuario' && x.status === 'ativo' && x.unidade_id).map((x) => x.unidade_id));
  const [u, setU] = useState(unidades.find((x) => !ocupadas.has(x.id))?.id ?? '');
  const [salvando, setSalvando] = useState(false);
  const ok = async () => {
    if (!u) { toast('Selecione a unidade.', 'error'); return; }
    setSalvando(true);
    const { error } = await sb.rpc('aprovar_usuario', { p_perfil: p.id, p_unidade: u });
    setSalvando(false);
    if (error) toast(msgErro(error), 'error'); else { toast('Usuário aprovado.'); onDone(); }
  };
  return (
    <Modal titulo={`Aprovar ${p.nome}`} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={ok}>Aprovar</Btn></>}>
      <Field label="Unidade do usuário" ajuda="usuarios.unidade" dica="Cada unidade pode ter apenas 1 usuário ativo.">
        <select class="select" value={u} onChange={(e) => setU((e.target as HTMLSelectElement).value)}>
          <option value="">— selecione —</option>
          {unidades.map((x) => <option value={x.id} disabled={ocupadas.has(x.id)}>{x.sigla} — {x.nome}{ocupadas.has(x.id) ? ' (ocupada)' : ''}</option>)}
        </select>
      </Field>
      {!unidades.length && <div class="alert info small">Cadastre unidades em <a href="/unidades">Unidades</a> antes de aprovar.</div>}
    </Modal>
  );
}

function FormEditar({ p, admin, unidades, onClose, onDone }: { p: Perfil; admin: boolean; unidades: Unidade[]; onClose: () => void; onDone: () => void }) {
  const { tribunais } = useApp();
  const [papel, setPapel] = useState<Papel>(p.papel);
  const [trib, setTrib] = useState(p.tribunal_id ?? '');
  const [status, setStatus] = useState<StatusUsuario>(p.status);
  const [u, setU] = useState(p.unidade_id ?? '');
  const [salvando, setSalvando] = useState(false);
  const ok = async () => {
    setSalvando(true);
    let error = null;
    if (admin && (papel !== p.papel || trib !== (p.tribunal_id ?? '') || status !== p.status)) {
      ({ error } = await sb.rpc('admin_definir_perfil', { p_perfil: p.id, p_papel: papel, p_tribunal: trib || null, p_status: status }));
    }
    if (!error && (papel === 'usuario' || (papel === 'admin' && trib)) && u !== (p.unidade_id ?? '')) ({ error } = await sb.rpc('atribuir_unidade', { p_perfil: p.id, p_unidade: u || null }));
    setSalvando(false);
    if (error) toast(msgErro(error), 'error'); else { toast('Usuário atualizado.'); onDone(); }
  };
  return (
    <Modal titulo={`Editar ${p.nome}`} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={ok}>Salvar</Btn></>}>
      {admin && <div class="grid g3">
        <Field label="Papel"><select class="select" value={papel} onChange={(e) => setPapel((e.target as HTMLSelectElement).value as Papel)}>
          {Object.entries(PAPEL).map(([k, v]) => <option value={k}>{v}</option>)}</select></Field>
        <Field label="Tribunal"><select class="select" value={trib} onChange={(e) => setTrib((e.target as HTMLSelectElement).value)}>
          <option value="">— nenhum —</option>{tribunais.map((t) => <option value={t.id}>{t.sigla}</option>)}</select></Field>
        <Field label="Situação"><select class="select" value={status} onChange={(e) => setStatus((e.target as HTMLSelectElement).value as StatusUsuario)}>
          <option value="ativo">Ativo</option><option value="pendente">Pendente</option><option value="inativo">Inativo</option></select></Field>
      </div>}
      {admin && papel === 'admin' && <p class="small muted">Administrador vinculado a um tribunal também é gestor dele (conta no limite de 2 gestores). Vinculado também a uma unidade, pode ver o sistema como usuário dela (não ocupa a vaga da unidade). A troca fica em “Ver como”.</p>}
      {(papel === 'usuario' || (admin && papel === 'admin' && trib)) && (
        <Field label={papel === 'admin' ? 'Unidade (para ver o sistema como usuário dela)' : 'Unidade'}>
          <select class="select" value={u} onChange={(e) => setU((e.target as HTMLSelectElement).value)}>
            <option value="">— sem unidade —</option>
            {unidades.filter((x) => x.tribunal_id === (trib || p.tribunal_id)).map((x) => <option value={x.id}>{x.sigla} — {x.nome}</option>)}
          </select>
        </Field>
      )}
    </Modal>
  );
}

function FormConviteGestor({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { tribunais } = useApp();
  const [email, setEmail] = useState('');
  const [trib, setTrib] = useState(tribunais[0]?.id ?? '');
  const [salvando, setSalvando] = useState(false);
  const ok = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { toast('Informe um e-mail válido.', 'error'); return; }
    setSalvando(true);
    const { data, error } = await sb.from('convites').insert({ email: email.trim(), papel: 'gestor', tribunal_id: trib }).select('id').single();
    if (error) { setSalvando(false); toast(msgErro(error), 'error'); return; }
    const falha = await enviarConvite((data as { id: string }).id);
    setSalvando(false);
    if (falha) toast(`Convite registrado, mas o e-mail não foi enviado (${falha}). Use “Enviar” em Convites abertos.`, 'error');
    else toast(`Convite enviado para ${email.trim()}.`);
    onDone();
  };
  return (
    <Modal titulo="Liberar cadastro de gestor" onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={ok}>Enviar convite</Btn></>}>
      <p class="muted">O gestor recebe neste e-mail o link <b>Aceitar convite</b>; ao abri-lo e definir a senha, o acesso é ativado (limite de 2 gestores ativos por tribunal).</p>
      <div class="grid g2">
        <Field label="E-mail"><input class="input" type="email" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></Field>
        <Field label="Tribunal"><select class="select" value={trib} onChange={(e) => setTrib((e.target as HTMLSelectElement).value)}>
          {tribunais.map((t) => <option value={t.id}>{t.sigla}</option>)}</select></Field>
      </div>
    </Modal>
  );
}
