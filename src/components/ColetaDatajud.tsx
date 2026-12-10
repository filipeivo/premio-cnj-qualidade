import { dataBR, dataHoraBR, num } from '../lib/format';
import { fmtValor } from '../lib/indicador';
import { COLETAVEIS_DATAJUD, STATUS_COLETA, sufixoItem, type ColetaDatajud } from '../lib/datajud';
import type { CriterioIndicador } from '../lib/types';

type Dados = { ultima: ColetaDatajud | null; coleta: ColetaDatajud | null } | null;
const MODO: Record<string, string> = { amostra: 'amostra', completo: 'leitura completa', verificacao: 'verificação' };

function status(dados: Dados): string {
  const u = dados?.ultima;
  if (!u) return 'Pronta para ser ativada quando a API Pública do DataJud voltar a aceitar a chave do CNJ.';
  if (u.status !== 'ok') return `Aguardando a API: ${STATUS_COLETA[u.status]} (verificado em ${dataHoraBR(u.executada_em)}).`;
  return `${STATUS_COLETA.ok} (verificado em ${dataHoraBR(u.executada_em)}).`;
}

/** Coleta automática no cartão do indicador do item (só itens que a API Pública permite medir). */
export function ColetaDoItem({ codigo, dados, ind, fonte }: { codigo: string; dados: Dados; ind: CriterioIndicador; fonte: string }) {
  const suf = sufixoItem(codigo);
  if (!(suf in COLETAVEIS_DATAJUD)) return null;
  const c = dados?.coleta;
  const it = c?.itens.find((i) => i.item === suf);
  return (
    <div class="alert info small" style={{ marginTop: 8 }}>
      <b>Coleta automática (API Pública do DataJud):</b> {status(dados)}
      {c && it && it.valor != null && (
        <div>Último valor coletado: <b>{fmtValor(it.valor, ind)}</b> ({num(it.numerador)} de {num(it.denominador)} {it.base};
          {' '}{MODO[c.modo] ?? c.modo} de {num(c.processos)} processos em {dataHoraBR(c.executada_em)}).
          {' '}{it.gravado ? `Gravado na medição de ${dataBR(it.data)}.` : it.motivo ? `Não gravado: ${it.motivo}.` : ''}</div>
      )}
      {it?.regra && <div class="faint">Regra: {it.regra} Aproximação: a API Pública não traz processos sigilosos.</div>}
      {fonte !== 'datajud' && <div class="faint">Para o valor entrar sozinho na medição, o administrador define a fonte “DataJud” neste critério (Administração › Critérios do certame).</div>}
    </div>
  );
}

/** Resumo da coleta para o gestor (Medição do período › Fonte dos critérios). */
export function PainelColetaDatajud({ dados }: { dados: Dados }) {
  const c = dados?.coleta;
  return (
    <div class="card stack" style={{ gap: 8 }}>
      <div class="card-head" style={{ margin: 0 }}>
        <div><h3>Coleta automática pela API Pública do DataJud</h3><p>{status(dados)}</p></div>
        {dados?.ultima && <span class={'badge' + (dados.ultima.status === 'ok' ? ' accent' : '')}>{STATUS_COLETA[dados.ultima.status]}</span>}
      </div>
      <p class="small muted">
        Itens medidos pela API (aproximação, sem processos sigilosos). O valor entra na medição do período aberto quando a fonte do critério é
        “DataJud”; nos demais, fica só como referência. Os outros itens do DataJud dependem de dados que a API Pública não publica.
      </p>
      <div class="table-wrap"><table class="t">
        <thead><tr><th>Item</th><th class="n">Último valor</th><th>Gravação</th></tr></thead>
        <tbody>{Object.entries(COLETAVEIS_DATAJUD).map(([k, nome]) => {
          const it = c?.itens.find((i) => i.item === k);
          return (
            <tr key={k}>
              <td><b>{k}</b><span class="sub">{nome}</span></td>
              <td class="n num nowrap">{it?.valor != null ? `${num(it.valor)}%` : '—'}</td>
              <td class="small">{!it ? <span class="faint">sem coleta</span> : it.gravado ? `medição de ${dataBR(it.data)}` : it.motivo ?? '—'}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
    </div>
  );
}
