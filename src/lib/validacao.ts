/** O que falta para o gestor validar o critério (vazio = pronto): os 4 itens da coluna Situação da lista.
 *  Mesma regra de pendencias_validacao (022). */
export function pendenciasValidacao(x: { diagnostico: boolean; plano: boolean; pontuacao: boolean; expectativa: boolean }): string[] {
  const falta: string[] = [];
  if (!x.diagnostico) falta.push('Diagnóstico');
  if (!x.plano) falta.push('Plano de Ação');
  if (!x.pontuacao) falta.push('Pontuação Atual');
  if (!x.expectativa) falta.push('Expectativa Final');
  return falta;
}
