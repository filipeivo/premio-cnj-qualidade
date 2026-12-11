import { BotaoAjuda } from '../components/Ajuda';
import { useMemo, useState } from 'preact/hooks';
import { useApp, useAsync } from '../lib/app';
import { usePainel } from '../lib/usePainel';
import { sb, msgErro } from '../lib/supabase';
import { q, invalidar } from '../lib/data';
import { dataBR, dataHoraBR, hojeISO, num } from '../lib/format';
import { baixarCSV } from '../lib/planilha';
import { indicadorCalcula } from '../lib/indicador';
import type { FonteMedicao } from '../lib/types';
import { Btn, Empty, Erro, Field, Loading, Switch, toast } from '../components/ui';
import type { ResultadoCriterio } from '../lib/score';
import { Icon } from '../components/icons';

/** Integração com a view do tribunal: contrato da tabela, link lido todo dia, envio pelo tribunal e histórico. */

interface Integracao {
  id: string; tribunal_id: string; url: string | null; formato: 'auto' | 'csv' | 'json' | 'xlsx';
  auth_tipo: 'nenhuma' | 'cabecalho' | 'basica'; auth_nome: string | null; mapeamento: Record<string, string>;
  coleta_ativa: boolean; envio_token_dica: string | null; envio_token_criado_em: string | null;
  ultima_execucao_em: string | null; ultima_execucao_status: 'ok' | 'parcial' | 'erro' | null;
}
interface Resumo {
  lidas: number; gravadas: number; sem_mudanca: number; substituidas: number; ignoradas: number; rejeitadas: number; gravou?: boolean;
  rejeicoes?: { linha: number; criterio: string | null; data: string | null; motivo: string }[];
  ignoradas_por_motivo?: { motivo: string; qtd: number }[];
  registros?: { linha: number; criterio: string; data: string; periodo: string; valor: number | null; pontuacao: number | null; situacao: string }[];
}
interface Execucao extends Omit<Resumo, 'gravou'> {
  id: string; origem: 'link' | 'envio' | 'teste'; status: 'ok' | 'parcial' | 'erro'; criado_em: string; erro: string | null; detalhes: Resumo;
}
interface Teste {
  erro?: string; colunas?: string[]; sugestao?: Record<string, string>; mapeamento?: Record<string, string>;
  total_linhas?: number; amostra?: Record<string, unknown>[]; resultado?: Resumo;
}

const CAMPOS: { campo: string; obrig: string; desc: string; exemplo: string }[] = [
  { campo: 'tribunal', obrig: 'não', desc: 'Sigla do tribunal; se vier, é conferida com o tribunal da integração', exemplo: 'TJSC' },
  { campo: 'criterio', obrig: 'sim', desc: 'ID do item no certame ou a referência legal', exemplo: '2027.GOV.09.III ou Art. 9º, III' },
  { campo: 'data_referencia', obrig: 'sim', desc: 'Data da apuração (AAAA-MM-DD ou DD/MM/AAAA)', exemplo: '2027-01-15' },
  { campo: 'valor_indicador', obrig: 'itens com faixas', desc: 'Valor medido; o sistema calcula os pontos pelas faixas (sim/não: 1 ou 0)', exemplo: '77,5' },
  { campo: 'pontuacao', obrig: 'itens sem faixas', desc: 'Pontos obtidos', exemplo: '20' },
  { campo: 'valor_esperado', obrig: 'não', desc: 'Valor esperado ao final (só preenche se a unidade não informou)', exemplo: '85' },
  { campo: 'expectativa_final', obrig: 'não', desc: 'Pontos esperados ao final, itens sem faixas (idem)', exemplo: '30' },
  { campo: 'feedback', obrig: 'não', desc: 'Observação (só preenche se a unidade não informou)', exemplo: 'Carga do DW de 15/01' },
  { campo: 'atualizado_em', obrig: 'recomendado', desc: 'Data e hora em que a linha foi atualizada', exemplo: '2027-01-15 22:30' },
];
const ROTULO_CAMPO: Record<string, string> = Object.fromEntries(CAMPOS.map((c) => [c.campo, c.campo]));
const STATUS: Record<string, [string, string]> = { ok: ['Sem erros', 'var(--good)'], parcial: ['Com linhas rejeitadas', 'var(--warning)'], erro: ['Falhou', 'var(--critical)'] };
const ORIGEM: Record<string, string> = { link: 'Leitura do link', envio: 'Envio do tribunal', teste: 'Teste (sem gravar)' };
const URL_FUNCAO = `${(import.meta.env.VITE_SUPABASE_URL as string || '').replace(/\/$/, '')}/functions/v1/integracao-tribunal`;

export function IntegracaoTribunal() {
  const { tribunal, certame } = useApp();
  const { res, carregando: cp, erro: ep } = usePainel();
  const st = useAsync(async () => {
    if (!tribunal) return null;
    const [integ, segredo, execs, fontes] = await Promise.all([
      q<Integracao | null>(sb.from('integracoes_tribunal').select('*').eq('tribunal_id', tribunal.id).maybeSingle()),
      q<boolean>(sb.rpc('integracao_tem_segredo', { p_tribunal: tribunal.id })),
      q<Execucao[]>(sb.from('integracao_execucoes').select('*').eq('tribunal_id', tribunal.id).order('criado_em', { ascending: false }).limit(20)),
      q<{ criterio_id: string; fonte: FonteMedicao | null }[]>(sb.from('acompanhamentos').select('criterio_id, fonte').eq('tribunal_id', tribunal.id)),
    ]);
    return { integ, segredo, execs, fontes };
  }, [tribunal?.id]);

  const itensTribunal = useMemo(() => {
    if (!res || !st.data) return [] as ResultadoCriterio[];
    const escolha = new Map(st.data.fontes.map((f) => [f.criterio_id, f.fonte]));
    return [...res.criterios, ...res.subpremios.flatMap((s) => s.criterios)]
      .filter((r) => (escolha.get(r.criterio.id) ?? r.criterio.fonte ?? 'manual') === 'tribunal' && !r.foraDaBase);
  }, [res, st.data]);

  if (ep || st.erro) return <Erro msg={msgErro({ message: ep || st.erro || '' })} />;
  if (cp || st.carregando || !st.data || !tribunal || !certame || !res) return <Loading />;
  const { integ, segredo, execs } = st.data;
  const ultima = execs.find((e) => e.origem !== 'teste') ?? null;
  const recarregar = () => { invalidar('painel:'); st.recarregar(); };

  const todosItens = [...res.criterios, ...res.subpremios.flatMap((s) => s.criterios)].filter((r) => !r.foraDaBase);
  const baixarModelo = () => {
    const base = itensTribunal.length ? itensTribunal : todosItens;
    // só as colunas obrigatórias; "pontuacao" só aparece se algum item não tiver faixas
    const comPontos = base.some((r) => !indicadorCalcula(r.criterio));
    baixarCSV(`view-premio-cnj-${tribunal.sigla.toLowerCase()}-modelo.csv`, [
      ['criterio', 'data_referencia', 'valor_indicador', ...(comPontos ? ['pontuacao'] : [])],
      ...base.map((r) => [r.criterio.codigo, hojeISO(), '', ...(comPontos ? [''] : [])]),
    ]);
  };
  const baixarLista = () => baixarCSV(`criterios-${tribunal.sigla.toLowerCase()}-${certame.ano}.csv`, [
    ['criterio', 'referencia', 'apelido', 'titulo', 'indicador', 'unidade', 'coluna_a_preencher', 'maximo_pts', 'fonte_no_tribunal'],
    ...todosItens.map((r) => {
      const ind = r.criterio.criterio_indicadores;
      return [r.criterio.codigo, r.criterio.referencia ?? '', r.criterio.apelido ?? '', r.criterio.titulo, ind?.nome ?? '', ind?.unidade ?? '',
        indicadorCalcula(r.criterio) ? 'valor_indicador' : 'pontuacao', r.max,
        itensTribunal.some((x) => x.criterio.id === r.criterio.id) ? 'Sistema do tribunal' : ''];
    }),
  ]);

  return (
    <>
      <div class="card row between wrap">
        <div>
          <span class="campo-rotulo">Sistema do {tribunal.sigla}</span>
          <p style={{ margin: 0 }}>
            <b>{itensTribunal.length}</b> critério(s) com a fonte “Sistema do tribunal”
            {ultima ? <> · última leitura em <b>{dataHoraBR(ultima.criado_em)}</b>: <span style={{ color: STATUS[ultima.status][1] }}>{STATUS[ultima.status][0]}</span></> : ' · nenhuma leitura ainda'}
          </p>
          {integ?.coleta_ativa && <span class="sub faint">O link é lido todo dia às 5h30 (antes da abertura dos períodos, às 6h).</span>}
        </div>
      </div>
      {!itensTribunal.length && (
        <div class="alert info small">Nenhum critério do {tribunal.sigla} está com a fonte <b>Sistema do tribunal</b>. Marque-os na aba <b>Fonte dos critérios</b>: só esses critérios recebem os dados da view (as demais linhas são ignoradas).</div>
      )}

      <section class="card stack">
        <div class="card-head"><div class="card-titulo"><h3>1. Tabela padronizada (contrato v1)<BotaoAjuda id="integracao.tabela" /></h3>
          <p>O tribunal cria, no seu sistema ou data warehouse (EPROC, PJe, SAJ…), uma view com uma linha por critério e data de apuração. Bastam 3 colunas: <code>criterio</code>, <code>data_referencia</code> e <code>valor_indicador</code> (ou <code>pontuacao</code>, nos itens sem faixas); as demais são opcionais. Os nomes podem ser outros (ex.: <code>id_criterio</code>, <code>data_medicao</code>, <code>valor</code>): o sistema reconhece sinônimos e você ajusta a correspondência no teste.</p></div></div>
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Coluna</th><th>Obrigatória</th><th>Conteúdo</th><th>Exemplo</th></tr></thead>
          <tbody>{CAMPOS.map((c) => <tr key={c.campo}><td class="nowrap"><code>{c.campo}</code></td><td class="nowrap">{c.obrig}</td><td>{c.desc}</td><td class="nowrap small muted">{c.exemplo}</td></tr>)}</tbody>
        </table></div>
        <p class="small muted">Cada linha vai para o período de medição em que a data cai (depois da data do período anterior e até a data de referência); se houver várias, vale a mais recente.
          Uma linha por item: requisitos com várias alíneas usam o ID de cada alínea. Formatos aceitos: CSV (separador ; , ou tab), JSON (lista de registros) e Excel (.xlsx).</p>
        <div class="row wrap">
          <button class="btn" onClick={baixarModelo}><Icon n="download" />Modelo da tabela (CSV)</button>
          <button class="btn" onClick={baixarLista}><Icon n="download" />IDs dos critérios do {tribunal.sigla}</button>
          <button class="btn" onClick={() => baixarTexto('view-premio-cnj-exemplos.sql', sqlExemplos(tribunal.sigla))}><Icon n="download" />Exemplos de view (SQL)</button>
        </div>
      </section>

      <FormLink tribunalId={tribunal.id} integ={integ} segredo={segredo} onSalvo={recarregar} />
      <EnvioTribunal tribunalId={tribunal.id} integ={integ} onMudou={recarregar} />

      <section class="card flush">
        <div class="card-head" style={{ padding: '14px 16px 0' }}><div class="card-titulo"><h3>Histórico de leituras<BotaoAjuda id="integracao.historico" /></h3><p>Últimas 20 execuções (link, envio do tribunal e testes)</p></div>
          <div class="card-acoes"><button class="btn sm ghost" onClick={recarregar}><Icon n="relogio" />Atualizar</button></div></div>
        {execs.length ? <HistoricoExecucoes execs={execs} /> : <Empty icone="relogio">Nenhuma leitura ainda.</Empty>}
      </section>
    </>
  );
}

/** Link da view: endereço, formato, autenticação e leitura diária; teste sem gravar e correspondência das colunas. */
function FormLink({ tribunalId, integ, segredo, onSalvo }: { tribunalId: string; integ: Integracao | null; segredo: boolean; onSalvo: () => void }) {
  const [f, setF] = useState({
    url: integ?.url ?? '', formato: integ?.formato ?? 'auto', auth_tipo: integ?.auth_tipo ?? 'nenhuma',
    auth_nome: integ?.auth_nome ?? (integ?.auth_tipo === 'basica' ? '' : 'Authorization'), auth_valor: '', coleta_ativa: integ?.coleta_ativa ?? false,
  });
  const [mapa, setMapa] = useState<Record<string, string>>(integ?.mapeamento ?? {});
  const [salvando, setSalvando] = useState(false);
  const [rodando, setRodando] = useState<'testar' | 'coletar' | null>(null);
  const [teste, setTeste] = useState<Teste | null>(null);
  const set = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });

  const salvar = async (silencioso = false): Promise<string | null> => {
    if (f.url && !/^https?:\/\//i.test(f.url.trim())) { toast('O link deve começar com https://', 'error'); return null; }
    setSalvando(true);
    const { data, error } = await sb.rpc('salvar_integracao', {
      p_tribunal: tribunalId, p_url: f.url.trim(), p_formato: f.formato, p_auth_tipo: f.auth_tipo,
      p_auth_nome: f.auth_tipo === 'nenhuma' ? null : f.auth_nome.trim(), p_auth_valor: f.auth_valor === '' ? null : f.auth_valor,
      p_mapeamento: mapa, p_coleta_ativa: f.coleta_ativa,
    });
    setSalvando(false);
    if (error) { toast(msgErro(error), 'error'); return null; }
    setF((x) => ({ ...x, auth_valor: '' }));
    if (!silencioso) { toast('Integração salva.'); onSalvo(); }
    return data as string;
  };
  const rodar = async (modo: 'testar' | 'coletar') => {
    if (!f.url.trim()) { toast('Informe o link da view.', 'error'); return; }
    if (modo === 'coletar' && !confirm('Ler o link agora e gravar os valores nos períodos de medição?')) return;
    const id = await salvar(true);
    if (!id) return;
    setRodando(modo); setTeste(null);
    const { data, error } = await sb.functions.invoke('integracao-tribunal', { body: { modo, integracao_id: id } });
    let r = data as Teste | null;
    if (error) {
      const ctx = (error as { context?: Response }).context;
      r = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => ({ erro: msgErro(error) })) : { erro: msgErro(error) };
    }
    setRodando(null); setTeste(r);
    if (modo === 'coletar' && r?.resultado) toast(`${r.resultado.gravadas} valor(es) gravado(s).`);
    onSalvo();
  };
  const colunas = teste?.colunas ?? [];

  return (
    <section class="card stack">
      <div class="card-head"><div class="card-titulo"><h3>2. Link da view (o sistema lê todo dia)<BotaoAjuda id="integracao.link" /></h3>
        <p>Endereço que devolve o conteúdo da view pela internet (HTTPS), por exemplo um serviço REST do barramento do tribunal ou um arquivo CSV/JSON publicado pelo data warehouse. Se o banco não pode ficar acessível pela internet, use o envio pelo tribunal (item 3).</p></div></div>
      <div class="grid g3">
        <div class="span2"><Field label="Link da view"><input class="input" type="url" placeholder="https://dados.tribunal.jus.br/premio/medicoes.csv" value={f.url} onInput={set('url')} /></Field></div>
        <Field label="Formato"><select class="select" value={f.formato} onChange={set('formato')}>
          <option value="auto">Detectar automaticamente</option><option value="csv">CSV</option><option value="json">JSON</option><option value="xlsx">Excel (.xlsx)</option></select></Field>
        <Field label="Autenticação"><select class="select" value={f.auth_tipo} onChange={(e) => {
          const v = (e.target as HTMLSelectElement).value as typeof f.auth_tipo;
          setF({ ...f, auth_tipo: v, auth_nome: v === 'cabecalho' ? (f.auth_nome || 'Authorization') : v === 'basica' ? '' : f.auth_nome });
        }}><option value="nenhuma">Nenhuma (link público)</option><option value="cabecalho">Token em cabeçalho</option><option value="basica">Usuário e senha</option></select></Field>
        {f.auth_tipo !== 'nenhuma' && <>
          <Field label={f.auth_tipo === 'basica' ? 'Usuário' : 'Nome do cabeçalho'} dica={f.auth_tipo === 'cabecalho' ? 'Ex.: Authorization (valor “Bearer …”) ou X-Api-Key' : undefined}>
            <input class="input" value={f.auth_nome} onInput={set('auth_nome')} autocomplete="off" /></Field>
          <Field label={f.auth_tipo === 'basica' ? 'Senha' : 'Valor do cabeçalho'} dica={segredo ? 'Já há um valor gravado; deixe em branco para mantê-lo.' : 'Guardado no banco; não volta para a tela.'}>
            <input class="input" type="password" autocomplete="new-password" placeholder={segredo ? '•••••••• (gravado)' : ''} value={f.auth_valor} onInput={set('auth_valor')} /></Field>
        </>}
      </div>
      <label class="row" style={{ gap: 10 }}><Switch checked={f.coleta_ativa} label="Ler o link todo dia" onChange={(v) => setF({ ...f, coleta_ativa: v })} />
        <span>Ler o link todo dia às 5h30 e gravar os valores nos períodos de medição</span></label>
      <div class="row wrap">
        <Btn class="btn primary" carregando={salvando} onClick={() => salvar()}>Salvar</Btn>
        <Btn class="btn" carregando={rodando === 'testar'} disabled={!!rodando} onClick={() => rodar('testar')}><Icon n="olho" />Testar (sem gravar)</Btn>
        <Btn class="btn" carregando={rodando === 'coletar'} disabled={!!rodando} onClick={() => rodar('coletar')}><Icon n="download" />Ler e gravar agora</Btn>
      </div>

      {teste && (
        <div class="stack integ-teste">
          {teste.erro && <div class="alert error">{teste.erro}</div>}
          {colunas.length > 0 && (
            <div>
              <span class="campo-rotulo">Correspondência das colunas ({teste.total_linhas ?? teste.amostra?.length ?? 0} linha(s) na view)</span>
              <div class="grid g3" style={{ gap: 10 }}>
                {CAMPOS.map((c) => {
                  const atual = c.campo in mapa ? (mapa[c.campo] === '' ? '__nao' : mapa[c.campo]) : '__auto';
                  const sug = teste.sugestao?.[c.campo];
                  return (
                    <Field key={c.campo} label={ROTULO_CAMPO[c.campo] + (c.obrig === 'sim' ? ' *' : '')}>
                      <select class="select sm" value={atual} onChange={(e) => {
                        const v = (e.target as HTMLSelectElement).value;
                        const novo = { ...mapa };
                        if (v === '__auto') delete novo[c.campo]; else novo[c.campo] = v === '__nao' ? '' : v;
                        setMapa(novo);
                      }}>
                        <option value="__auto">Automático{sug ? ` (${sug})` : ' (não encontrada)'}</option>
                        <option value="__nao">Não usar</option>
                        {colunas.map((col) => <option value={col}>{col}</option>)}
                      </select>
                    </Field>
                  );
                })}
              </div>
              <p class="small muted" style={{ marginTop: 6 }}>Depois de ajustar, clique em <b>Testar</b> de novo (a correspondência é salva junto).</p>
            </div>
          )}
          {teste.resultado && <ResumoLeitura r={teste.resultado} />}
          {!!teste.amostra?.length && (
            <details><summary class="small muted">Primeiras linhas da view, como chegaram</summary>
              <div class="table-wrap"><table class="t">
                <thead><tr>{colunas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>{teste.amostra.map((l, i) => <tr key={i}>{colunas.map((c) => <td class="small nowrap">{l[c] == null ? '' : String(l[c])}</td>)}</tr>)}</tbody>
              </table></div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

function ResumoLeitura({ r }: { r: Resumo }) {
  return (
    <div class="stack" style={{ gap: 10 }}>
      <div class="row wrap" style={{ gap: 8 }}>
        <span class="badge">Lidas: {r.lidas}</span>
        <span class="badge validado">{r.gravou === false ? 'Seriam gravadas' : 'Gravadas'}: {r.gravadas}</span>
        <span class="badge">Sem mudança: {r.sem_mudanca}</span>
        {r.substituidas > 0 && <span class="badge" title="Havia linha mais recente do mesmo critério no mesmo período">Substituídas: {r.substituidas}</span>}
        <span class="badge">Ignoradas: {r.ignoradas}</span>
        <span class="badge" style={r.rejeitadas ? { color: 'var(--critical)' } : undefined}>Rejeitadas: {r.rejeitadas}</span>
      </div>
      {!!r.ignoradas_por_motivo?.length && <p class="small muted" style={{ margin: 0 }}>Ignoradas: {r.ignoradas_por_motivo.map((x) => `${x.motivo} (${x.qtd})`).join(' · ')}</p>}
      {!!r.rejeicoes?.length && (
        <div class="table-wrap"><table class="t">
          <thead><tr><th class="n">Linha</th><th>Critério</th><th>Data</th><th>Motivo da rejeição</th></tr></thead>
          <tbody>{r.rejeicoes.map((x) => <tr key={x.linha}><td class="n num">{x.linha}</td><td class="nowrap">{x.criterio ?? '—'}</td><td class="nowrap">{x.data ? dataBR(x.data) : '—'}</td><td>{x.motivo}</td></tr>)}</tbody>
        </table></div>
      )}
      {!!r.registros?.length && (
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Critério</th><th>Data da linha</th><th>Período</th><th class="n">Valor</th><th class="n">Pontos</th><th>Situação</th></tr></thead>
          <tbody>{r.registros.map((x) => <tr key={x.linha}><td>{x.criterio}</td><td class="nowrap">{dataBR(x.data)}</td><td class="nowrap">{dataBR(x.periodo)}</td>
            <td class="n num">{num(x.valor)}</td><td class="n num">{x.pontuacao == null ? <span class="faint">pelas faixas</span> : num(x.pontuacao)}</td>
            <td class="small">{x.situacao === 'gravaria' ? 'seria gravada' : x.situacao === 'sem_mudanca' ? 'sem mudança' : x.situacao}</td></tr>)}</tbody>
        </table></div>
      )}
    </div>
  );
}

/** Envio pelo sistema do tribunal: token (mostrado uma vez), endereço e exemplos. */
function EnvioTribunal({ tribunalId, integ, onMudou }: { tribunalId: string; integ: Integracao | null; onMudou: () => void }) {
  const [token, setToken] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const gerar = async () => {
    if (integ?.envio_token_dica && !confirm('Gerar um novo token? O token atual deixa de funcionar imediatamente.')) return;
    setGerando(true);
    const { data, error } = await sb.rpc('gerar_token_envio', { p_tribunal: tribunalId });
    setGerando(false);
    if (error) { toast(msgErro(error), 'error'); return; }
    setToken(data as string); onMudou();
  };
  const revogar = async () => {
    if (!confirm('Revogar o token? O sistema do tribunal não conseguirá mais enviar até que um novo token seja gerado.')) return;
    const { error } = await sb.rpc('revogar_token_envio', { p_tribunal: tribunalId });
    if (error) toast(msgErro(error), 'error'); else { setToken(null); toast('Token revogado.'); onMudou(); }
  };
  const tk = token ?? 'pcq_SEU_TOKEN';
  const exemploJson = `curl -X POST "${URL_FUNCAO}" \\\n  -H "Authorization: Bearer ${tk}" \\\n  -H "Content-Type: application/json" \\\n  -d '[{"tribunal":"TJSC","criterio":"2027.GOV.09.III","data_referencia":"2027-01-15","valor_indicador":77.5}]'`;
  const exemploCsv = `curl -X POST "${URL_FUNCAO}" \\\n  -H "Authorization: Bearer ${tk}" \\\n  -H "Content-Type: text/csv" \\\n  --data-binary @medicoes.csv`;
  return (
    <section class="card stack">
      <div class="card-head"><div class="card-titulo"><h3>3. Envio pelo sistema do tribunal (alternativa ao link)<BotaoAjuda id="integracao.envio" /></h3>
        <p>Quando o data warehouse não pode ser acessado pela internet, o próprio sistema do tribunal envia a view (rotina agendada, ao menos uma vez por dia) para o endereço abaixo, com o token. Mesmas colunas e mesmas conferências do link; a resposta traz o resumo (gravadas, ignoradas, rejeitadas e os motivos).</p></div></div>
      <dl class="dl">
        <dt>Endereço (POST)</dt><dd><code class="integ-cod">{URL_FUNCAO}</code></dd>
        <dt>Token</dt><dd>{integ?.envio_token_dica
          ? <>ativo, termina em <code>…{integ.envio_token_dica}</code>{integ.envio_token_criado_em ? ` · gerado em ${dataHoraBR(integ.envio_token_criado_em)}` : ''}</>
          : <span class="faint">nenhum token ativo</span>}</dd>
      </dl>
      {token && (
        <div class="alert ok">
          <b>Copie o token agora</b>: ele não será mostrado de novo.
          <div class="row" style={{ marginTop: 8, gap: 8 }}>
            <code class="integ-cod grow">{token}</code>
            <button class="btn sm" onClick={() => navigator.clipboard?.writeText(token).then(() => toast('Token copiado.'))}><Icon n="copiar" />Copiar</button>
          </div>
        </div>
      )}
      <div class="row wrap">
        <Btn class="btn" carregando={gerando} onClick={gerar}><Icon n="cadeado" />{integ?.envio_token_dica ? 'Gerar novo token' : 'Gerar token'}</Btn>
        {integ?.envio_token_dica && <button class="btn ghost danger" onClick={revogar}>Revogar token</button>}
      </div>
      <details><summary class="small muted">Exemplos de envio (JSON e CSV)</summary>
        <pre class="integ-pre">{exemploJson}</pre>
        <pre class="integ-pre">{exemploCsv}</pre>
      </details>
    </section>
  );
}

function HistoricoExecucoes({ execs }: { execs: Execucao[] }) {
  const [aberta, setAberta] = useState<string | null>(null);
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>Quando</th><th>Origem</th><th>Situação</th><th class="n">Lidas</th><th class="n">Gravadas</th><th class="n">Sem mudança</th><th class="n">Ignoradas</th><th class="n">Rejeitadas</th></tr></thead>
      <tbody>{execs.map((e) => [
        <tr key={e.id} class="click" onClick={() => setAberta(aberta === e.id ? null : e.id)}>
          <td class="nowrap">{dataHoraBR(e.criado_em)}</td>
          <td class="nowrap">{ORIGEM[e.origem]}</td>
          <td><span class="status"><i style={{ width: 8, height: 8, borderRadius: '50%', background: STATUS[e.status][1] }} />{STATUS[e.status][0]}</span>
            {e.erro && <span class="sub" style={{ color: 'var(--critical)' }}>{e.erro}</span>}</td>
          <td class="n num">{e.lidas}</td><td class="n num">{e.gravadas}</td><td class="n num">{e.sem_mudanca}</td><td class="n num">{e.ignoradas}</td><td class="n num">{e.rejeitadas}</td>
        </tr>,
        aberta === e.id && !e.erro ? <tr key={e.id + '-d'}><td colSpan={8}><ResumoLeitura r={{ ...e.detalhes, gravou: e.origem !== 'teste' }} /></td></tr> : null,
      ])}</tbody>
    </table></div>
  );
}

function baixarTexto(nome: string, texto: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' }));
  a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function sqlExemplos(sigla: string): string {
  return `-- Prêmio CNJ de Qualidade · view padronizada de medições (contrato v1)
-- Uma linha por critério (ID do item no certame, ex.: 2027.GOV.09.III) e data de apuração.
-- valor_indicador: itens pontuados por faixas (o sistema calcula os pontos); pontuacao: itens sem faixas.
-- Publique a view num link HTTPS (CSV ou JSON) ou envie-a para o endereço da integração com o token.
-- Ajuste a origem (dw.indicadores_premio) para as tabelas do seu data warehouse.

-- ===================== SQL Server =====================
CREATE VIEW dbo.vw_premio_cnj_medicoes AS
SELECT
  '${sigla}'                          AS tribunal,
  m.codigo_criterio                   AS criterio,
  CAST(m.data_apuracao AS date)       AS data_referencia,
  CAST(m.valor AS decimal(18,4))      AS valor_indicador,
  CAST(m.pontos AS decimal(8,2))      AS pontuacao,
  CAST(NULL AS decimal(18,4))         AS valor_esperado,
  CAST(NULL AS nvarchar(1000))        AS feedback,
  m.atualizado_em                     AS atualizado_em
FROM dw.indicadores_premio m
WHERE m.data_apuracao >= DATEADD(month, -3, CAST(GETDATE() AS date));

-- ===================== Oracle =====================
CREATE OR REPLACE VIEW vw_premio_cnj_medicoes AS
SELECT
  '${sigla}'                          AS tribunal,
  m.codigo_criterio                   AS criterio,
  TRUNC(m.data_apuracao)              AS data_referencia,
  CAST(m.valor AS NUMBER(18,4))       AS valor_indicador,
  CAST(m.pontos AS NUMBER(8,2))       AS pontuacao,
  CAST(NULL AS NUMBER(18,4))          AS valor_esperado,
  CAST(NULL AS VARCHAR2(1000))        AS feedback,
  m.atualizado_em                     AS atualizado_em
FROM dw.indicadores_premio m
WHERE m.data_apuracao >= ADD_MONTHS(TRUNC(SYSDATE), -3);

-- ===================== PostgreSQL =====================
CREATE OR REPLACE VIEW vw_premio_cnj_medicoes AS
SELECT
  '${sigla}'::text                    AS tribunal,
  m.codigo_criterio                   AS criterio,
  m.data_apuracao::date               AS data_referencia,
  m.valor::numeric                    AS valor_indicador,
  m.pontos::numeric(8,2)              AS pontuacao,
  NULL::numeric                       AS valor_esperado,
  NULL::text                          AS feedback,
  m.atualizado_em                     AS atualizado_em
FROM dw.indicadores_premio m
WHERE m.data_apuracao >= current_date - interval '3 months';

-- ===================== Envio agendado (exemplo com curl) =====================
-- Exporte a view em CSV (medicoes.csv) e envie:
-- curl -X POST "${URL_FUNCAO}" -H "Authorization: Bearer pcq_SEU_TOKEN" -H "Content-Type: text/csv" --data-binary @medicoes.csv
`;
}
