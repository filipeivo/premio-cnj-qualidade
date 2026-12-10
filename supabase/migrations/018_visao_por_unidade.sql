-- =====================================================================
-- Visão restrita do usuário de unidade
-- O usuário de unidade (e o admin no modo "usuário") enxerga e edita SOMENTE os itens em que a sua
-- unidade é a responsável pelo critério (acompanhamentos.unidade_criterio_id). Ser apenas a
-- "unidade da informação" não dá mais acesso. Gestor e admin continuam vendo o tribunal inteiro.
-- Vale para as tabelas (RLS) e para as funções security definer que montam o painel.
-- =====================================================================

-- Unidade de quem atua como usuário de unidade neste tribunal (null para gestor, admin e não membros)
create or replace function minha_unidade(p_tribunal uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select p.unidade_id from perfis p
   where p.id = auth.uid() and p.status = 'ativo' and p.tribunal_id = p_tribunal
     and (p.papel = 'usuario' or (p.papel = 'admin' and p.perfil_ativo = 'usuario'))
$$;

-- Vê o tribunal inteiro: admin (modo administrador) ou gestor do tribunal
create or replace function ve_tribunal(p_tribunal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or is_gestor(p_tribunal)
$$;

-- Usuário de unidade responsável pelo critério (a unidade da informação não conta)
create or replace function is_responsavel(p_tribunal uuid, p_criterio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from acompanhamentos a
     where a.tribunal_id = p_tribunal and a.criterio_id = p_criterio
       and a.unidade_criterio_id is not null and a.unidade_criterio_id = minha_unidade(p_tribunal))
$$;
-- pode_editar(t, c) = is_admin() or is_gestor(t) or is_responsavel(t, c) → RLS de acompanhamentos e medições já segue a nova regra

-- ---------- Painel: o usuário recebe só os itens da sua unidade ----------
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
        'unidade_criterio_id', a.unidade_criterio_id, 'unidade_informacao_id', a.unidade_informacao_id))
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

-- ---------- Preenchimento (lista de critérios): idem ----------
create or replace function preenchimento_criterios(p_certame uuid, p_tribunal uuid)
returns table (criterio_id uuid, diagnostico boolean, plano_acao boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_todos boolean := ve_tribunal(p_tribunal); v_uni uuid := minha_unidade(p_tribunal);
begin
  if not is_membro(p_tribunal) or (not v_todos and v_uni is null) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  return query
    select a.criterio_id,
           coalesce(trim(a.diagnostico), '') <> '',
           coalesce(trim(a.plano_acao), '') <> ''
      from acompanhamentos a
      join criterios k on k.id = a.criterio_id
     where a.tribunal_id = p_tribunal and k.certame_id = p_certame
       and (v_todos or a.unidade_criterio_id = v_uni);
end $$;

-- ---------- Histórico do critério: só de item da própria unidade ----------
-- A função original passa a ser interna; a pública verifica o acesso antes. O histórico do requisito
-- (soma dos itens) só vai para o usuário se todos os itens do requisito forem da sua unidade.
do $$ begin
  if exists (select 1 from pg_proc where proname = 'historico_criterio' and pronamespace = 'public'::regnamespace)
     and not exists (select 1 from pg_proc where proname = 'historico_criterio_completo' and pronamespace = 'public'::regnamespace) then
    alter function historico_criterio(uuid, uuid) rename to historico_criterio_completo;
  end if;
end $$;
revoke execute on function historico_criterio_completo(uuid, uuid) from public, anon, authenticated;

create or replace function historico_criterio(p_tribunal uuid, p_criterio uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_todos boolean := ve_tribunal(p_tribunal); v_uni uuid := minha_unidade(p_tribunal); v jsonb;
begin
  if not is_membro(p_tribunal) or not (v_todos or is_responsavel(p_tribunal, p_criterio)) then
    raise exception 'Acesso negado a este critério.' using errcode = '42501';
  end if;
  v := historico_criterio_completo(p_tribunal, p_criterio);
  if not v_todos and exists (
       select 1 from criterios k join criterios irmao on irmao.requisito_id = k.requisito_id and irmao.id <> k.id
         join acompanhamentos a on a.criterio_id = irmao.id and a.tribunal_id = p_tribunal
        where k.id = p_criterio and a.unidade_criterio_id is distinct from v_uni) then
    v := jsonb_set(v, '{requisitos}', '[]'::jsonb);
  end if;
  return v;
end $$;
revoke execute on function historico_criterio(uuid, uuid) from public, anon;
grant execute on function historico_criterio(uuid, uuid) to authenticated;

-- ---------- Resultados oficiais: o usuário lê só as linhas que contêm itens da sua unidade ----------
drop policy if exists resultados_oficiais_leitura on resultados_oficiais;
create policy resultados_oficiais_leitura on resultados_oficiais for select to authenticated
  using (ve_tribunal(tribunal_id) or exists (select 1 from unnest(criterios) cid where is_responsavel(tribunal_id, cid)));
drop policy if exists resultados_oficiais_itens_leitura on resultados_oficiais_itens;
create policy resultados_oficiais_itens_leitura on resultados_oficiais_itens for select to authenticated
  using (exists (select 1 from resultados_oficiais r where r.id = resultado_id
                  and (ve_tribunal(r.tribunal_id) or is_responsavel(r.tribunal_id, criterio_id))));

-- ---------- Unidades e responsáveis: o usuário vê só a própria unidade ----------
drop policy if exists unidades_leitura on unidades;
create policy unidades_leitura on unidades for select to authenticated
  using (ve_tribunal(tribunal_id) or id = minha_unidade(tribunal_id));
drop policy if exists unidade_resp_leitura on unidade_responsaveis;
create policy unidade_resp_leitura on unidade_responsaveis for select to authenticated
  using (exists (select 1 from unidades u where u.id = unidade_id
                  and (ve_tribunal(u.tribunal_id) or u.id = minha_unidade(u.tribunal_id))));

revoke execute on function minha_unidade(uuid), ve_tribunal(uuid) from public, anon;
grant execute on function minha_unidade(uuid), ve_tribunal(uuid) to authenticated;
