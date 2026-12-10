import type { Situacao } from './types';

/** O que falta para o gestor validar o critério (vazio = pronto). Mesma regra de pendencias_validacao (020). */
export function pendenciasValidacao(x: { diagnostico: boolean; plano: boolean; situacao: Situacao | null | undefined; pontuacao: boolean }): string[] {
  const falta: string[] = [];
  if (!x.diagnostico) falta.push('Diagnóstico');
  if (!x.plano) falta.push('Plano de Ação');
  if (!x.situacao || x.situacao === 'nao_iniciado') falta.push('Situação Atual');
  if (!x.pontuacao) falta.push('Pontuação');
  return falta;
}
