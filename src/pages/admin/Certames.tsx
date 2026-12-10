import { useState } from 'preact/hooks';
import { useApp, useAsync } from '../../lib/app';
import { sb, msgErro } from '../../lib/supabase';
import { q, invalidar } from '../../lib/data';
import { dataBR } from '../../lib/format';
import type { Certame, Eixo, Selo } from '../../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, toast, corSelo } from '../../components/ui';
import { Icon } from '../../components/icons';

export default function Certames() {
  const { recarregarBase } = useApp();
  const st = useAsync(async () => {
    const [certames, eixos, selos, ncrit] = await Promise.all([
      q<Certame[]>(sb.from('certames').select('*').order('ano', { ascending: false })),
      q<Eixo[]>(sb.from('eixos').select('*').order('ordem')),
      q<Selo[]>(sb.from('selos').select('*').order('ordem')),
      q<{ certame_id: string }[]>(sb.from('criterios').select('certame_id')),
    ]);
    return { certames, eixos, selos, ncrit };
  }, []);
  const [edit, setEdit] = useState<Partial<Certame> | null>(null);
  const [copiar, setCopiar] = useState<Certame | null>(null);

  if (st.erro) return <Erro msg={st.erro} />;
  if (st.carregando || !st.data) return <Loading />;
  const { certames, eixos, selos, ncrit } = st.data;
  const atualizar = () => { invalidar(); st.recarregar(); recarregarBase(); };

  return (
    <>
      <div class="page-head">
        <div><h1>Certames</h1><p>Edições anuais do Prêmio: período, regulamento, eixos e faixas de selo</p></div>
        <button class="btn primary" onClick={() => setEdit({})}><Icon n="mais" />Novo certame</button>
      </div>
      {certames.length ? certames.map((c) => {
        const ex = eixos.filter((e) => e.certame_id === c.id);
        const sl = selos.filter((s) => s.certame_id === c.id);
        const n = ncrit.filter((x) => x.certame_id === c.id).length;
        return (
          <div class="card stack" key={c.id}>
            <div class="row between wrap">
              <div>
                <div class="row"><h2>{c.nome}</h2>{c.ativo && <span class="badge accent">Ativo</span>}</div>
                <p class="muted small" style={{ marginTop: 4 }}>{dataBR(c.data_inicio)} a {dataBR(c.data_fim)} · {n} critérios · {c.portaria || 'portaria não informada'}</p>
                {c.url_regulamento && <a class="small" href={c.url_regulamento} target="_blank" rel="noopener">Regulamento <Icon n="externo" style={{ width: 11, height: 11 }} /></a>}
              </div>
              <div class="row">
                <button class="btn sm" onClick={() => setCopiar(c)}><Icon n="copiar" />Copiar estrutura para…</button>
                <button class="btn sm" onClick={() => setEdit(c)}><Icon n="lapis" />Editar</button>
              </div>
            </div>
            <div class="grid g2">
              <ListaEixos certameId={c.id} eixos={ex} onChange={atualizar} />
              <ListaSelos certameId={c.id} selos={sl} onChange={atualizar} />
            </div>
          </div>
        );
      }) : <Empty icone="calendario">Nenhum certame cadastrado.</Empty>}

      {edit && <FormCertame c={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); atualizar(); }} />}
      {copiar && <FormCopiar origem={copiar} certames={certames.filter((x) => x.id !== copiar.id && !ncrit.some((k) => k.certame_id === x.id))}
        onClose={() => setCopiar(null)} onDone={() => { setCopiar(null); atualizar(); }} />}
    </>
  );
}

function FormCertame({ c, onClose, onSaved }: { c: Partial<Certame>; onClose: () => void; onSaved: () => void }) {
  const ano = new Date().getFullYear() + 1;
  const [f, setF] = useState({
    ano: String(c.ano ?? ano), nome: c.nome ?? `Prêmio CNJ de Qualidade ${ano}`, portaria: c.portaria ?? '', url_regulamento: c.url_regulamento ?? '',
    data_inicio: c.data_inicio ?? `${ano - 1}-07-01`, data_fim: c.data_fim ?? `${ano}-06-30`, ativo: c.ativo ?? false,
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  const salvar = async (e: Event) => {
    e.preventDefault(); setErro('');
    setSalvando(true);
    // ativar é uma operação à parte (ativar_certame troca o certame ativo numa transação, 030)
    const dados = { ano: Number(f.ano), nome: f.nome.trim(), portaria: f.portaria.trim() || null, url_regulamento: f.url_regulamento.trim() || null, data_inicio: f.data_inicio, data_fim: f.data_fim,
      ...(f.ativo ? {} : { ativo: false }) };
    const r = c.id ? await sb.from('certames').update(dados).eq('id', c.id).select('id').single() : await sb.from('certames').insert(dados).select('id').single();
    if (r.error) { setSalvando(false); setErro(msgErro(r.error)); return; }
    if (f.ativo && !c.ativo) {
      const a = await sb.rpc('ativar_certame', { p_certame: (r.data as { id: string }).id });
      if (a.error) { setSalvando(false); setErro(msgErro(a.error)); return; }
    }
    setSalvando(false);
    toast('Certame salvo.'); onSaved();
  };
  return (
    <Modal titulo={c.id ? 'Editar certame' : 'Novo certame'} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g3">
          <Field label="Ano"><input class="input" type="number" value={f.ano} onInput={set('ano')} /></Field>
          <div class="span2"><Field label="Nome"><input class="input" value={f.nome} onInput={set('nome')} /></Field></div>
          <Field label="Início do período"><input class="input" type="date" value={f.data_inicio} onInput={set('data_inicio')} /></Field>
          <Field label="Fim do período"><input class="input" type="date" value={f.data_fim} onInput={set('data_fim')} /></Field>
          <Field label="Certame ativo"><label class="check" style={{ height: 36 }}><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: (e.target as HTMLInputElement).checked })} />Em andamento</label></Field>
        </div>
        <Field label="Portaria / regulamento"><input class="input" value={f.portaria} onInput={set('portaria')} /></Field>
        <Field label="Link do regulamento"><input class="input" type="url" value={f.url_regulamento} onInput={set('url_regulamento')} /></Field>
      </form>
    </Modal>
  );
}

function ListaEixos({ certameId, eixos, onChange }: { certameId: string; eixos: Eixo[]; onChange: () => void }) {
  const [novo, setNovo] = useState('');
  const add = async () => {
    if (!novo.trim()) return;
    const { error } = await sb.from('eixos').insert({ certame_id: certameId, nome: novo.trim(), ordem: eixos.length + 1 });
    if (error) toast(msgErro(error), 'error'); else { setNovo(''); onChange(); }
  };
  return (
    <div class="stack" style={{ gap: 8 }}>
      <h4 class="muted">Eixos</h4>
      {eixos.map((e) => (
        <div class="row between" key={e.id}>
          <span><b>{e.ordem}.</b> {e.nome} <span class="faint small">{e.descricao}</span></span>
          <button class="btn ghost sm icon danger" aria-label="Excluir eixo" onClick={async () => {
            if (!confirm(`Excluir o eixo ${e.nome}? Os critérios ficarão sem eixo.`)) return;
            const { error } = await sb.from('eixos').delete().eq('id', e.id);
            if (error) toast(msgErro(error), 'error'); else onChange();
          }}><Icon n="lixo" /></button>
        </div>
      ))}
      <div class="row"><input class="input sm" placeholder="Novo eixo" value={novo} onInput={(e) => setNovo((e.target as HTMLInputElement).value)} /><button class="btn sm" onClick={add}>Adicionar</button></div>
    </div>
  );
}

function ListaSelos({ certameId, selos, onChange }: { certameId: string; selos: Selo[]; onChange: () => void }) {
  const [nome, setNome] = useState('');
  const [p, setP] = useState('');
  const add = async () => {
    if (!nome.trim() || p === '') return;
    const { error } = await sb.from('selos').insert({ certame_id: certameId, nome: nome.trim(), percentual_minimo: Number(p.replace(',', '.')), ordem: selos.length + 1 });
    if (error) toast(msgErro(error), 'error'); else { setNome(''); setP(''); onChange(); }
  };
  return (
    <div class="stack" style={{ gap: 8 }}>
      <h4 class="muted">Selos (percentual mínimo da pontuação máxima)</h4>
      {selos.map((s) => (
        <div class="row between" key={s.id}>
          <span class="row"><i style={{ width: 10, height: 10, borderRadius: 3, background: corSelo(s.nome) }} />{s.nome}</span>
          <span class="row">
            <input class="input sm num" style={{ width: 90 }} defaultValue={String(s.percentual_minimo)} aria-label={`Percentual mínimo ${s.nome}`}
              onChange={async (e) => {
                const v = Number((e.target as HTMLInputElement).value.replace(',', '.'));
                const { error } = await sb.from('selos').update({ percentual_minimo: v }).eq('id', s.id);
                if (error) toast(msgErro(error), 'error'); else { toast('Faixa atualizada.'); onChange(); }
              }} />%
            <button class="btn ghost sm icon danger" aria-label="Excluir selo" onClick={async () => {
              const { error } = await sb.from('selos').delete().eq('id', s.id);
              if (error) toast(msgErro(error), 'error'); else onChange();
            }}><Icon n="lixo" /></button>
          </span>
        </div>
      ))}
      <div class="row"><input class="input sm" placeholder="Selo" value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} />
        <input class="input sm" style={{ width: 80 }} placeholder="%" value={p} onInput={(e) => setP((e.target as HTMLInputElement).value)} />
        <button class="btn sm" onClick={add}>Adicionar</button></div>
    </div>
  );
}

function FormCopiar({ origem, certames, onClose, onDone }: { origem: Certame; certames: Certame[]; onClose: () => void; onDone: () => void }) {
  const [dest, setDest] = useState(certames[0]?.id ?? '');
  const [salvando, setSalvando] = useState(false);
  const ok = async () => {
    setSalvando(true);
    const { data, error } = await sb.rpc('copiar_certame', { p_origem: origem.id, p_destino: dest });
    setSalvando(false);
    if (error) toast(msgErro(error), 'error'); else { toast(`${data} critérios copiados.`); onDone(); }
  };
  return (
    <Modal titulo={`Copiar estrutura de ${origem.nome}`} onClose={onClose}
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} disabled={!dest} onClick={ok}>Copiar</Btn></>}>
      <p class="muted">Copia eixos, selos, sub-prêmios e critérios (com pontuações por ramo) para um certame vazio. Use para preparar a edição do ano seguinte e depois ajuste as mudanças da nova portaria.</p>
      {certames.length ? (
        <Field label="Certame de destino (sem critérios)">
          <select class="select" value={dest} onChange={(e) => setDest((e.target as HTMLSelectElement).value)}>{certames.map((c) => <option value={c.id}>{c.nome}</option>)}</select>
        </Field>
      ) : <div class="alert info small">Crie antes um novo certame (vazio) para receber a cópia.</div>}
    </Modal>
  );
}
