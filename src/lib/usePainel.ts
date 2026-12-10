import { useMemo } from 'preact/hooks';
import { useApp, useAsync } from './app';
import { getEstrutura, getPainel } from './data';
import { calcular, type Resultado } from './score';
import type { Estrutura, Painel } from './types';
import { mesesEntre } from './format';

/** Estrutura do certame + painel do tribunal em foco + resultado calculado. */
export function usePainel() {
  const { certame, tribunal } = useApp();
  const st = useAsync(async () => {
    if (!certame || !tribunal) return null;
    const [est, painel] = await Promise.all([getEstrutura(certame.id), getPainel(certame.id, tribunal.id)]);
    return { est, painel };
  }, [certame?.id, tribunal?.id]);

  const res = useMemo(() => {
    if (!st.data || !tribunal) return null;
    const r: Resultado = calcular(st.data.est, { ramo: tribunal.ramo, sigla: tribunal.sigla, porte: tribunal.porte }, st.data.painel);
    return r;
  }, [st.data, tribunal?.ramo, tribunal?.sigla, tribunal?.porte]);

  const mesesCertame = useMemo(
    () => (certame ? mesesEntre(certame.data_inicio, certame.data_fim) : []),
    [certame?.id]);

  return {
    est: st.data?.est as Estrutura | undefined,
    painel: st.data?.painel as Painel | undefined,
    res, mesesCertame,
    carregando: st.carregando, erro: st.erro, recarregar: st.recarregar,
  };
}
