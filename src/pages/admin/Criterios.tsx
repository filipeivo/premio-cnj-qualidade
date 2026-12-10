import { useState } from 'preact/hooks';
import { useApp, useAsync } from '../../lib/app';
import { sb, msgErro } from '../../lib/supabase';
import { getEstrutura, getRamos, invalidar } from '../../lib/data';
import { FONTE, num, rotuloCriterio, TEMPORALIDADE } from '../../lib/format';
import { baixarCSV, lerArquivo, mapearCabecalho, normNumero, type Celula } from '../../lib/planilha';
import type { Criterio, Estrutura, FonteMedicao, Preenchimento, Ramo, Temporalidade } from '../../lib/types';
import { Btn, Empty, Erro, Field, Loading, Modal, NomeCriterio, toast } from '../../components/ui';
import { corSerie } from '../../components/charts/base';
import { Icon } from '../../components/icons';

export default function AdminCriterios() {
  const { certame } = useApp();
  const st = useAsync(async () => {
    if (!certame) return null;
    invalidar('estrutura:' + certame.id);
    const [est, ramos] = await Promise.all([getEstrutura(certame.id), getRamos()]);
    return { est, ramos };
  }, [certame?.id]);
  const [edit, setEdit] = useState<Partial<Criterio> | null>(null);
  const [filtro, setFiltro] = useState('');
  const [msgImport, setMsgImport] = useState('');
  const [fonteFiltro, setFonteFiltro] = useState<FonteMedicao | ''>('');
  const [fontes, setFontes] = useState<Record<string, FonteMedicao>>({});

  if (!certame) return <Empty icone="calendario">Cadastre um certame primeiro.</Empty>;
  if (st.erro) return <Erro msg={st.erro} />;
  if (st.carregando || !st.data) return <Loading />;
  const { est, ramos } = st.data;
  const atualizar = () => { invalidar(); st.recarregar(); };
  const eixoIdx = new Map(est.eixos.map((e, i) => [e.id, i]));
  const subNome = new Map(est.subpremios.map((s) => [s.id, s.nome]));
  const fonteDe = (c: Criterio): FonteMedicao => fontes[c.id] ?? c.fonte ?? 'manual';
  const lista = est.criterios.filter((c) => (!filtro || [c.codigo, c.referencia, c.apelido, c.titulo].join(' ').toLowerCase().includes(filtro.toLowerCase()))
    && (!fonteFiltro || fonteDe(c) === fonteFiltro));
  const mudarFonte = async (c: Criterio, fonte: FonteMedicao) => {
    const { error } = await sb.from('criterios').update({ fonte }).eq('id', c.id);
    if (error) { toast(msgErro(error), 'error'); return; }
    setFontes((f) => ({ ...f, [c.id]: fonte }));
    invalidar('estrutura:'); invalidar('painel:');
    toast(`${rotuloCriterio(c)}: fonte ${FONTE[fonte]}.`);
  };
  // total do ramo (regra geral; exceções por tribunal superior não entram) com teto por requisito
  const totais = ramos.map((r) => {
    const por = new Map<string, number>();
    for (const c of est.criterios.filter((c) => !c.subpremio_id && c.ativo)) {
      const g = c.requisito_id ?? c.id;
      por.set(g, (por.get(g) ?? 0) + Number(c.criterio_ramos.find((x) => x.ramo === r.codigo)?.pontuacao_maxima ?? 0));
    }
    let t = 0;
    for (const [g, v] of por) { const teto = est.requisitos.find((q) => q.id === g)?.teto; t += teto == null ? v : Math.min(v, teto); }
    return { r, t };
  });

  const exportar = () => baixarCSV(`criterios-${certame.ano}.csv`, [
    ['codigo', 'codigo_anterior', 'referencia', 'requisito', 'item', 'apelido', 'titulo', 'eixo', 'subpremio', 'descricao', 'regras', 'comprovacao', 'periodo_referencia', 'temporalidade', 'unidade_medida', 'preenchimento', 'fonte', ...ramos.map((r) => r.codigo)],
    ...est.criterios.map((c) => [c.codigo, c.codigo_anterior ?? '', c.referencia ?? '', est.requisitos.find((r) => r.id === c.requisito_id)?.codigo ?? '', c.item ?? '', c.apelido ?? '',
      c.titulo, est.eixos.find((e) => e.id === c.eixo_id)?.nome ?? '', c.subpremio_id ? subNome.get(c.subpremio_id) ?? '' : '',
      c.descricao ?? '', c.regras ?? '', c.comprovacao ?? '', c.periodo_texto ?? '', c.temporalidade, c.unidade_medida, c.preenchimento, fonteDe(c),
      ...ramos.map((r) => c.criterio_ramos.find((x) => x.ramo === r.codigo)?.pontuacao_maxima ?? '')]),
  ]);

  const importar = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    (e.target as HTMLInputElement).value = '';
    if (!f) return;
    try {
      const n = await importarCriterios(await lerArquivo(f), est, ramos);
      setMsgImport(`${n} critério(s) importado(s)/atualizado(s).`); atualizar();
    } catch (err) { setMsgImport('Erro: ' + msgErro(err)); }
  };

  return (
    <>
      <div class="page-head">
        <div><h1>Critérios · {certame.nome}</h1><p>Tabela fato do certame: regras, temporalidade, ramos sujeitos e pontuação máxima por ramo</p></div>
        <div class="row wrap">
          <button class="btn" onClick={exportar}><Icon n="download" />Exportar CSV</button>
          <label class="btn"><Icon n="upload" />Importar CSV/XLSX<input type="file" class="sr-only" accept=".csv,.xlsx,.txt" onChange={importar} /></label>
          <button class="btn primary" onClick={() => setEdit({ certame_id: certame.id, criterio_ramos: [] })}><Icon n="mais" />Novo critério</button>
        </div>
      </div>
      {msgImport && <div class={'alert ' + (msgImport.startsWith('Erro') ? 'error' : 'ok')}>{msgImport}</div>}
      <div class="row wrap">
        <input class="input sm" style={{ width: 260 }} placeholder="Filtrar critérios" value={filtro} onInput={(e) => setFiltro((e.target as HTMLInputElement).value)} />
        <select class="select sm" style={{ width: 'auto' }} aria-label="Filtrar pela fonte da medição" value={fonteFiltro} onChange={(e) => setFonteFiltro((e.target as HTMLSelectElement).value as FonteMedicao | '')}>
          <option value="">Todas as fontes</option>{Object.entries(FONTE).map(([k, v]) => <option value={k}>{v}</option>)}
        </select>
        {totais.filter((x) => x.t > 0).map((x) => <span class="badge" key={x.r.codigo}>{x.r.nome}: {num(x.t)} pts</span>)}
      </div>
      <div class="card flush">
        {lista.length ? (
          <div class="table-wrap"><table class="t">
            <thead><tr><th>Critério</th><th>Eixo</th><th>Temporalidade</th><th>Fonte da medição</th><th>Ramos · pontos</th><th /></tr></thead>
            <tbody>{lista.map((c) => {
              const ei = c.eixo_id ? eixoIdx.get(c.eixo_id) ?? -1 : -1;
              return (
                <tr key={c.id} style={{ opacity: c.ativo ? 1 : 0.55 }}>
                  <td style={{ minWidth: 280 }}><NomeCriterio c={c} />{c.subpremio_id && <span class="badge" style={{ marginLeft: 6 }}>{subNome.get(c.subpremio_id)}</span>}<span class="sub">{c.titulo}</span></td>
                  <td class="nowrap"><span class="status"><i style={{ width: 8, height: 8, borderRadius: 2, background: ei >= 0 ? corSerie(ei) : 'var(--neutral)' }} />{ei >= 0 ? est.eixos[ei].nome : '—'}</span></td>
                  <td>{TEMPORALIDADE[c.temporalidade]}</td>
                  <td>
                    <select class="select sm" style={{ width: 'auto' }} value={fonteDe(c)} aria-label={`Fonte da medição de ${rotuloCriterio(c)}`}
                      onChange={(e) => mudarFonte(c, (e.target as HTMLSelectElement).value as FonteMedicao)}>
                      {Object.entries(FONTE).map(([k, v]) => <option value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td class="small">{c.criterio_ramos.map((r) => `${ramos.find((x) => x.codigo === r.ramo)?.nome.replace('Justiça ', '') ?? r.ramo}: ${num(Number(r.pontuacao_maxima))}`).join(' · ') || <span class="faint">nenhum ramo</span>}</td>
                  <td class="nowrap" style={{ textAlign: 'right' }}>
                    <button class="btn ghost sm icon" aria-label="Editar" onClick={() => setEdit(c)}><Icon n="lapis" /></button>
                    <button class="btn ghost sm icon danger" aria-label="Excluir" onClick={async () => {
                      if (!confirm(`Excluir ${c.codigo}? Todas as medições e acompanhamentos deste critério em todos os tribunais serão apagados.`)) return;
                      const { error } = await sb.from('criterios').delete().eq('id', c.id);
                      if (error) toast(msgErro(error), 'error'); else { toast('Critério excluído.'); atualizar(); }
                    }}><Icon n="lixo" /></button>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        ) : <Empty icone="regua">Nenhum critério. Cadastre manualmente, importe uma planilha ou copie a estrutura de outro certame.</Empty>}
      </div>
      <p class="small faint">Importação: colunas codigo (ID anual, ex.: 2026.GOV.09.I.a), titulo, eixo, subpremio, descricao, regras, temporalidade, unidade_medida, preenchimento; opcionais fonte (manual, datajud ou tribunal), codigo_anterior (ID do ano anterior), referencia, requisito, item, apelido, comprovacao; e uma coluna por ramo ({ramos.map((r) => r.codigo).join(', ')}) com a pontuação máxima. Critérios com o mesmo código são atualizados.</p>
      {edit && <FormCriterio c={edit} est={est} ramos={ramos} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); atualizar(); }} />}
    </>
  );
}

async function importarCriterios(dados: Celula[][], est: Estrutura, ramos: Ramo[]): Promise<number> {
  if (dados.length < 2) throw new Error('Planilha vazia.');
  const cab = dados[0].map((c) => String(c ?? '').trim().toLowerCase());
  const m = mapearCabecalho(dados[0]);
  const col = (n: string) => cab.indexOf(n);
  if (!('codigo' in m) || col('titulo') < 0) throw new Error('As colunas "codigo" e "titulo" são obrigatórias.');
  const TEMP = Object.keys(TEMPORALIDADE);
  let n = 0;
  for (const l of dados.slice(1)) {
    const v = (k: string) => { const i = col(k); return i >= 0 ? String(l[i] ?? '').trim() : ''; };
    const codigo = String(l[m.codigo] ?? '').trim();
    if (!codigo) continue;
    const eixo = est.eixos.find((e) => e.nome.toLowerCase() === v('eixo').toLowerCase());
    const sub = est.subpremios.find((s) => s.nome.toLowerCase() === v('subpremio').toLowerCase());
    const temporalidade = TEMP.includes(v('temporalidade').toLowerCase()) ? v('temporalidade').toLowerCase() : 'anual';
    const dados = {
      certame_id: est.certame.id, codigo, titulo: v('titulo') || codigo, eixo_id: eixo?.id ?? null, subpremio_id: sub?.id ?? null,
      descricao: v('descricao') || null, regras: v('regras') || null, temporalidade,
      ...(col('referencia') >= 0 ? { referencia: v('referencia') || null } : {}),
      ...(col('codigo_anterior') >= 0 ? { codigo_anterior: v('codigo_anterior') || null } : {}),
      ...(col('apelido') >= 0 ? { apelido: v('apelido') || null } : {}),
      ...(col('comprovacao') >= 0 ? { comprovacao: v('comprovacao') || null } : {}),
      ...(col('item') >= 0 ? { item: v('item') || null } : {}),
      ...(col('requisito') >= 0 ? { requisito_id: est.requisitos.find((r) => r.codigo === v('requisito'))?.id ?? null } : {}),
      unidade_medida: v('unidade_medida') || 'pontos', preenchimento: v('preenchimento').toLowerCase().startsWith('import') ? 'importacao' : 'manual',
      ...(col('fonte') >= 0 ? { fonte: (['manual', 'datajud', 'tribunal'].includes(v('fonte').toLowerCase()) ? v('fonte').toLowerCase() : 'manual') } : {}),
    };
    const existente = est.criterios.find((c) => c.codigo === codigo && (c.subpremio_id ?? null) === (sub?.id ?? null));
    const { data, error } = existente
      ? await sb.from('criterios').update(dados).eq('id', existente.id).select('id').single()
      : await sb.from('criterios').insert({ ...dados, ordem: (est.criterios.length + n + 1) * 10 }).select('id').single();
    if (error) throw new Error(`${codigo}: ${msgErro(error)}`);
    const id = (data as { id: string }).id;
    const linhasRamo = ramos.map((r) => ({ ramo: r.codigo, p: normNumero(l[col(r.codigo)] ?? null) })).filter((x) => col(x.ramo) >= 0);
    if (linhasRamo.length) {
      await sb.from('criterio_ramos').delete().eq('criterio_id', id);
      const ins = linhasRamo.filter((x) => x.p != null).map((x) => ({ criterio_id: id, ramo: x.ramo, pontuacao_maxima: x.p }));
      if (ins.length) { const { error: e2 } = await sb.from('criterio_ramos').insert(ins); if (e2) throw new Error(`${codigo}: ${msgErro(e2)}`); }
    }
    n++;
  }
  return n;
}

function FormCriterio({ c, est, ramos, onClose, onSaved }: { c: Partial<Criterio>; est: Estrutura; ramos: Ramo[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    codigo: c.codigo ?? '', apelido: c.apelido ?? '', titulo: c.titulo ?? '', eixo_id: c.eixo_id ?? est.eixos[0]?.id ?? '', subpremio_id: c.subpremio_id ?? '',
    descricao: c.descricao ?? '', regras: c.regras ?? '', temporalidade: (c.temporalidade ?? 'anual') as Temporalidade,
    unidade_medida: c.unidade_medida ?? 'pontos', preenchimento: (c.preenchimento ?? 'manual') as Preenchimento, fonte: (c.fonte ?? 'manual') as FonteMedicao,
    ordem: String(c.ordem ?? (est.criterios.length + 1) * 10), ativo: c.ativo ?? true,
  });
  const [pts, setPts] = useState<Record<string, string>>(Object.fromEntries((c.criterio_ramos ?? []).map((r) => [r.ramo, String(r.pontuacao_maxima)])));
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  const salvar = async (e: Event) => {
    e.preventDefault(); setErro('');
    if (!f.codigo.trim() || !f.titulo.trim()) { setErro('Código e título são obrigatórios.'); return; }
    setSalvando(true);
    const dados = {
      certame_id: est.certame.id, codigo: f.codigo.trim(), apelido: f.apelido.trim() || null, titulo: f.titulo.trim(), eixo_id: f.eixo_id || null, subpremio_id: f.subpremio_id || null,
      descricao: f.descricao.trim() || null, regras: f.regras.trim() || null, temporalidade: f.temporalidade, unidade_medida: f.unidade_medida.trim() || 'pontos',
      preenchimento: f.preenchimento, fonte: f.fonte, ordem: Number(f.ordem) || 0, ativo: f.ativo,
    };
    const r = c.id ? await sb.from('criterios').update(dados).eq('id', c.id).select('id').single() : await sb.from('criterios').insert(dados).select('id').single();
    if (r.error) { setSalvando(false); setErro(msgErro(r.error)); return; }
    const id = (r.data as { id: string }).id;
    const ins = Object.entries(pts).filter(([, v]) => v !== '' && normNumero(v) != null).map(([ramo, v]) => ({ criterio_id: id, ramo, pontuacao_maxima: normNumero(v) }));
    const d = await sb.from('criterio_ramos').delete().eq('criterio_id', id);
    const i2 = ins.length ? await sb.from('criterio_ramos').insert(ins) : { error: null };
    setSalvando(false);
    if (d.error || i2.error) setErro(msgErro(d.error || i2.error)); else { toast('Critério salvo.'); onSaved(); }
  };

  return (
    <Modal titulo={c.id ? `Editar ${rotuloCriterio({ codigo: c.codigo ?? '', apelido: c.apelido })}` : 'Novo critério'} onClose={onClose} largo
      rodape={<><button class="btn" onClick={onClose}>Cancelar</button><Btn class="btn primary" carregando={salvando} onClick={salvar}>Salvar</Btn></>}>
      <form onSubmit={salvar} class="stack">
        {erro && <div class="alert error">{erro}</div>}
        <div class="grid g3">
          <Field label="Código (ID)"><input class="input" value={f.codigo} onInput={set('codigo')} placeholder="2026.GOV.09.I.a" /></Field>
          <Field label="Apelido" dica="Nome curto, de preferência até 3 palavras"><input class="input" value={f.apelido} onInput={set('apelido')} placeholder="Priorização 1G" /></Field>
          <Field label="Título"><input class="input" value={f.titulo} onInput={set('titulo')} /></Field>
          <Field label="Eixo"><select class="select" value={f.eixo_id} onChange={set('eixo_id')}><option value="">— sem eixo —</option>{est.eixos.map((e) => <option value={e.id}>{e.nome}</option>)}</select></Field>
          <Field label="Sub-prêmio (se for critério interno dele)"><select class="select" value={f.subpremio_id} onChange={set('subpremio_id')}><option value="">— Prêmio CNJ de Qualidade —</option>{est.subpremios.map((s) => <option value={s.id}>{s.nome}</option>)}</select></Field>
          <Field label="Temporalidade"><select class="select" value={f.temporalidade} onChange={set('temporalidade')}>{Object.entries(TEMPORALIDADE).map(([k, v]) => <option value={k}>{v}</option>)}</select></Field>
          <Field label="Unidade de medida"><input class="input" value={f.unidade_medida} onInput={set('unidade_medida')} placeholder="pontos, %, dias…" /></Field>
          <Field label="Fonte da medição" dica="Quem informa a pontuação na medição do período"><select class="select" value={f.fonte} onChange={set('fonte')}>{Object.entries(FONTE).map(([k, v]) => <option value={k}>{v}</option>)}</select></Field>
          <Field label="Ordem"><input class="input" type="number" value={f.ordem} onInput={set('ordem')} /></Field>
        </div>
        <Field label="Descrição"><textarea class="textarea" rows={3} value={f.descricao} onInput={set('descricao')} /></Field>
        <Field label="Regras de medição e pontuação"><textarea class="textarea" rows={4} value={f.regras} onInput={set('regras')} /></Field>
        <div>
          <span class="small muted" style={{ fontWeight: 500 }}>Ramos sujeitos ao critério e pontuação máxima (deixe vazio se não se aplica)</span>
          <div class="grid g3" style={{ marginTop: 8 }}>
            {ramos.map((r) => (
              <Field label={r.nome} key={r.codigo}><input class="input" inputMode="decimal" value={pts[r.codigo] ?? ''} onInput={(e) => setPts({ ...pts, [r.codigo]: (e.target as HTMLInputElement).value })} /></Field>
            ))}
          </div>
        </div>
        <label class="check"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: (e.target as HTMLInputElement).checked })} />Critério ativo neste certame</label>
      </form>
    </Modal>
  );
}
