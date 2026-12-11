import { useApp, useAsync } from '../lib/app';
import { getPreenchimento } from '../lib/data';
import type { Resultado, ResultadoCriterio } from '../lib/score';
import { pendenciasValidacao } from '../lib/validacao';
import { rotuloCriterio } from '../lib/format';

/**
 * "Minhas pendências" no painel: o que falta em cada critério, com link direto (o período de medição aberto já aparece no
 * aviso AvisoMedicao). Unidade: diagnóstico, plano de ação e expectativa por preencher e itens em risco. Gestor: itens sem
 * unidade responsável, prontos para validar, incompletos e em risco.
 */
interface Grupo { chave: string; titulo: string; itens: ResultadoCriterio[]; dica: string }

const MAX = 5;

export function Pendencias({ res }: { res: Resultado }) {
  const { certame, tribunal, papelAtivo, isGestor } = useApp();
  const soUnidade = papelAtivo === 'usuario';
  const pre = useAsync(async () => (certame && tribunal ? getPreenchimento(certame.id, tribunal.id).catch(() => []) : []), [certame?.id, tribunal?.id]);
  if (res.final || pre.carregando || !pre.data) return null;

  const preench = new Map(pre.data.map((p) => [p.criterio_id, p]));
  const ativos = res.criterios.filter((r) => !r.foraDaBase);
  const falta = (r: ResultadoCriterio) => {
    const p = preench.get(r.criterio.id);
    return pendenciasValidacao({
      diagnostico: !!p?.diagnostico, plano: !!p?.plano_acao,
      pontuacao: r.medicoes.length > 0 || !!r.oficial, expectativa: r.medicoes.some((m) => m.expectativa_final != null),
    });
  };
  const grupos: Grupo[] = [];
  if (isGestor && !soUnidade) {
    grupos.push(
      { chave: 'sem-unidade', titulo: 'Sem unidade responsável', dica: 'Defina a unidade na lista de critérios.', itens: ativos.filter((r) => !r.unidadeCriterio) },
      { chave: 'validar', titulo: 'Prontos para validar', dica: 'Os 4 itens estão preenchidos.', itens: ativos.filter((r) => !r.validadoEm && !falta(r).length) },
      { chave: 'incompletos', titulo: 'Incompletos', dica: 'Falta diagnóstico, plano, pontuação ou expectativa.', itens: ativos.filter((r) => !r.validadoEm && r.unidadeCriterio && falta(r).length) },
    );
  } else {
    grupos.push(
      { chave: 'diagnostico', titulo: 'Sem diagnóstico', dica: 'Registre o diagnóstico do critério.', itens: ativos.filter((r) => !r.validadoEm && falta(r).includes('Diagnóstico')) },
      { chave: 'plano', titulo: 'Sem plano de ação', dica: 'Registre o plano para atingir a meta.', itens: ativos.filter((r) => !r.validadoEm && falta(r).includes('Plano de Ação')) },
      { chave: 'expectativa', titulo: 'Sem expectativa final', dica: 'Informe a expectativa na Medição do período.', itens: ativos.filter((r) => !r.validadoEm && falta(r).includes('Expectativa Final')) },
    );
  }
  grupos.push({ chave: 'risco', titulo: 'Em risco', dica: 'Situação marcada como em risco.', itens: ativos.filter((r) => r.situacao === 'em_risco') });
  const comItens = grupos.filter((g) => g.itens.length);

  return (
    <div class="card">
      <div class="card-head"><div><h3>{soUnidade ? 'Minhas pendências' : 'Pendências do tribunal'}</h3>
        <p>{comItens.length ? 'O que falta em cada critério; clique para abrir.' : 'Nada pendente nos critérios deste certame.'}</p></div></div>
      {comItens.length > 0 && (
        <ul class="pendencias" style={{ listStyle: 'none', margin: 0, padding: '0 16px 12px' }}>
          {comItens.map((g) => (
            <li key={g.chave}>
              <span class="badge">{g.itens.length}</span>
              <span><b>{g.titulo}</b> <span class="small muted">· {g.dica}</span><br />
                {/* no celular cada critério vira uma linha tocável (as vírgulas somem) */}
                <span class="small pend-links">
                  {g.itens.slice(0, MAX).map((r, i) => <>{i > 0 && <span class="sep">, </span>}<a href={'/criterios/' + r.criterio.id}>{rotuloCriterio(r.criterio)}</a></>)}
                  {g.itens.length > MAX && <span class="muted mais"> e mais {g.itens.length - MAX}</span>}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
