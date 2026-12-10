-- =====================================================================
-- Validação do gestor: os 4 itens exibidos na coluna Situação da lista de critérios
-- Diagnóstico, Plano de Ação, Pontuação Atual (medição ou resultado oficial) e Expectativa Final
-- (medição com expectativa). Substitui a regra de 020 (que pedia Situação Atual em vez da Expectativa).
-- =====================================================================
create or replace function pendencias_validacao(p_tribunal uuid, p_criterio uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when coalesce(trim(a.diagnostico), '') = '' then 'Diagnóstico' end,
    case when coalesce(trim(a.plano_acao), '') = '' then 'Plano de Ação' end,
    case when not exists (select 1 from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = p_criterio)
          and not exists (select 1 from resultados_oficiais o where o.tribunal_id = p_tribunal and p_criterio = any(o.criterios))
         then 'Pontuação Atual' end,
    case when not exists (select 1 from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = p_criterio
                           and m.expectativa_final is not null)
         then 'Expectativa Final' end
  ], null)
  from (select 1) x left join acompanhamentos a on a.tribunal_id = p_tribunal and a.criterio_id = p_criterio
$$;
revoke execute on function pendencias_validacao(uuid, uuid) from public, anon, authenticated;
