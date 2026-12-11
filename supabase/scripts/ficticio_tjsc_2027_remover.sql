-- =====================================================================
-- Remove os dados fictícios lançados por ficticio_tjsc_2027.sql.
-- Apaga só o que está na lista guardada em config_sistema('ficticio_tjsc_2027') e continua intocado:
--   * medições cujo feedback ainda começa por "[FICTÍCIO]" (uma medição editada de verdade fica);
--   * acompanhamentos criados pela carga que ainda estão sem diagnóstico, plano de ação e meta.
-- =====================================================================
do $$
declare v jsonb := (select valor::jsonb from config_sistema where chave = 'ficticio_tjsc_2027'); n_m int; n_a int;
begin
  if v is null then raise exception 'Nada a remover: config_sistema.ficticio_tjsc_2027 não existe.'; end if;
  delete from medicoes
   where id in (select x::uuid from jsonb_array_elements_text(v -> 'medicoes') x)
     and feedback like '[FICTÍCIO]%';
  get diagnostics n_m = row_count;
  delete from acompanhamentos
   where id in (select x::uuid from jsonb_array_elements_text(v -> 'acompanhamentos') x)
     and diagnostico is null and plano_acao is null and meta_pontuacao is null
     and not exists (select 1 from medicoes m where m.tribunal_id = acompanhamentos.tribunal_id and m.criterio_id = acompanhamentos.criterio_id);
  get diagnostics n_a = row_count;
  delete from config_sistema where chave = 'ficticio_tjsc_2027';
  raise notice 'Removidas % medições e % acompanhamentos fictícios', n_m, n_a;
end $$;
