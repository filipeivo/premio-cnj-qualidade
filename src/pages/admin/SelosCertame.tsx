import { useState } from 'preact/hooks';
import { sb, msgErro } from '../../lib/supabase';
import type { Ramo, Selo, SeloFaixa } from '../../lib/types';
import { Btn, Field, Modal, toast, corSelo } from '../../components/ui';
import { Icon } from '../../components/icons';

/** Selos do certame por categoria (ramo + porte), como no regulamento (Art. 14 de 2024 em diante; art. 13 até 2023).
 *  Cada célula é uma linha de `selo_faixas`; é ela que `apurar_selos` usa. Sem faixa, o selo não é apurado na categoria. */

const PORTES: [string, string][] = [['grande', 'Grande porte'], ['medio', 'Médio porte'], ['pequeno', 'Pequeno porte']];
const ORDEM_PORTE: Record<string, number> = { grande: 1, medio: 2, pequeno: 3 };
const nomePorte = (p: string | null) => (p ? PORTES.find((x) => x[0] === p)?.[1] ?? p : 'Ramo inteiro');
const pct = (v: number | string) => `${String(Number(v)).replace('.', ',')}%`;
const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.')));

type Cat = { ramo: string; porte: string | null };
const chave = (c: Cat) => `${c.ramo}|${c.porte ?? ''}`;

/** Onde a colocação é contada (mesma regra de `apurar_selos`). */
const onde = (f: Pick<SeloFaixa, 'escopo' | 'porte'>) =>
  f.escopo === 'geral' ? 'entre todos' : f.escopo === 'ramo' || f.porte == null ? 'no ramo' : 'na categoria';

/** Texto da alternativa por colocação: com piso, "ou"; sem piso (até 2023 e Excelência), a colocação também é exigida. */
function alternativa(f: SeloFaixa) {
  if (f.colocacao == null) return null;
  return f.piso != null
    ? `ou até ${f.colocacao}º ${onde(f)} com ≥ ${pct(f.piso)}`
    : `e até ${f.colocacao}º ${onde(f)}`;
}

export default function SelosCertame({ certameId, selos, faixas, ramos, onChange }: {
  certameId: string; selos: Selo[]; faixas: SeloFaixa[]; ramos: Ramo[]; onChange: () => void;
}) {
  const [extras, setExtras] = useState<Cat[]>([]);
  const [novaCat, setNovaCat] = useState<Cat>({ ramo: ramos[0]?.codigo ?? '', porte: null });
  const [editFaixa, setEditFaixa] = useState<{ selo: Selo; cat: Cat; f: SeloFaixa | null } | null>(null);
  const [editSelo, setEditSelo] = useState<Partial<Selo> | null>(null);

  const ordRamo = (r: string) => ramos.find((x) => x.codigo === r)?.ordem ?? 99;
  const vistas = new Map<string, Cat>();
  for (const f of faixas) vistas.set(chave(f), { ramo: f.ramo, porte: f.porte });
  for (const c of extras) vistas.set(chave(c), c);
  const cats = [...vistas.values()].sort((a, b) =>
    ordRamo(a.ramo) - ordRamo(b.ramo) || (ORDEM_PORTE[a.porte ?? ''] ?? 9) - (ORDEM_PORTE[b.porte ?? ''] ?? 9));
  const nRamo = (r: string) => cats.filter((c) => c.ramo === r).length;
  const faixa = (s: Selo, c: Cat) => faixas.find((f) => f.selo_id === s.id && chave(f) === chave(c)) ?? null;

  const addCat = () => {
    if (!novaCat.ramo) return;
    if (vistas.has(chave(novaCat))) { toast('Essa categoria já está na tabela.', 'error'); return; }
    setExtras([...extras, { ...novaCat }]);
  };

  return (
    <div class="stack" style={{ gap: 10 }}>
      <div class="row between wrap">
        <h4 class="muted">Selos por categoria (ramo e porte)</h4>
        <div class="row wrap">
          {selos.map((s) => (
            <button class="badge" style={{ cursor: 'pointer' }} key={s.id} title="Editar selo" onClick={() => setEditSelo(s)}>
              <i class="dot" style={{ background: corSelo(s.nome) }} />{s.nome}
            </button>
          ))}
          <button class="btn sm" onClick={() => setEditSelo({ certame_id: certameId, nome: '', percentual_minimo: 0, ordem: selos.length + 1 })}>
            <Icon n="mais" />Selo
          </button>
        </div>
      </div>

      {selos.length ? (
        <div class="table-wrap">
          <table class="t">
            <thead>
              <tr>
                <th>Ramo</th><th>Porte</th>
                {selos.map((s) => <th key={s.id}><span class="row" style={{ gap: 6 }}><i class="dot" style={{ width: 8, height: 8, borderRadius: 2, background: corSelo(s.nome) }} />{s.nome}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {cats.map((c, i) => {
                const primeira = i === 0 || cats[i - 1].ramo !== c.ramo;
                return (
                  <tr key={chave(c)}>
                    {primeira && <td rowSpan={nRamo(c.ramo)} style={{ verticalAlign: 'top' }}><b>{ramos.find((r) => r.codigo === c.ramo)?.nome ?? c.ramo}</b></td>}
                    <td class="muted">{nomePorte(c.porte)}</td>
                    {selos.map((s) => {
                      const f = faixa(s, c);
                      const alt = f && alternativa(f);
                      return (
                        <td key={s.id} class="cel-faixa" tabIndex={0} title={f?.dispositivo ?? 'Sem faixa: o selo não é apurado nesta categoria. Clique para cadastrar.'}
                          onClick={() => setEditFaixa({ selo: s, cat: c, f })}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEditFaixa({ selo: s, cat: c, f }); } }}>
                          {f ? (<>
                            <b class="num">&gt; {pct(f.acima_de)}</b>
                            {alt && <span class="sub">{alt}</span>}
                          </>) : <span class="faint">—</span>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {!cats.length && <tr><td colSpan={selos.length + 2} class="muted">Nenhuma faixa cadastrada. Adicione as categorias do regulamento abaixo.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : <p class="muted small">Cadastre os selos da edição (ex.: Diamante, Ouro, Prata).</p>}

      <p class="faint small">
        “&gt; X%” = pontuação relativa acima do limiar. Com piso, a colocação é alternativa (“ou até Nº com ≥ Y%”);
        sem piso (até 2023 e Excelência), a colocação também é exigida (“e até Nº”). Clique numa célula para editar.
      </p>

      {selos.length > 0 && (
        <div class="row wrap">
          <select class="select sm" style={{ width: 'auto' }} aria-label="Ramo da nova categoria" value={novaCat.ramo} onChange={(e) => setNovaCat({ ...novaCat, ramo: (e.target as HTMLSelectElement).value })}>
            {ramos.map((r) => <option value={r.codigo} key={r.codigo}>{r.nome}</option>)}
          </select>
          <select class="select sm" style={{ width: 'auto' }} aria-label="Porte da nova categoria" value={novaCat.porte ?? ''} onChange={(e) => setNovaCat({ ...novaCat, porte: (e.target as HTMLSelectElement).value || null })}>
            <option value="">Ramo inteiro (sem porte)</option>
            {PORTES.map(([v, n]) => <option value={v} key={v}>{n}</option>)}
          </select>
          <button class="btn sm" onClick={addCat}>Adicionar categoria</button>
        </div>
      )}

      {editFaixa && <FormFaixa {...editFaixa} ramo={ramos.find((r) => r.codigo === editFaixa.cat.ramo)?.nome ?? editFaixa.cat.ramo}
        onClose={() => setEditFaixa(null)} onSaved={() => { setEditFaixa(null); onChange(); }} />}
      {editSelo && <FormSelo s={editSelo} nFaixas={faixas.filter((f) => f.selo_id === editSelo.id).length}
        onClose={() => setEditSelo(null)} onSaved={() => { setEditSelo(null); onChange(); }} />}
    </div>
  );
}

function FormFaixa({ selo, cat, f, ramo, onClose, onSaved }: {
  selo: Selo; cat: Cat; f: SeloFaixa | null; ramo: string; onClose: () => void; onSaved: () => void;
}) {
  const [v, setV] = useState({
    acima_de: f ? String(Number(f.acima_de)) : '', colocacao: f?.colocacao != null ? String(f.colocacao) : '',
    piso: f?.piso != null ? String(Number(f.piso)) : '', escopo: f?.escopo ?? 'categoria', dispositivo: f?.dispositivo ?? '',
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof v) => (e: Event) => setV({ ...v, [k]: (e.target as HTMLInputElement).value });

  const salvar = async (e: Event) => {
    e.preventDefault(); setErro('');
    const acima = num(v.acima_de), col = num(v.colocacao), piso = num(v.piso);
    if (acima == null || isNaN(acima) || acima < 0 || acima > 100) { setErro('Informe o limiar entre 0 e 100%.'); return; }
    if (col != null && (!Number.isInteger(col) || col < 1)) { setErro('A colocação deve ser um número inteiro a partir de 1.'); return; }
    if (piso != null && (isNaN(piso) || piso < 0 || piso > 100)) { setErro('O piso deve ficar entre 0 e 100%.'); return; }
    if (piso != null && col == null) { setErro('O piso só vale com a colocação alternativa.'); return; }
    const dados = { acima_de: acima, colocacao: col, piso, escopo: v.escopo, dispositivo: v.dispositivo.trim() || null };
    setSalvando(true);
    const { error } = f
      ? await sb.from('selo_faixas').update(dados).eq('id', f.id)
      : await sb.from('selo_faixas').insert({ ...dados, selo_id: selo.id, ramo: cat.ramo, porte: cat.porte });
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Faixa salva.'); onSaved(); }
  };
  const excluir = async () => {
    if (!f || !confirm(`Excluir a faixa ${selo.nome} de ${ramo} – ${nomePorte(cat.porte)}? O selo deixa de ser apurado nessa categoria.`)) return;
    const { error } = await sb.from('selo_faixas').delete().eq('id', f.id);
    if (error) toast(msgErro(error), 'error'); else { toast('Faixa excluída.'); onSaved(); }
  };

  return (
    <Modal titulo={`${selo.nome} · ${ramo} – ${nomePorte(cat.porte)}`} onClose={onClose}
      rodape={<>
        {f && <button class="btn danger" style={{ marginRight: 'auto' }} onClick={excluir}><Icon n="lixo" />Excluir faixa</button>}
        <button class="btn" onClick={onClose}>Cancelar</button>
        <Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn>
      </>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g3">
          <Field label="Acima de (%)" dica="Pontuação relativa estritamente superior">
            <input class="input num" inputMode="decimal" value={v.acima_de} onInput={set('acima_de')} />
          </Field>
          <Field label="Colocação (até a Nª)" dica="Vazio = só o limiar">
            <input class="input num" inputMode="numeric" value={v.colocacao} onInput={set('colocacao')} />
          </Field>
          <Field label="Piso da colocação (%)" dica="Com piso: “ou”; sem piso: “e”">
            <input class="input num" inputMode="decimal" value={v.piso} onInput={set('piso')} />
          </Field>
        </div>
        <div class="grid g2">
          <Field label="Colocação contada">
            <select class="select" value={v.escopo} onChange={set('escopo')}>
              <option value="categoria">Na categoria (ramo + porte)</option>
              <option value="ramo">No ramo inteiro</option>
              <option value="geral">Entre todos os tribunais</option>
            </select>
          </Field>
          <Field label="Dispositivo"><input class="input" placeholder="Art. 14, I, a" value={v.dispositivo} onInput={set('dispositivo')} /></Field>
        </div>
      </form>
    </Modal>
  );
}

function FormSelo({ s, nFaixas, onClose, onSaved }: { s: Partial<Selo>; nFaixas: number; onClose: () => void; onSaved: () => void }) {
  const [nome, setNome] = useState(s.nome ?? '');
  const [ordem, setOrdem] = useState(String(s.ordem ?? 1));
  const [padrao, setPadrao] = useState(String(Number(s.percentual_minimo ?? 0)));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const salvar = async (e: Event) => {
    e.preventDefault(); setErro('');
    const p = num(padrao), o = num(ordem);
    if (!nome.trim()) { setErro('Informe o nome do selo.'); return; }
    if (p == null || isNaN(p) || p < 0 || p > 100) { setErro('O percentual padrão deve ficar entre 0 e 100%.'); return; }
    const dados = { nome: nome.trim(), ordem: o ?? 1, percentual_minimo: p };
    setSalvando(true);
    const { error } = s.id
      ? await sb.from('selos').update(dados).eq('id', s.id)
      : await sb.from('selos').insert({ ...dados, certame_id: s.certame_id });
    setSalvando(false);
    if (error) setErro(msgErro(error)); else { toast('Selo salvo.'); onSaved(); }
  };
  const excluir = async () => {
    if (!s.id || !confirm(`Excluir o selo ${s.nome}${nFaixas ? ` e as ${nFaixas} faixas dele` : ''}?`)) return;
    const { error } = await sb.from('selos').delete().eq('id', s.id);
    if (error) toast(msgErro(error), 'error'); else { toast('Selo excluído.'); onSaved(); }
  };

  return (
    <Modal titulo={s.id ? `Selo ${s.nome}` : 'Novo selo'} onClose={onClose}
      rodape={<>
        {s.id && <button class="btn danger" style={{ marginRight: 'auto' }} onClick={excluir}><Icon n="lixo" />Excluir selo</button>}
        <button class="btn" onClick={onClose}>Cancelar</button>
        <Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn>
      </>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g3">
          <div class="span2"><Field label="Nome"><input class="input" value={nome} onInput={(e) => setNome((e.target as HTMLInputElement).value)} /></Field></div>
          <Field label="Ordem" dica="1 = selo mais alto"><input class="input num" inputMode="numeric" value={ordem} onInput={(e) => setOrdem((e.target as HTMLInputElement).value)} /></Field>
        </div>
        <Field label="Percentual padrão (%)" dica="Usado só na projeção de tribunais de ramo sem faixa cadastrada. A apuração oficial usa as faixas por categoria.">
          <input class="input num" inputMode="decimal" value={padrao} onInput={(e) => setPadrao((e.target as HTMLInputElement).value)} />
        </Field>
      </form>
    </Modal>
  );
}
