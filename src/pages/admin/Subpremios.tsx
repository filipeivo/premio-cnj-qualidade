import { useState } from 'preact/hooks';
import { useApp, useAsync } from '../../lib/app';
import { sb, msgErro } from '../../lib/supabase';
import { getEstrutura, invalidar } from '../../lib/data';
import { nomeCurtoCriterio, num, rotuloCriterio } from '../../lib/format';
import type { Estrutura, SubPremio } from '../../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, NomeCriterio, toast } from '../../components/ui';
import { Icon } from '../../components/icons';

export default function AdminSubpremios() {
  const { certame } = useApp();
  const st = useAsync(async () => {
    if (!certame) return null;
    invalidar('estrutura:' + certame.id);
    return getEstrutura(certame.id);
  }, [certame?.id]);
  const [edit, setEdit] = useState<Partial<SubPremio> | null>(null);
  if (!certame) return <Empty icone="calendario">Cadastre um certame primeiro.</Empty>;
  if (st.erro) return <Erro msg={st.erro} />;
  if (st.carregando || !st.data) return <Loading />;
  const est = st.data;
  const atualizar = () => { invalidar(); st.recarregar(); };

  return (
    <>
      <div class="page-head">
        <div><h1>Sub-prêmios · {certame.nome}</h1><p>Prêmios e rankings que medem critérios do Prêmio CNJ de Qualidade, com critérios e regras próprias</p></div>
        <button class="btn primary" onClick={() => setEdit({})}><Icon n="mais" />Novo sub-prêmio</button>
      </div>
      {est.subpremios.length ? (
        <div class="grid g2">
          {est.subpremios.map((s) => {
            const pai = est.criterios.find((c) => c.id === s.criterio_id);
            const internos = est.criterios.filter((c) => c.subpremio_id === s.id);
            return (
              <div class="card stack" key={s.id}>
                <div class="row between">
                  <h3>{s.nome}</h3>
                  <div class="row">
                    <button class="btn ghost sm icon" aria-label="Editar" onClick={() => setEdit(s)}><Icon n="lapis" /></button>
                    <button class="btn ghost sm icon danger" aria-label="Excluir" onClick={async () => {
                      if (!confirm(`Excluir ${s.nome} e seus critérios internos?`)) return;
                      const { error } = await sb.from('subpremios').delete().eq('id', s.id);
                      if (error) toast(msgErro(error), 'error'); else atualizar();
                    }}><Icon n="lixo" /></button>
                  </div>
                </div>
                <p class="small muted">{s.descricao || '—'}</p>
                <div class="small"><span class="muted">Critério do Prêmio que mede: </span>{pai ? <><NomeCriterio c={pai} /> · {pai.titulo}</> : <span class="faint">não vinculado</span>}</div>
                {s.regras && <p class="small prose">{s.regras}</p>}
                <div class="small">
                  <span class="muted">Critérios próprios ({internos.length}): </span>
                  {internos.length ? internos.map((c) => `${nomeCurtoCriterio(c)} (${num(Number(c.criterio_ramos[0]?.pontuacao_maxima ?? 0))} pts)`).join(' · ') : <span class="faint">nenhum — cadastre em Critérios do certame escolhendo este sub-prêmio</span>}
                </div>
                {s.url && <a class="small" href={s.url} target="_blank" rel="noopener">Regulamento do sub-prêmio</a>}
              </div>
            );
          })}
        </div>
      ) : <Empty icone="trofeu">Nenhum sub-prêmio cadastrado.</Empty>}
      {edit && <FormSub s={edit} est={est} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); atualizar(); }} />}
    </>
  );
}

function FormSub({ s, est, onClose, onSaved }: { s: Partial<SubPremio>; est: Estrutura; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ nome: s.nome ?? '', descricao: s.descricao ?? '', regras: s.regras ?? '', url: s.url ?? '', criterio_id: s.criterio_id ?? '' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const salvar = async (e: Event) => {
    e.preventDefault();
    if (!f.nome.trim()) { setErro('Informe o nome.'); return; }
    setSalvando(true);
    const dados = { certame_id: est.certame.id, nome: f.nome.trim(), descricao: f.descricao.trim() || null, regras: f.regras.trim() || null, url: f.url.trim() || null, criterio_id: f.criterio_id || null };
    const { error } = s.id ? await sb.from('subpremios').update(dados).eq('id', s.id) : await sb.from('subpremios').insert(dados);
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Sub-prêmio salvo.'); onSaved(); }
  };
  return (
    <Modal titulo={s.id ? 'Editar sub-prêmio' : 'Novo sub-prêmio'} onClose={onClose} largo
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <Field label="Nome"><input class="input" value={f.nome} onInput={set('nome')} /></Field>
        <Field label="Critério do Prêmio CNJ de Qualidade aferido por este sub-prêmio">
          <select class="select" value={f.criterio_id} onChange={set('criterio_id')}>
            <option value="">— nenhum —</option>
            {est.criterios.filter((c) => !c.subpremio_id).map((c) => <option value={c.id}>{rotuloCriterio(c)} · {c.titulo}</option>)}
          </select>
        </Field>
        <Field label="Descrição"><textarea class="textarea" rows={2} value={f.descricao} onInput={set('descricao')} /></Field>
        <Field label="Regras próprias"><textarea class="textarea" rows={4} value={f.regras} onInput={set('regras')} /></Field>
        <Field label="Link do regulamento"><input class="input" type="url" value={f.url} onInput={set('url')} /></Field>
      </form>
    </Modal>
  );
}
