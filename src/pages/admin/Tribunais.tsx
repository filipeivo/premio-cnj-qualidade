import { useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, useAsync } from '../../lib/app';
import { sb, msgErro } from '../../lib/supabase';
import { getRamos, q } from '../../lib/data';
import type { Perfil, Tribunal } from '../../lib/types';
import { Btn, Erro, Field, Loading, Modal, toast } from '../../components/ui';
import { Icon } from '../../components/icons';
import { ArteCabecalho } from '../../components/ArteCabecalho';

export default function AdminTribunais() {
  const { tribunais, recarregarBase, setTribunalId } = useApp();
  const { route } = useLocation();
  const st = useAsync(async () => {
    const [ramos, perfis] = await Promise.all([getRamos(), q<Perfil[]>(sb.from('perfis').select('id, tribunal_id, papel, status'))]);
    return { ramos, perfis };
  }, []);
  const [edit, setEdit] = useState<Partial<Tribunal> | null>(null);
  const [filtro, setFiltro] = useState('');
  if (st.erro) return <Erro msg={st.erro} />;
  if (st.carregando || !st.data) return <Loading />;
  const { ramos, perfis } = st.data;
  const lista = tribunais.filter((t) => !filtro || (t.sigla + t.nome).toLowerCase().includes(filtro.toLowerCase()));
  const conta = (id: string, papel: string) => perfis.filter((p) => p.tribunal_id === id && (p.papel === papel || (papel === 'gestor' && p.papel === 'admin')) && p.status === 'ativo').length;
  const pend = (id: string) => perfis.filter((p) => p.tribunal_id === id && p.status === 'pendente').length;

  return (
    <>
      <div class="page-head com-arte">
        <ArteCabecalho nome="tribunais" />
        <div><h1>Tribunais</h1><p>{tribunais.length} tribunais cadastrados · cada tribunal acessa apenas os próprios dados</p></div>
        <div class="row">
          <input class="input sm" style={{ width: 220 }} placeholder="Filtrar" value={filtro} onInput={(e) => setFiltro((e.target as HTMLInputElement).value)} />
          <button class="btn primary" onClick={() => setEdit({ ramo: 'estadual', ativo: true })}><Icon n="mais" />Novo tribunal</button>
        </div>
      </div>
      <div class="card flush">
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Sigla</th><th>Nome</th><th>Ramo</th><th>UF</th><th class="n">Gestores</th><th class="n">Pontos Focais</th><th class="n">Pendentes</th><th>Público</th><th /></tr></thead>
          <tbody>{lista.map((t) => (
            <tr key={t.id} style={{ opacity: t.ativo ? 1 : 0.55 }}>
              <td><b>{t.sigla}</b></td><td>{t.nome}</td>
              <td>{ramos.find((r) => r.codigo === t.ramo)?.nome}</td><td>{t.uf}</td>
              <td class="n num">{conta(t.id, 'gestor')}/2</td><td class="n num">{conta(t.id, 'usuario')}</td>
              <td class="n num">{pend(t.id) || <span class="faint">0</span>}</td>
              <td>{t.pagina_publica ? <span class="badge accent">sim</span> : <span class="faint">não</span>}</td>
              <td class="nowrap" style={{ textAlign: 'right' }}>
                <button class="btn ghost sm" onClick={() => { setTribunalId(t.id); route('/visao-tribunais'); }}><Icon n="painel" />Painel</button>
                <button class="btn ghost sm icon" aria-label="Editar" onClick={() => setEdit(t)}><Icon n="lapis" /></button>
              </td>
            </tr>))}
          </tbody>
        </table></div>
      </div>
      {edit && <FormTribunal t={edit} ramos={ramos} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); recarregarBase(); }} />}
    </>
  );
}

function FormTribunal({ t, ramos, onClose, onSaved }: { t: Partial<Tribunal>; ramos: { codigo: string; nome: string }[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ sigla: t.sigla ?? '', nome: t.nome ?? '', ramo: t.ramo ?? 'estadual', uf: t.uf ?? '', porte: t.porte ?? '', ativo: t.ativo ?? true });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const salvar = async (e: Event) => {
    e.preventDefault();
    if (!f.sigla.trim() || !f.nome.trim()) { setErro('Informe sigla e nome.'); return; }
    setSalvando(true);
    const dados = { sigla: f.sigla.trim().toUpperCase(), nome: f.nome.trim(), ramo: f.ramo, uf: f.uf.trim().toUpperCase() || null, porte: f.porte || null, ativo: f.ativo };
    const { error } = t.id ? await sb.from('tribunais').update(dados).eq('id', t.id) : await sb.from('tribunais').insert(dados);
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Tribunal salvo.'); onSaved(); }
  };
  return (
    <Modal titulo={t.id ? `Editar ${t.sigla}` : 'Novo tribunal'} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g3">
          <Field label="Sigla"><input class="input" value={f.sigla} onInput={set('sigla')} /></Field>
          <div class="span2"><Field label="Nome"><input class="input" value={f.nome} onInput={set('nome')} /></Field></div>
          <Field label="Ramo da Justiça"><select class="select" value={f.ramo} onChange={set('ramo')}>{ramos.map((r) => <option value={r.codigo}>{r.nome}</option>)}</select></Field>
          <Field label="UF"><input class="input" maxLength={2} value={f.uf} onInput={set('uf')} /></Field>
          <Field label="Porte"><select class="select" value={f.porte} onChange={set('porte')}><option value="">—</option><option value="pequeno">Pequeno</option><option value="medio">Médio</option><option value="grande">Grande</option></select></Field>
        </div>
        <label class="check"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: (e.target as HTMLInputElement).checked })} />Tribunal ativo</label>
      </form>
    </Modal>
  );
}
