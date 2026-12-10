import { useApp, useAsync } from './app';
import { getCiclosTribunal } from './data';
import { dataBR, diasEntre, situacaoCiclo } from './format';
import type { CicloResumo } from './types';

/** Períodos de medição do certame em foco, com o período aberto agora e o próximo.
 *  Sem a migração 026 aplicada (RPC inexistente), devolve lista vazia sem quebrar a tela. */
export function useCiclos() {
  const { certame, tribunal } = useApp();
  const st = useAsync(async () => {
    if (!certame || !tribunal) return null;
    return getCiclosTribunal(certame.id, tribunal.id).catch(() => null);
  }, [certame?.id, tribunal?.id]);
  const hoje = st.data?.hoje ?? new Date().toISOString().slice(0, 10);
  const ciclos = st.data?.ciclos ?? [];
  const sit = (c: CicloResumo) => situacaoCiclo(c, hoje, c.reaberto_ate);
  const abertos = ciclos.filter((c) => sit(c) === 'aberto');
  const proximo = ciclos.find((c) => sit(c) === 'agendado') ?? null;
  return { hoje, ciclos, abertos, proximo, sit, config: st.data?.config ?? null, carregando: st.carregando, recarregar: st.recarregar, disponivel: !!st.data };
}

/** Fim efetivo do prazo (com reabertura). */
export const fimPrazo = (c: { fecha_em: string }, reabertoAte?: string | null) =>
  reabertoAte && reabertoAte > c.fecha_em ? reabertoAte : c.fecha_em;

/** Texto do prazo: "aberto até 17/12/2026 (faltam 2 dias)", "abre em …", "encerrado em …". */
export function textoPrazo(c: { abre_em: string; fecha_em: string }, hoje: string, reabertoAte?: string | null): string {
  const s = situacaoCiclo(c, hoje, reabertoAte);
  if (s === 'agendado') return `abre em ${dataBR(c.abre_em)}`;
  const fim = fimPrazo(c, reabertoAte);
  if (s === 'encerrado') return `encerrado em ${dataBR(fim)}`;
  const d = diasEntre(hoje, fim);
  const resto = d <= 0 ? 'último dia' : d === 1 ? 'falta 1 dia' : `faltam ${d} dias`;
  return `${reabertoAte && reabertoAte > c.fecha_em ? 'reaberto' : 'aberto'} até ${dataBR(fim)} (${resto})`;
}
