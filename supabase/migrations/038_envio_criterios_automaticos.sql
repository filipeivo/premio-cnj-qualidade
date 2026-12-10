-- =====================================================================
-- Envio da medição do período: os critérios com coleta automática (Sistema do tribunal ou DataJud) também
-- entram na conferência. Neles a nota atual vem da coleta, mas a unidade precisa registrar a expectativa
-- (ou o valor esperado, nos itens por faixas) e o feedback antes de enviar. Nos manuais, continua exigida
-- também a pontuação (ou o valor do indicador). A mensagem diz o que falta em cada critério.
-- =====================================================================

create or replace function enviar_medicao_ciclo(p_ciclo uuid, p_tribunal uuid, p_unidade uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_ve boolean := ve_tribunal(p_tribunal); v_falta text[]; v_em timestamptz := now();
begin
  if not (v_ve or minha_unidade(p_tribunal) = p_unidade) then
    raise exception 'Você não pode enviar a medição desta unidade.' using errcode = '42501';
  end if;
  v_ciclo := ciclo_do_tribunal(p_ciclo, p_tribunal);
  if not v_ve and not ciclo_aberto(p_ciclo, p_tribunal, p_unidade) then
    raise exception 'O período de medição está fechado. Peça ao gestor do Prêmio para reabrir.' using errcode = 'P0001';
  end if;
  select array_agg(x.nome || ' (' || array_to_string(x.faltas, ', ') || ')' order by x.ordem, x.codigo) into v_falta
    from (select k.ordem, k.codigo, coalesce(nullif(trim(k.apelido), ''), k.codigo) as nome,
                 array_remove(array[
                   case when coalesce(a.fonte, k.fonte) = 'manual' and q.pontuacao is null then 'pontuação' end,
                   case when q.expectativa_final is null then 'expectativa' end,
                   case when coalesce(trim(q.feedback), '') = '' then 'feedback' end], null) as faltas
            from acompanhamentos a join criterios k on k.id = a.criterio_id
            left join medicoes_quinzenais q on q.tribunal_id = a.tribunal_id and q.criterio_id = a.criterio_id and q.data = v_ciclo.data_referencia
           where a.tribunal_id = p_tribunal and a.unidade_criterio_id = p_unidade and k.certame_id = v_ciclo.certame_id and k.ativo
             and a.situacao <> 'nao_se_aplica' and a.validado_em is null
             and max_criterio_tribunal(k.id, p_tribunal) is not null) x
   where cardinality(x.faltas) > 0;
  if v_falta is not null then
    raise exception 'Falta preencher: %.', array_to_string(v_falta, '; ') using errcode = 'P0001';
  end if;
  insert into ciclo_envios (ciclo_id, tribunal_id, unidade_id, enviado_em, enviado_por)
  values (p_ciclo, p_tribunal, p_unidade, v_em, auth.uid())
  on conflict (ciclo_id, tribunal_id, unidade_id) do update set enviado_em = excluded.enviado_em, enviado_por = excluded.enviado_por;
  return v_em;
end $$;
revoke all on function enviar_medicao_ciclo(uuid, uuid, uuid) from public, anon;
grant execute on function enviar_medicao_ciclo(uuid, uuid, uuid) to authenticated;
