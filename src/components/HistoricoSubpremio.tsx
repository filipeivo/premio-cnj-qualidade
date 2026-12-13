import { useState } from 'preact/hooks';
import { useAsync } from '../lib/app';
import { getHistoricoSubpremio } from '../lib/data';
import { dataBR, num } from '../lib/format';
import type { SubpremioEdicao } from '../lib/types';
import { CardRecolhivel } from './ui';

const valor = (v: number | string | null | undefined, unidade?: string) =>
  v == null || v === '' ? '—' : typeof v === 'number' ? num(v) + (unidade === '%' ? '%' : '') : String(v);

/** Resultados do tribunal nas últimas edições publicadas de um sub-prêmio, com o detalhamento por critério da fonte. */
export function HistoricoSubpremio({ sigla, nome, tribunalId }: { sigla: string; nome: string; tribunalId: string }) {
  const st = useAsync(() => getHistoricoSubpremio(sigla, tribunalId), [sigla, tribunalId]);
  const [aberta, setAberta] = useState<string | null>(null);
  const [norma, setNorma] = useState<string | null>(null);
  const linhas = st.data ?? [];
  if (st.erro || !linhas.length) return null; // banco sem a 039 ou sub-prêmio sem edição carregada
  const comResultado = linhas.filter((l) => l.resultado);
  const ultima = comResultado[0];
  return (
    <CardRecolhivel id={'hist-sub-' + sigla} rotulo={`resultados anteriores no ${nome}`} flush
      titulo={<h3>Resultados anteriores · {nome}</h3>}
      sub={ultima ? `${ultima.edicao.edicao}: ${valor(ultima.resultado?.resultado, ultima.edicao.unidade)}${ultima.resultado?.classificacao ? ' · ' + ultima.resultado.classificacao : ''}` : 'Sem resultado do tribunal nas edições carregadas'}>
      <div class="table-wrap"><table class="t">
        <thead><tr><th>Edição</th><th class="n">Resultado</th><th>Classificação</th><th class="n">Posição</th><th>Premiação</th><th>Fonte</th></tr></thead>
        <tbody>{linhas.map(({ edicao: e, resultado: r }) => {
          const det = r ? Object.entries(r.detalhes ?? {}) : [];
          return (
            <>
              <tr key={e.id}>
                <td>{e.edicao}<span class="sub">{e.indicador ?? ''}</span></td>
                <td class="n num">{r ? <>{valor(r.resultado, e.unidade)}{(r.maximo ?? e.maximo) != null && e.unidade !== '%' && <span class="faint"> / {num(r.maximo ?? e.maximo)}</span>}</> : <span class="faint">sem resultado</span>}</td>
                <td>{r?.classificacao ?? '—'}</td>
                <td class="n num">{r?.posicao ? `${r.posicao}º` : '—'}{r?.posicao_escopo && <span class="sub">{r.posicao_escopo}</span>}</td>
                <td>{r?.premiado ?? '—'}</td>
                <td class="small">
                  {e.fonte ? <a href={e.fonte.split(/\s*;\s*|\s+/)[0]} target="_blank" rel="noopener">fonte</a> : '—'}{e.publicado_em && <span class="sub">{dataBR(e.publicado_em)}</span>}
                  {e.norma_ato && <div>{e.norma_url ? <a href={e.norma_url} target="_blank" rel="noopener" title={e.norma_ato}>norma</a> : <span title={e.norma_ato}>norma</span>}
                    {e.norma_resumo && <button class="btn ghost sm" onClick={() => setNorma(norma === e.id ? null : e.id)}>{norma === e.id ? 'ocultar regras' : 'regras'}</button>}</div>}
                  {det.length > 0 && <div><button class="btn ghost sm" onClick={() => setAberta(aberta === e.id ? null : e.id)}>{aberta === e.id ? 'ocultar detalhes' : `${det.length} detalhes`}</button></div>}
                </td>
              </tr>
              {norma === e.id && e.norma_resumo && (
                <tr><td colSpan={6}><p class="small" style={{ margin: 0 }}><b>{e.norma_ato}</b>{e.norma_data && ` (${dataBR(e.norma_data)})`}</p><p class="small prose" style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{e.norma_resumo}</p></td></tr>
              )}
              {aberta === e.id && det.length > 0 && (
                <tr><td colSpan={6}><Detalhes edicao={e} det={det} /></td></tr>
              )}
            </>
          );
        })}</tbody>
      </table></div>
      {linhas.some((l) => l.edicao.observacao) && (
        <p class="small faint" style={{ padding: '8px 16px' }}>{linhas.filter((l) => l.edicao.observacao).map((l) => `${l.edicao.ano}: ${l.edicao.observacao}`).join(' · ')}</p>
      )}
    </CardRecolhivel>
  );
}

function Detalhes({ edicao, det }: { edicao: SubpremioEdicao; det: [string, number | string | null][] }) {
  return (
    <div class="table-wrap"><table class="t">
      <thead><tr><th>Detalhe ({edicao.ano})</th><th class="n">Valor</th></tr></thead>
      <tbody>{det.map(([k, v]) => (
        <tr key={k}><td><b>{k}</b>{edicao.codigos?.[k] && <span class="sub">{edicao.codigos[k]}</span>}</td><td class="n num">{typeof v === 'string' && /^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noopener">fonte</a> : valor(v)}</td></tr>
      ))}</tbody>
    </table></div>
  );
}
