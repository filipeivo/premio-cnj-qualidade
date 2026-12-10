-- =====================================================================
-- Preenchimento do acompanhamento de cada critério (para a lista de critérios)
-- Diz apenas SE o diagnóstico e o plano de ação foram preenchidos, sem expor o texto
-- (o painel geral, visível a todos do tribunal, não traz esses conteúdos).
-- =====================================================================
create or replace function preenchimento_criterios(p_certame uuid, p_tribunal uuid)
returns table (criterio_id uuid, diagnostico boolean, plano_acao boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_membro(p_tribunal) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  return query
    select a.criterio_id,
           coalesce(trim(a.diagnostico), '') <> '',
           coalesce(trim(a.plano_acao), '') <> ''
      from acompanhamentos a
      join criterios k on k.id = a.criterio_id
     where a.tribunal_id = p_tribunal and k.certame_id = p_certame;
end $$;

revoke execute on function preenchimento_criterios(uuid, uuid) from public, anon;
grant execute on function preenchimento_criterios(uuid, uuid) to authenticated;
