import { useState } from 'preact/hooks';
import { useApp, useAsync } from '../../lib/app';
import { sb, msgErro } from '../../lib/supabase';
import { getEstrutura, getRamos, invalidar } from '../../lib/data';
import { FONTE, num, rotuloCriterio, TEMPORALIDADE } from '../../lib/format';
import { baixarCSV, lerArquivo, mapearCabecalho, normNumero, type Celula } from '../../lib/planilha';
import type { Criterio, Estrutura, FonteMedicao, Preenchimento, Ramo, Temporalidade, TipoIndicador } from '../../lib/types';
import { TIPO_INDICADOR } from '../../lib/indicador';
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
            <thead><tr><th>Critério</th><th>Eixo</th><th>Temporalidade</th><th>Fonte da medição</th><th>Indicador</th><th>Ramos · pontos</th><th /></tr></thead>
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
                  <td class="small nowrap">{c.criterio_indicadores
                    ? <>{c.criterio_indicadores.tipo === 'faixas' ? `${c.criterio_faixas?.length ?? 0} faixa(s) · ${c.criterio_indicadores.unidade}` : c.criterio_indicadores.tipo === 'sim_nao' ? 'Sim/não' : 'Manual'}
                      <span class="sub">{c.criterio_indicadores.revisado_em ? '✓ conferido' : 'a conferir'}</span></>
                    : <span class="faint">—</span>}</td>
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

interface FaixaEd { ramo: string; minimo: string; minIncl: boolean; maximo: string; maxIncl: boolean; pontos: string }
const txtNum = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));

function FormCriterio({ c, est, ramos, onClose, onSaved }: { c: Partial<Criterio>; est: Estrutura; ramos: Ramo[]; onClose: () => void; onSaved: () => void }) {
  const { perfil } = useApp();
  const ind0 = c.criterio_indicadores ?? null;
  const [ind, setInd] = useState({
    ativo: !!ind0, nome: ind0?.nome ?? '', unidade: ind0?.unidade ?? '%', tipo: (ind0?.tipo ?? 'faixas') as TipoIndicador,
    sentido: ind0?.sentido ?? 'maior_melhor', casas: String(ind0?.casas_decimais ?? 2), fonte: ind0?.fonte ?? '',
    formula: ind0?.formula ?? '', observacao: ind0?.observacao ?? '', revisado: !!ind0?.revisado_em,
  });
  const [faixas, setFaixas] = useState<FaixaEd[]>([...(c.criterio_faixas ?? [])].sort((a, b) => (a.ramo ?? '').localeCompare(b.ramo ?? '') || a.ordem - b.ordem)
    .map((f) => ({ ramo: f.ramo ?? '', minimo: txtNum(f.minimo), minIncl: f.minimo_incluso, maximo: txtNum(f.maximo), maxIncl: f.maximo_incluso, pontos: txtNum(f.pontos) })));
  const setI = (k: keyof typeof ind) => (e: Event) => setInd({ ...ind, [k]: (e.target as HTMLInputElement).value });
  const setFx = (i: number, k: keyof FaixaEd, v: string | boolean) => setFaixas(faixas.map((f, j) => (j === i ? { ...f, [k]: v } : f)));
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
    if (d.error || i2.error) { setSalvando(false); setErro(msgErro(d.error || i2.error)); return; }
    const e3 = await salvarIndicador(id);
    setSalvando(false);
    if (e3) setErro(e3); else { toast('Critério salvo.'); onSaved(); }
  };

  /** Grava indicador e faixas e recalcula as medições que usam o valor do indicador. Devolve a mensagem de erro, se houver. */
  const salvarIndicador = async (id: string): Promise<string | null> => {
    if (!ind.ativo) {
      if (!ind0) return null;
      const r1 = await sb.from('criterio_faixas').delete().eq('criterio_id', id);
      const r2 = await sb.from('criterio_indicadores').delete().eq('criterio_id', id);
      return r1.error || r2.error ? msgErro(r1.error || r2.error) : null;
    }
    if (!ind.nome.trim()) return 'Informe o nome do indicador.';
    let linhas: Record<string, unknown>[] = [];
    if (ind.tipo === 'sim_nao') linhas = [{ criterio_id: id, ramo: null, minimo: 1, minimo_incluso: true, maximo: 1, maximo_incluso: true, pontos: null, ordem: 1 }];
    if (ind.tipo === 'faixas') {
      for (const [i, f] of faixas.entries()) {
        const mi = normNumero(f.minimo), ma = normNumero(f.maximo), p = f.pontos.trim() === '' ? null : normNumero(f.pontos);
        if ((f.minimo && mi == null) || (f.maximo && ma == null) || (f.pontos.trim() && p == null)) return `Faixa ${i + 1}: número inválido.`;
        if (mi == null && ma == null) return `Faixa ${i + 1}: informe o limite inferior, o superior ou ambos.`;
        if (mi != null && ma != null && mi > ma) return `Faixa ${i + 1}: o limite inferior é maior que o superior.`;
        linhas.push({ criterio_id: id, ramo: f.ramo || null, minimo: mi, minimo_incluso: f.minIncl, maximo: ma, maximo_incluso: f.maxIncl, pontos: p, ordem: i + 1 });
      }
      if (!linhas.length) return 'Cadastre ao menos uma faixa (ou mude o tipo do indicador).';
    }
    const casas = Math.min(4, Math.max(0, Number(ind.casas) || 0));
    const r1 = await sb.from('criterio_indicadores').upsert({
      criterio_id: id, nome: ind.nome.trim(), unidade: ind.tipo === 'sim_nao' ? 'sim/não' : ind.unidade.trim() || '%', tipo: ind.tipo,
      sentido: ind.tipo === 'manual' ? null : ind.tipo === 'sim_nao' ? 'maior_melhor' : ind.sentido, casas_decimais: ind.tipo === 'sim_nao' ? 0 : casas,
      fonte: ind.fonte.trim() || null, formula: ind.formula.trim() || null, observacao: ind.observacao.trim() || null,
      revisado_em: ind.revisado ? ind0?.revisado_em ?? new Date().toISOString() : null, revisado_por: ind.revisado ? ind0?.revisado_por ?? perfil?.id ?? null : null,
    }, { onConflict: 'criterio_id' });
    if (r1.error) return msgErro(r1.error);
    const r2 = await sb.from('criterio_faixas').delete().eq('criterio_id', id);
    if (r2.error) return msgErro(r2.error);
    if (linhas.length) { const r3 = await sb.from('criterio_faixas').insert(linhas); if (r3.error) return msgErro(r3.error); }
    const r4 = await sb.rpc('recalcular_indicador', { p_criterio: id });
    if (r4.error) return msgErro(r4.error);
    if (Number(r4.data) > 0) toast(`${r4.data} medição(ões) recalculada(s) pelas novas faixas.`);
    return null;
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

        <div class="stack" style={{ gap: 8, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
          <label class="check"><input type="checkbox" checked={ind.ativo} onChange={(e) => setInd({ ...ind, ativo: (e.target as HTMLInputElement).checked, nome: ind.nome || f.titulo })} />
            <b>Indicador do item</b>: a unidade informa o valor e a pontuação sai das faixas</label>
          {ind.ativo && <>
            <div class="grid g3">
              <Field label="Nome do indicador"><input class="input" value={ind.nome} onInput={setI('nome')} placeholder="Tempo médio dos pendentes líquidos" /></Field>
              <Field label="Tipo"><select class="select" value={ind.tipo} onChange={setI('tipo')}>{Object.entries(TIPO_INDICADOR).map(([k, v]) => <option value={k}>{v}</option>)}</select></Field>
              {ind.tipo === 'faixas' && <Field label="Unidade do valor"><input class="input" value={ind.unidade} onInput={setI('unidade')} placeholder="%, dias, quantidade, índice, minutos" /></Field>}
              {ind.tipo === 'faixas' && <Field label="Sentido"><select class="select" value={ind.sentido} onChange={setI('sentido')}><option value="maior_melhor">Quanto maior, melhor</option><option value="menor_melhor">Quanto menor, melhor</option></select></Field>}
              {ind.tipo === 'faixas' && <Field label="Casas decimais" dica="O valor é arredondado nessa precisão antes de enquadrar"><input class="input" type="number" min={0} max={4} value={ind.casas} onInput={setI('casas')} /></Field>}
              <Field label="Onde obter o valor"><input class="input" value={ind.fonte} onInput={setI('fonte')} placeholder="Painel de Estatísticas do CNJ – aba Tempos" /></Field>
            </div>
            <Field label="Cálculo (opcional)"><input class="input" value={ind.formula} onInput={setI('formula')} placeholder="baixados ÷ casos novos × 100" /></Field>
            <Field label="Observação (o que o cálculo automático não cobre)"><input class="input" value={ind.observacao} onInput={setI('observacao')} /></Field>
            {ind.tipo === 'sim_nao' && <p class="small muted">Atendido (valor 1) vale a pontuação máxima do item; não atendido (0) vale zero.</p>}
            {ind.tipo === 'manual' && <p class="small muted">Regra composta: sem faixas. A unidade informa a pontuação; o valor do indicador fica só registrado.</p>}
            {ind.tipo === 'faixas' && (
              <div>
                <span class="small muted">Faixas: valor entre os limites (vazio = sem limite) vale os pontos (vazio = pontuação máxima do item). Faixas de um ramo substituem as de “todos os ramos” nesse ramo.</span>
                <div class="table-wrap" style={{ marginTop: 6 }}><table class="t">
                  <thead><tr><th>Ramo</th><th colSpan={2}>De</th><th colSpan={2}>Até</th><th>Pontos</th><th /></tr></thead>
                  <tbody>{faixas.map((fx, i) => (
                    <tr key={i}>
                      <td><select class="select sm" value={fx.ramo} onChange={(e) => setFx(i, 'ramo', (e.target as HTMLSelectElement).value)}><option value="">Todos os ramos</option>{ramos.map((r) => <option value={r.codigo}>{r.nome}</option>)}</select></td>
                      <td><select class="select sm" aria-label="Inclui o limite inferior" value={fx.minIncl ? 'ge' : 'gt'} onChange={(e) => setFx(i, 'minIncl', (e.target as HTMLSelectElement).value === 'ge')}><option value="ge">≥</option><option value="gt">&gt;</option></select></td>
                      <td><input class="input sm" style={{ width: 90 }} inputMode="decimal" aria-label="Limite inferior" value={fx.minimo} onInput={(e) => setFx(i, 'minimo', (e.target as HTMLInputElement).value)} /></td>
                      <td><select class="select sm" aria-label="Inclui o limite superior" value={fx.maxIncl ? 'le' : 'lt'} onChange={(e) => setFx(i, 'maxIncl', (e.target as HTMLSelectElement).value === 'le')}><option value="le">≤</option><option value="lt">&lt;</option></select></td>
                      <td><input class="input sm" style={{ width: 90 }} inputMode="decimal" aria-label="Limite superior" value={fx.maximo} onInput={(e) => setFx(i, 'maximo', (e.target as HTMLInputElement).value)} /></td>
                      <td><input class="input sm" style={{ width: 80 }} inputMode="decimal" aria-label="Pontos" placeholder="máx." value={fx.pontos} onInput={(e) => setFx(i, 'pontos', (e.target as HTMLInputElement).value)} /></td>
                      <td><button type="button" class="btn ghost sm icon danger" aria-label="Remover faixa" onClick={() => setFaixas(faixas.filter((_, j) => j !== i))}><Icon n="lixo" /></button></td>
                    </tr>
                  ))}</tbody>
                </table></div>
                <button type="button" class="btn sm" style={{ marginTop: 6 }} onClick={() => setFaixas([...faixas, { ramo: '', minimo: '', minIncl: true, maximo: '', maxIncl: true, pontos: '' }])}><Icon n="mais" />Adicionar faixa</button>
              </div>
            )}
            <label class="check small"><input type="checkbox" checked={ind.revisado} onChange={(e) => setInd({ ...ind, revisado: (e.target as HTMLInputElement).checked })} />
              Faixas conferidas com o regulamento</label>
          </>}
        </div>
      </form>
    </Modal>
  );
}
