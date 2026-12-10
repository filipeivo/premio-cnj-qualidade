import { useState } from 'preact/hooks';
import { useApp } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { sb, msgErro } from '../lib/supabase';
import { invalidar } from '../lib/data';
import { competenciaAtual, mesLongo, num } from '../lib/format';
import { baixarCSV, lerArquivo, mapearCabecalho, normCompetencia, normNumero, parseCSV, type Celula } from '../lib/planilha';
import type { ResultadoCriterio } from '../lib/score';
import { Btn, Erro, Loading, NomeCriterio, toast } from '../components/ui';
import { Icon } from '../components/icons';

interface Linha {
  n: number; codigo: string; competencia: string | null; pontuacao: number | null; expectativa: number | null;
  feedback: string; r?: ResultadoCriterio; erros: string[]; avisos: string[];
}

export default function Importar() {
  const { tribunal, perfil, isGestor, certame } = useApp();
  const { res, mesesCertame, carregando, erro, recarregar } = usePainel();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [incluirManuais, setIncluirManuais] = useState(false);
  const [colado, setColado] = useState('');
  const [arquivo, setArquivo] = useState('');
  const [falha, setFalha] = useState('');
  const [salvando, setSalvando] = useState(false);

  if (erro) return <Erro msg={erro} />;
  if (carregando || !res || !tribunal || !certame) return <Loading />;

  const todos = [...res.criterios, ...res.subpremios.flatMap((s) => s.criterios)];
  // aceita o ID anual (2026.GOV.09.I.a) ou a referência legal (Art. 9º, I, a)
  const normCodigo = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim();
  const porCodigo = new Map<string, ResultadoCriterio>();
  for (const r of todos) {
    if (r.criterio.referencia && !porCodigo.has(normCodigo(r.criterio.referencia))) porCodigo.set(normCodigo(r.criterio.referencia), r);
    porCodigo.set(normCodigo(r.criterio.codigo), r);
  }
  const podeNo = (r: ResultadoCriterio) => isGestor || (!!perfil?.unidade_id && (r.unidadeCriterio === perfil.unidade_id || r.unidadeInformacao === perfil.unidade_id));
  const importaveis = todos.filter((r) => r.criterio.preenchimento === 'importacao' && podeNo(r));
  const atual = competenciaAtual();

  const validar = (dados: Celula[][]) => {
    setFalha('');
    if (dados.length < 2) { setFalha('A tabela precisa de um cabeçalho e ao menos uma linha.'); setLinhas(null); return; }
    const mapa = mapearCabecalho(dados[0]);
    const faltam = ['codigo', 'competencia', 'pontuacao'].filter((k) => !(k in mapa));
    if (faltam.length) { setFalha(`Colunas obrigatórias ausentes: ${faltam.join(', ')}. Use o modelo disponível para download.`); setLinhas(null); return; }
    const vistos = new Set<string>();
    const out: Linha[] = dados.slice(1).map((l, i) => {
      const g = (k: string) => (k in mapa ? l[mapa[k]] : null);
      const codigo = String(g('codigo') ?? '').trim();
      const r = porCodigo.get(normCodigo(codigo));
      const competencia = normCompetencia(g('competencia'));
      const pontuacao = normNumero(g('pontuacao'));
      const expectativa = normNumero(g('expectativa_final'));
      const feedback = String(g('feedback') ?? '').trim();
      const erros: string[] = [], avisos: string[] = [];
      if (!r) erros.push('código não encontrado no certame/ramo');
      if (!competencia) erros.push('competência inválida');
      else if (!mesesCertame.includes(competencia)) erros.push('competência fora do certame');
      else if (competencia > atual) erros.push('competência futura');
      if (pontuacao == null) erros.push('pontuação inválida');
      if (r && pontuacao != null && (pontuacao < 0 || pontuacao > r.max)) erros.push(`pontuação fora de 0–${num(r.max)}`);
      if (r && expectativa != null && (expectativa < 0 || expectativa > r.max)) erros.push(`expectativa fora de 0–${num(r.max)}`);
      if (feedback.length > 200) erros.push('feedback acima de 200 caracteres');
      if (r && !podeNo(r)) erros.push('critério não atribuído à sua unidade');
      if (r && r.criterio.preenchimento === 'manual' && !incluirManuais) erros.push('critério de preenchimento manual');
      const chave = `${r?.criterio.id}|${competencia}`;
      if (r && competencia) { if (vistos.has(chave)) avisos.push('linha duplicada — prevalece a última'); vistos.add(chave); }
      if (r && competencia && r.medicoes.some((m) => m.competencia === competencia)) avisos.push('substitui medição existente');
      return { n: i + 2, codigo, competencia, pontuacao, expectativa, feedback, r, erros, avisos };
    });
    setLinhas(out);
  };

  const onArquivo = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    setArquivo(f.name);
    try { validar(await lerArquivo(f)); } catch (err) { setFalha(msgErro(err)); setLinhas(null); }
    (e.target as HTMLInputElement).value = '';
  };

  const validas = (linhas ?? []).filter((l) => !l.erros.length);
  const importar = async () => {
    const mapa = new Map<string, Record<string, unknown>>();
    for (const l of validas) {
      mapa.set(`${l.r!.criterio.id}|${l.competencia}`, {
        tribunal_id: tribunal.id, criterio_id: l.r!.criterio.id, competencia: l.competencia,
        pontuacao: l.pontuacao, expectativa_final: l.expectativa, feedback: l.feedback || null, origem: 'importacao',
      });
    }
    setSalvando(true);
    const { error } = await sb.from('medicoes').upsert([...mapa.values()], { onConflict: 'tribunal_id,criterio_id,competencia' });
    setSalvando(false);
    if (error) { toast(msgErro(error), 'error'); return; }
    toast(`${mapa.size} medição(ões) importada(s).`);
    invalidar('painel:'); recarregar(); setLinhas(null); setArquivo(''); setColado('');
  };

  const modelo = () => {
    const base = (incluirManuais ? todos.filter(podeNo) : importaveis);
    baixarCSV(`modelo-importacao-${tribunal.sigla}-${atual.slice(0, 7)}.csv`, [
      ['codigo', 'competencia', 'pontuacao', 'expectativa_final', 'feedback', 'referencia_legal', 'titulo_referencia', 'pontuacao_maxima'],
      ...base.map((r) => [r.criterio.codigo, atual.slice(0, 7), '', '', '', r.criterio.referencia ?? '', r.criterio.titulo, r.max]),
    ]);
  };

  return (
    <>
      <div class="page-head">
        <div>
          <h1>Importar resultados mensais</h1>
          <p>Carregue a tabela do tribunal (.xlsx, .csv) ou cole as linhas copiadas do Excel. Os dados são validados antes de gravar.</p>
        </div>
        <button class="btn" onClick={modelo}><Icon n="download" />Baixar modelo</button>
      </div>

      <div class="grid g3 topo">
        <div class="card span2 stack">
          <h3>1. Selecione a tabela</h3>
          <label class="card" style={{ borderStyle: 'dashed', textAlign: 'center', cursor: 'pointer', padding: 28, background: 'var(--surface-2)' }}>
            <Icon n="upload" style={{ width: 22, height: 22, color: 'var(--text-2)' }} />
            <div style={{ marginTop: 6, fontWeight: 500 }}>{arquivo || 'Clique para escolher um arquivo .xlsx ou .csv'}</div>
            <div class="small muted">Colunas: codigo · competencia · pontuacao · expectativa_final · feedback</div>
            <input type="file" accept=".csv,.tsv,.txt,.xlsx" class="sr-only" onChange={onArquivo} />
          </label>
          <details>
            <summary class="small muted" style={{ cursor: 'pointer' }}>…ou cole as linhas (com cabeçalho) copiadas de uma planilha</summary>
            <textarea class="textarea" rows={5} style={{ marginTop: 8, fontFamily: 'ui-monospace, monospace', fontSize: 12 }} value={colado}
              onInput={(e) => setColado((e.target as HTMLTextAreaElement).value)} placeholder={'codigo\tcompetencia\tpontuacao\texpectativa_final\tfeedback'} />
            <button class="btn sm" style={{ marginTop: 8 }} disabled={!colado.trim()} onClick={() => { setArquivo('texto colado'); validar(parseCSV(colado)); }}>Validar texto colado</button>
          </details>
          {isGestor && (
            <label class="check small"><input type="checkbox" checked={incluirManuais} onChange={(e) => setIncluirManuais((e.target as HTMLInputElement).checked)} />
              Aceitar também critérios configurados como preenchimento manual (correção pelo gestor)</label>
          )}
          {falha && <div class="alert error">{falha}</div>}
        </div>
        <div class="card stack">
          <h3>Critérios importáveis</h3>
          <p class="small muted">{importaveis.length} critério(s) com preenchimento por importação {isGestor ? 'neste tribunal' : 'na sua unidade'}.</p>
          <div style={{ maxHeight: 260, overflowY: 'auto' }} class="stack">
            {importaveis.map((r) => <div key={r.criterio.id} class="small"><NomeCriterio c={r.criterio} /> <span class="muted">· máx. {num(r.max)}</span><div class="faint">{r.criterio.titulo}</div></div>)}
          </div>
        </div>
      </div>

      {linhas && (
        <div class="card flush">
          <div class="card-head">
            <div><h3>2. Conferência</h3><p>{validas.length} linha(s) válida(s) · {linhas.length - validas.length} com erro (serão ignoradas)</p></div>
            <Btn class="btn primary" carregando={salvando} disabled={!validas.length} onClick={importar}><Icon n="check" />Importar {validas.length} linha(s)</Btn>
          </div>
          <div class="table-wrap" style={{ maxHeight: 520 }}><table class="t">
            <thead><tr><th>#</th><th>Critério</th><th>Competência</th><th class="n">Pontuação</th><th class="n">Expectativa</th><th>Feedback</th><th>Validação</th></tr></thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.n}>
                  <td class="faint">{l.n}</td>
                  <td>{l.r ? <NomeCriterio c={l.r.criterio} /> : <b>{l.codigo || '—'}</b>}{l.r && <span class="sub">{l.r.criterio.titulo}</span>}</td>
                  <td class="nowrap">{l.competencia ? mesLongo(l.competencia) : '—'}</td>
                  <td class="n num">{num(l.pontuacao)}</td>
                  <td class="n num">{num(l.expectativa)}</td>
                  <td class="small" style={{ maxWidth: 260 }}>{l.feedback}</td>
                  <td class="small">
                    {l.erros.length ? <span style={{ color: 'var(--danger)' }}>✕ {l.erros.join('; ')}</span>
                      : <span style={{ color: 'var(--success-text)' }}>✓ ok{l.avisos.length ? <span class="muted"> · {l.avisos.join('; ')}</span> : ''}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
      )}
    </>
  );
}
