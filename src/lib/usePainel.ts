import { useMemo } from 'preact/hooks';
import { useApp, useAsync } from './app';
import { getEstrutura, getPainel } from './data';
import { calcular, type Resultado } from './score';
import type { Estrutura, Painel } from './types';
import { mesesEntre } from './format';

/** Estrutura do certame + painel do tribunal em foco + resultado calculado.
 *  Usuário de unidade: só os critérios em que a sua unidade é a responsável (o banco já filtra o painel). */
export function usePainel() {
  const { certame, tribunal, papelAtivo, perfil } = useApp();
  const soUnidade = papelAtivo === 'usuario';
  const unidade = soUnidade ? perfil?.unidade_id ?? null : null;
  const st = useAsync(async () => {
    if (!certame || !tribunal) return null;
    const [est, painel] = await Promise.all([getEstrutura(certame.id), getPainel(certame.id, tribunal.id)]);
    return { est, painel };
  }, [certame?.id, tribunal?.id]);

  const est = useMemo(() => {
    if (!st.data) return undefined;
    if (!soUnidade) return st.data.est;
    const meus = new Set(st.data.painel.acompanhamentos.filter((a) => unidade && a.unidade_criterio_id === unidade).map((a) => a.criterio_id));
    const criterios = st.data.est.criterios.filter((c) => meus.has(c.id));
    const comItens = new Set(criterios.map((c) => c.subpremio_id).filter(Boolean));
    return { ...st.data.est, criterios, subpremios: st.data.est.subpremios.filter((s) => comItens.has(s.id) || (s.criterio_id && meus.has(s.criterio_id))) };
  }, [st.data, soUnidade, unidade]);

  const res = useMemo(() => {
    if (!est || !st.data || !tribunal) return null;
    const r: Resultado = calcular(est, { ramo: tribunal.ramo, sigla: tribunal.sigla, porte: tribunal.porte }, st.data.painel);
    return r;
  }, [est, st.data, tribunal?.ramo, tribunal?.sigla, tribunal?.porte]);

  const mesesCertame = useMemo(
    () => (certame ? mesesEntre(certame.data_inicio, certame.data_fim) : []),
    [certame?.id]);

  return {
    est: est as Estrutura | undefined,
    soUnidade,
    painel: st.data?.painel as Painel | undefined,
    res, mesesCertame,
    carregando: st.carregando, erro: st.erro, recarregar: st.recarregar,
  };
}
