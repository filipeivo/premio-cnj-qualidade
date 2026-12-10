-- =====================================================================
-- Validação do critério pelo gestor do Prêmio
-- Com diagnóstico, plano de ação, situação atual (diferente de "não iniciado") e pontuação (medição ou
-- resultado oficial) preenchidos, o gestor valida o trabalho do critério; fica registrado quando e por quem.
-- Validado, o critério fica bloqueado para o usuário da unidade: acompanhamento e medições só mudam
-- pelo gestor (ou admin), que também pode desfazer a validação.
-- =====================================================================
alter table acompanhamentos add column if not exists validado_em  timestamptz;
alter table acompanhamentos add column if not exists validado_por uuid references auth.users(id) on delete set null;

-- O que falta para validar (vazio = pronto). Mesma regra usada na tela.
create or replace function pendencias_validacao(p_tribunal uuid, p_criterio uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when coalesce(trim(a.diagnostico), '') = '' then 'Diagnóstico' end,
    case when coalesce(trim(a.plano_acao), '') = '' then 'Plano de Ação' end,
    case when a.situacao is null or a.situacao = 'nao_iniciado' then 'Situação Atual' end,
    case when not exists (select 1 from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = p_criterio)
          and not exists (select 1 from resultados_oficiais o where o.tribunal_id = p_tribunal and p_criterio = any(o.criterios))
         then 'Pontuação' end
  ], null)
  from (select 1) x left join acompanhamentos a on a.tribunal_id = p_tribunal and a.criterio_id = p_criterio
$$;

create or replace function validar_criterio(p_tribunal uuid, p_criterio uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_falta text[]; v_em timestamptz;
begin
  if not ve_tribunal(p_tribunal) then
    raise exception 'Apenas o gestor do Prêmio pode validar critérios.' using errcode = '42501';
  end if;
  if not exists (select 1 from acompanhamentos where tribunal_id = p_tribunal and criterio_id = p_criterio) then
    raise exception 'Critério sem acompanhamento neste tribunal.' using errcode = 'P0001';
  end if;
  v_falta := pendencias_validacao(p_tribunal, p_criterio);
  if cardinality(v_falta) > 0 then
    raise exception 'Para validar, preencha: %.', array_to_string(v_falta, ', ') using errcode = 'P0001';
  end if;
  update acompanhamentos set validado_em = now(), validado_por = auth.uid()
   where tribunal_id = p_tribunal and criterio_id = p_criterio
  returning validado_em into v_em;
  return v_em;
end $$;

create or replace function desfazer_validacao(p_tribunal uuid, p_criterio uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ve_tribunal(p_tribunal) then
    raise exception 'Apenas o gestor do Prêmio pode desfazer a validação.' using errcode = '42501';
  end if;
  update acompanhamentos set validado_em = null, validado_por = null
   where tribunal_id = p_tribunal and criterio_id = p_criterio;
end $$;

-- pendencias_validacao é interna (a tela calcula o mesmo com os dados que o usuário já pode ver)
revoke execute on function pendencias_validacao(uuid, uuid) from public, anon, authenticated;
revoke execute on function validar_criterio(uuid, uuid), desfazer_validacao(uuid, uuid) from public, anon;
grant execute on function validar_criterio(uuid, uuid), desfazer_validacao(uuid, uuid) to authenticated;

-- ---------- Bloqueio: validado, só gestor/admin altera ----------
-- (sem usuário autenticado = rotina administrativa, ex.: importação pelo SQL; não é bloqueada)
create or replace function acompanhamentos_bloqueio_validacao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or ve_tribunal(new.tribunal_id) then return new; end if;
  if new.validado_em is distinct from old.validado_em or new.validado_por is distinct from old.validado_por then
    raise exception 'Apenas o gestor do Prêmio pode validar ou desfazer a validação.' using errcode = '42501';
  end if;
  if old.validado_em is not null then
    raise exception 'Critério validado pelo gestor do Prêmio em %: alterações bloqueadas.', to_char(old.validado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_acomp_bloqueio_validacao on acompanhamentos;
create trigger trg_acomp_bloqueio_validacao before update on acompanhamentos
  for each row execute function acompanhamentos_bloqueio_validacao();

create or replace function medicoes_bloqueio_validacao() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_trib uuid := coalesce(new.tribunal_id, old.tribunal_id); v_crit uuid := coalesce(new.criterio_id, old.criterio_id); v_em timestamptz;
begin
  if auth.uid() is null or ve_tribunal(v_trib) then return coalesce(new, old); end if;
  select a.validado_em into v_em from acompanhamentos a where a.tribunal_id = v_trib and a.criterio_id = v_crit;
  if v_em is not null then
    raise exception 'Critério validado pelo gestor do Prêmio em %: medições bloqueadas.', to_char(v_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_medicoes_bloqueio_validacao on medicoes;
create trigger trg_medicoes_bloqueio_validacao before insert or update or delete on medicoes
  for each row execute function medicoes_bloqueio_validacao();

-- ---------- Painel: informa a validação de cada critério ----------
create or replace function painel(p_certame uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_todos boolean := ve_tribunal(p_tribunal); v_uni uuid := minha_unidade(p_tribunal);
begin
  if not is_membro(p_tribunal) or (not v_todos and v_uni is null) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'acompanhamentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', a.criterio_id, 'meta_pontuacao', a.meta_pontuacao, 'situacao', a.situacao,
        'unidade_criterio_id', a.unidade_criterio_id, 'unidade_informacao_id', a.unidade_informacao_id,
        'validado_em', a.validado_em,
        'validado_por_nome', (select p.nome from perfis p where p.id = a.validado_por)))
      from acompanhamentos a join criterios k on k.id = a.criterio_id
      where a.tribunal_id = p_tribunal and k.certame_id = p_certame
        and (v_todos or a.unidade_criterio_id = v_uni)), '[]'::jsonb),
    'medicoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', m.criterio_id, 'competencia', m.competencia,
        'pontuacao', m.pontuacao, 'expectativa_final', m.expectativa_final) order by m.competencia)
      from medicoes m join criterios k on k.id = m.criterio_id
      where m.tribunal_id = p_tribunal and k.certame_id = p_certame
        and (v_todos or exists (select 1 from acompanhamentos a where a.tribunal_id = p_tribunal
                                 and a.criterio_id = m.criterio_id and a.unidade_criterio_id = v_uni))), '[]'::jsonb),
    'unidades', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome) order by u.sigla)
      from unidades u where u.tribunal_id = p_tribunal
        and (v_todos or u.id = v_uni or u.id in (
          select a.unidade_informacao_id from acompanhamentos a join criterios k on k.id = a.criterio_id
           where a.tribunal_id = p_tribunal and k.certame_id = p_certame and a.unidade_criterio_id = v_uni))), '[]'::jsonb),
    'oficiais', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'requisito_id', o.requisito_id, 'inciso', o.inciso, 'alinea', o.alinea, 'descricao', o.descricao,
        'maximo', o.pontuacao_maxima, 'pontuacao', o.pontuacao, 'comentario', o.comentario, 'criterios', to_jsonb(o.criterios),
        'itens', coalesce((select jsonb_agg(jsonb_build_object('criterio_id', i.criterio_id, 'pontuacao', i.pontuacao,
                                                                'maximo', i.pontuacao_maxima, 'origem', i.origem))
                           from resultados_oficiais_itens i where i.resultado_id = o.id
                            and (v_todos or exists (select 1 from acompanhamentos a where a.tribunal_id = p_tribunal
                                                     and a.criterio_id = i.criterio_id and a.unidade_criterio_id = v_uni))), '[]'::jsonb)
      ) order by o.ordem, o.inciso, o.alinea)
      from resultados_oficiais o where o.tribunal_id = p_tribunal and o.certame_id = p_certame
        and (v_todos or exists (select 1 from unnest(o.criterios) cid join acompanhamentos a
                                  on a.criterio_id = cid and a.tribunal_id = p_tribunal
                                 where a.unidade_criterio_id = v_uni))), '[]'::jsonb)
  );
end $$;
