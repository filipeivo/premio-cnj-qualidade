-- =====================================================================
-- Segurança: funções auxiliares, cadastro, RLS e RPCs
-- Regra central: ninguém (exceto admin) acessa dados de outro tribunal.
-- =====================================================================

-- ---------- Funções auxiliares ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and status = 'ativo' and papel = 'admin')
$$;

create or replace function meu_tribunal() returns uuid
language sql stable security definer set search_path = public as $$
  select tribunal_id from perfis where id = auth.uid() and status = 'ativo'
$$;

create or replace function is_gestor(p_tribunal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and status = 'ativo'
                 and papel = 'gestor' and tribunal_id = p_tribunal)
$$;

create or replace function is_membro(p_tribunal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or exists (select 1 from perfis where id = auth.uid() and status = 'ativo'
                               and tribunal_id = p_tribunal)
$$;

-- usuário de unidade responsável (pelo critério ou pela informação)
create or replace function is_responsavel(p_tribunal uuid, p_criterio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfis p
    join acompanhamentos a on a.tribunal_id = p.tribunal_id and a.criterio_id = p_criterio
    where p.id = auth.uid() and p.status = 'ativo' and p.papel = 'usuario'
      and p.tribunal_id = p_tribunal and p.unidade_id is not null
      and (a.unidade_criterio_id = p.unidade_id or a.unidade_informacao_id = p.unidade_id))
$$;

create or replace function pode_editar(p_tribunal uuid, p_criterio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_admin() or is_gestor(p_tribunal) or is_responsavel(p_tribunal, p_criterio)
$$;

-- ---------- Cadastro (trigger em auth.users) ----------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_conv  convites%rowtype;
  v_nome  text := coalesce(nullif(trim(new.raw_user_meta_data->>'nome'), ''), split_part(new.email, '@', 1));
  v_tstr  text := new.raw_user_meta_data->>'tribunal_id';
  v_trib  uuid;
  v_papel papel_t := case when new.raw_user_meta_data->>'papel' = 'gestor' then 'gestor'::papel_t else 'usuario'::papel_t end;
begin
  select * into v_conv from convites
   where lower(email) = lower(new.email) and usado_em is null
   order by created_at desc limit 1;

  if found then
    begin
      insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id, aprovado_por, aprovado_em)
      values (new.id, v_nome, new.email, v_conv.papel, 'ativo', v_conv.tribunal_id, v_conv.unidade_id, v_conv.criado_por, now());
      update convites set usado_em = now() where id = v_conv.id;
      return new;
    exception when others then
      -- limite atingido: cai para cadastro pendente
      insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id)
      values (new.id, v_nome, new.email, v_conv.papel, 'pendente', v_conv.tribunal_id, null);
      return new;
    end;
  end if;

  if v_tstr ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_trib := v_tstr::uuid;
  end if;
  if v_trib is null or not exists (select 1 from tribunais where id = v_trib and ativo) then
    raise exception 'Selecione um tribunal válido para o cadastro.' using errcode = 'P0001';
  end if;
  insert into perfis (id, nome, email, papel, status, tribunal_id)
  values (new.id, v_nome, new.email, v_papel, 'pendente', v_trib);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ---------- Guardas adicionais ----------
create or replace function acompanhamentos_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.unidade_criterio_id is not null and not exists
     (select 1 from unidades where id = new.unidade_criterio_id and tribunal_id = new.tribunal_id) then
    raise exception 'Unidade responsável pelo critério não pertence ao tribunal.' using errcode = 'P0001';
  end if;
  if new.unidade_informacao_id is not null and not exists
     (select 1 from unidades where id = new.unidade_informacao_id and tribunal_id = new.tribunal_id) then
    raise exception 'Unidade responsável pela informação não pertence ao tribunal.' using errcode = 'P0001';
  end if;
  if auth.uid() is not null and tg_op = 'UPDATE' and not (is_admin() or is_gestor(new.tribunal_id)) then
    if new.unidade_criterio_id is distinct from old.unidade_criterio_id
       or new.unidade_informacao_id is distinct from old.unidade_informacao_id
       or new.tribunal_id <> old.tribunal_id or new.criterio_id <> old.criterio_id then
      raise exception 'Somente o gestor pode alterar as unidades responsáveis.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_acomp_guard on acompanhamentos;
create trigger trg_acomp_guard before insert or update on acompanhamentos
  for each row execute function acompanhamentos_guard();

create or replace function convites_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email := lower(trim(new.email));
  new.criado_por := coalesce(new.criado_por, auth.uid());
  if new.papel = 'usuario' then
    if not exists (select 1 from unidades where id = new.unidade_id and tribunal_id = new.tribunal_id) then
      raise exception 'A unidade não pertence ao tribunal.' using errcode = 'P0001';
    end if;
    if exists (select 1 from perfis where unidade_id = new.unidade_id and papel = 'usuario' and status = 'ativo') then
      raise exception 'Esta unidade já possui um usuário ativo.' using errcode = 'P0001';
    end if;
    if exists (select 1 from convites where unidade_id = new.unidade_id and usado_em is null and id <> new.id) then
      raise exception 'Já existe um convite aberto para esta unidade.' using errcode = 'P0001';
    end if;
  end if;
  if exists (select 1 from perfis where lower(email) = new.email) then
    raise exception 'Este e-mail já possui cadastro.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_convites_guard on convites;
create trigger trg_convites_guard before insert on convites
  for each row execute function convites_guard();

-- ---------- RLS ----------
alter table ramos            enable row level security;
alter table tribunais        enable row level security;
alter table certames         enable row level security;
alter table selos            enable row level security;
alter table eixos            enable row level security;
alter table subpremios       enable row level security;
alter table criterios        enable row level security;
alter table criterio_ramos   enable row level security;
alter table unidades         enable row level security;
alter table perfis           enable row level security;
alter table convites         enable row level security;
alter table acompanhamentos  enable row level security;
alter table medicoes         enable row level security;

-- Regras do prêmio são públicas (leitura); escrita só admin
do $$
declare t text;
begin
  foreach t in array array['ramos','tribunais','certames','selos','eixos','subpremios','criterios','criterio_ramos'] loop
    execute format('drop policy if exists %1$s_leitura on %1$s', t);
    execute format('create policy %1$s_leitura on %1$s for select to anon, authenticated using (true)', t);
    execute format('drop policy if exists %1$s_admin on %1$s', t);
    execute format('create policy %1$s_admin on %1$s for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- Unidades
drop policy if exists unidades_leitura on unidades;
create policy unidades_leitura on unidades for select to authenticated using (is_membro(tribunal_id));
drop policy if exists unidades_escrita on unidades;
create policy unidades_escrita on unidades for all to authenticated
  using (is_admin() or is_gestor(tribunal_id)) with check (is_admin() or is_gestor(tribunal_id));

-- Perfis
drop policy if exists perfis_leitura on perfis;
create policy perfis_leitura on perfis for select to authenticated
  using (id = auth.uid() or is_admin() or is_gestor(tribunal_id));
drop policy if exists perfis_proprio on perfis;
create policy perfis_proprio on perfis for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on perfis from anon, authenticated;
grant update (nome) on perfis to authenticated;

-- Convites
drop policy if exists convites_rw on convites;
create policy convites_rw on convites for all to authenticated
  using (is_admin() or (papel = 'usuario' and is_gestor(tribunal_id)))
  with check (is_admin() or (papel = 'usuario' and is_gestor(tribunal_id)));

-- Acompanhamentos
drop policy if exists acomp_leitura on acompanhamentos;
create policy acomp_leitura on acompanhamentos for select to authenticated
  using (pode_editar(tribunal_id, criterio_id));
drop policy if exists acomp_insert on acompanhamentos;
create policy acomp_insert on acompanhamentos for insert to authenticated
  with check (is_admin() or is_gestor(tribunal_id));
drop policy if exists acomp_update on acompanhamentos;
create policy acomp_update on acompanhamentos for update to authenticated
  using (pode_editar(tribunal_id, criterio_id)) with check (pode_editar(tribunal_id, criterio_id));
drop policy if exists acomp_delete on acompanhamentos;
create policy acomp_delete on acompanhamentos for delete to authenticated
  using (is_admin() or is_gestor(tribunal_id));

-- Medições
drop policy if exists med_leitura on medicoes;
create policy med_leitura on medicoes for select to authenticated
  using (pode_editar(tribunal_id, criterio_id));
drop policy if exists med_insert on medicoes;
create policy med_insert on medicoes for insert to authenticated
  with check (pode_editar(tribunal_id, criterio_id));
drop policy if exists med_update on medicoes;
create policy med_update on medicoes for update to authenticated
  using (pode_editar(tribunal_id, criterio_id)) with check (pode_editar(tribunal_id, criterio_id));
drop policy if exists med_delete on medicoes;
create policy med_delete on medicoes for delete to authenticated
  using (is_admin() or is_gestor(tribunal_id));

-- ---------- RPCs ----------

-- Painel geral do tribunal (todos os membros do tribunal; sem diagnóstico/feedback)
create or replace function painel(p_certame uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_membro(p_tribunal) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'acompanhamentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', a.criterio_id, 'meta_pontuacao', a.meta_pontuacao, 'situacao', a.situacao,
        'unidade_criterio_id', a.unidade_criterio_id, 'unidade_informacao_id', a.unidade_informacao_id))
      from acompanhamentos a join criterios k on k.id = a.criterio_id
      where a.tribunal_id = p_tribunal and k.certame_id = p_certame), '[]'::jsonb),
    'medicoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', m.criterio_id, 'competencia', m.competencia,
        'pontuacao', m.pontuacao, 'expectativa_final', m.expectativa_final) order by m.competencia)
      from medicoes m join criterios k on k.id = m.criterio_id
      where m.tribunal_id = p_tribunal and k.certame_id = p_certame), '[]'::jsonb),
    'unidades', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome) order by u.sigla)
      from unidades u where u.tribunal_id = p_tribunal), '[]'::jsonb)
  );
end $$;

-- Resultados consolidados públicos (apenas tribunais que liberaram a página)
create or replace function resultados_publicos(p_certame uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with cert as (select * from certames where id = p_certame),
  trib as (select * from tribunais where pagina_publica and ativo),
  crit as (
    select k.id, k.eixo_id, cr.ramo, cr.pontuacao_maxima
    from criterios k join criterio_ramos cr on cr.criterio_id = k.id
    where k.certame_id = p_certame and k.subpremio_id is null and k.ativo),
  ult as (
    select distinct on (m.tribunal_id, m.criterio_id)
      m.tribunal_id, m.criterio_id, m.pontuacao, m.expectativa_final
    from medicoes m
    join trib t on t.id = m.tribunal_id
    join crit c on c.id = m.criterio_id and c.ramo = t.ramo
    order by m.tribunal_id, m.criterio_id, m.competencia desc),
  base as (
    select t.id as tribunal_id, c.eixo_id, c.pontuacao_maxima as maximo,
           coalesce(u.pontuacao, 0) as atual,
           coalesce(u.expectativa_final, u.pontuacao, 0) as expectativa
    from trib t join crit c on c.ramo = t.ramo
    left join ult u on u.tribunal_id = t.id and u.criterio_id = c.id),
  meses as (
    select generate_series(date_trunc('month', c.data_inicio), date_trunc('month', least(c.data_fim, current_date)), interval '1 month')::date as mes
    from cert c),
  serie as (
    select t.id as tribunal_id, ms.mes,
      sum(coalesce((select m.pontuacao from medicoes m
                    where m.tribunal_id = t.id and m.criterio_id = c.id and m.competencia <= ms.mes
                    order by m.competencia desc limit 1), 0)) as atual
    from trib t cross join meses ms join crit c on c.ramo = t.ramo
    group by t.id, ms.mes)
  select coalesce(jsonb_agg(x order by x->>'sigla'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', t.id, 'sigla', t.sigla, 'nome', t.nome, 'ramo', t.ramo, 'uf', t.uf,
      'maximo', (select coalesce(sum(maximo), 0) from base b where b.tribunal_id = t.id),
      'atual', (select coalesce(sum(atual), 0) from base b where b.tribunal_id = t.id),
      'expectativa', (select coalesce(sum(expectativa), 0) from base b where b.tribunal_id = t.id),
      'eixos', (select coalesce(jsonb_agg(jsonb_build_object('eixo_id', e.eixo_id, 'maximo', e.maximo, 'atual', e.atual, 'expectativa', e.expectativa)), '[]'::jsonb)
                from (select eixo_id, sum(maximo) maximo, sum(atual) atual, sum(expectativa) expectativa
                      from base b where b.tribunal_id = t.id group by eixo_id) e),
      'serie', (select coalesce(jsonb_agg(jsonb_build_object('mes', s.mes, 'atual', s.atual) order by s.mes), '[]'::jsonb)
                from serie s where s.tribunal_id = t.id)
    ) as x
    from trib t
  ) q
$$;

-- Gestor libera/oculta a página pública do seu tribunal
create or replace function definir_pagina_publica(p_tribunal uuid, p_valor boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() or is_gestor(p_tribunal)) then
    raise exception 'Apenas o gestor do tribunal pode alterar a página pública.' using errcode = '42501';
  end if;
  update tribunais set pagina_publica = p_valor where id = p_tribunal;
end $$;

-- Aprovar cadastro pendente
create or replace function aprovar_usuario(p_perfil uuid, p_unidade uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare v perfis%rowtype;
begin
  select * into v from perfis where id = p_perfil;
  if not found then raise exception 'Cadastro não encontrado.' using errcode = 'P0001'; end if;
  if not (is_admin() or (v.papel = 'usuario' and is_gestor(v.tribunal_id))) then
    raise exception 'Sem permissão para aprovar este cadastro.' using errcode = '42501';
  end if;
  update perfis set status = 'ativo',
                    unidade_id = case when v.papel = 'usuario' then coalesce(p_unidade, v.unidade_id) else null end,
                    aprovado_por = auth.uid(), aprovado_em = now()
   where id = p_perfil;
end $$;

-- Ativar / inativar usuário
create or replace function alterar_status_usuario(p_perfil uuid, p_status status_usuario_t) returns void
language plpgsql security definer set search_path = public as $$
declare v perfis%rowtype;
begin
  select * into v from perfis where id = p_perfil;
  if not found then raise exception 'Cadastro não encontrado.' using errcode = 'P0001'; end if;
  if p_perfil = auth.uid() then raise exception 'Você não pode alterar o próprio status.' using errcode = 'P0001'; end if;
  if not (is_admin() or (v.papel = 'usuario' and is_gestor(v.tribunal_id))) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update perfis set status = p_status where id = p_perfil;
end $$;

-- Vincular usuário a uma unidade
create or replace function atribuir_unidade(p_perfil uuid, p_unidade uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v perfis%rowtype;
begin
  select * into v from perfis where id = p_perfil;
  if not found then raise exception 'Cadastro não encontrado.' using errcode = 'P0001'; end if;
  if not (is_admin() or (v.papel = 'usuario' and is_gestor(v.tribunal_id))) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update perfis set unidade_id = p_unidade where id = p_perfil;
end $$;

-- Admin: alterar papel/tribunal de um perfil
create or replace function admin_definir_perfil(p_perfil uuid, p_papel papel_t, p_tribunal uuid, p_status status_usuario_t)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if p_perfil = auth.uid() and p_papel <> 'admin' then
    raise exception 'Você não pode remover o próprio acesso de administrador.' using errcode = 'P0001';
  end if;
  update perfis set papel = p_papel, tribunal_id = p_tribunal, status = p_status,
         unidade_id = case when p_papel = 'usuario' and tribunal_id = p_tribunal then unidade_id else null end
   where id = p_perfil;
end $$;

-- Verifica convite antes do cadastro (mensagem amigável)
create or replace function verificar_convite(p_email text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('papel', c.papel, 'tribunal', t.sigla, 'unidade', u.sigla)
  from convites c join tribunais t on t.id = c.tribunal_id left join unidades u on u.id = c.unidade_id
  where lower(c.email) = lower(trim(p_email)) and c.usado_em is null
  order by c.created_at desc limit 1
$$;

-- Admin: copiar estrutura de um certame para outro (atualização anual)
create or replace function copiar_certame(p_origem uuid, p_destino uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if exists (select 1 from criterios where certame_id = p_destino) then
    raise exception 'O certame de destino já possui critérios.' using errcode = 'P0001';
  end if;
  insert into eixos (certame_id, nome, descricao, ordem)
    select p_destino, nome, descricao, ordem from eixos where certame_id = p_origem
    on conflict do nothing;
  insert into selos (certame_id, nome, percentual_minimo, ordem)
    select p_destino, nome, percentual_minimo, ordem from selos where certame_id = p_origem
    on conflict do nothing;
  insert into subpremios (certame_id, nome, descricao, regras, url)
    select p_destino, nome, descricao, regras, url from subpremios where certame_id = p_origem
    on conflict do nothing;

  create temp table _map on commit drop as
    select k.id as old_id, gen_random_uuid() as new_id from criterios k where k.certame_id = p_origem;

  insert into criterios (id, certame_id, eixo_id, subpremio_id, codigo, titulo, descricao, regras,
                         temporalidade, unidade_medida, preenchimento, ordem, ativo)
    select m.new_id, p_destino, ed.id, sd.id, k.codigo, k.titulo, k.descricao, k.regras,
           k.temporalidade, k.unidade_medida, k.preenchimento, k.ordem, k.ativo
    from criterios k join _map m on m.old_id = k.id
    left join eixos eo on eo.id = k.eixo_id
    left join eixos ed on ed.certame_id = p_destino and ed.nome = eo.nome
    left join subpremios so on so.id = k.subpremio_id
    left join subpremios sd on sd.certame_id = p_destino and sd.nome = so.nome;
  get diagnostics n = row_count;

  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima)
    select m.new_id, cr.ramo, cr.pontuacao_maxima from criterio_ramos cr join _map m on m.old_id = cr.criterio_id;

  update subpremios sd set criterio_id = m.new_id
    from subpremios so join _map m on m.old_id = so.criterio_id
   where so.certame_id = p_origem and sd.certame_id = p_destino and sd.nome = so.nome;
  return n;
end $$;

-- Permissões de execução
revoke execute on function painel(uuid, uuid), definir_pagina_publica(uuid, boolean),
  aprovar_usuario(uuid, uuid), alterar_status_usuario(uuid, status_usuario_t),
  atribuir_unidade(uuid, uuid), admin_definir_perfil(uuid, papel_t, uuid, status_usuario_t),
  copiar_certame(uuid, uuid) from public, anon;
grant execute on function painel(uuid, uuid), definir_pagina_publica(uuid, boolean),
  aprovar_usuario(uuid, uuid), alterar_status_usuario(uuid, status_usuario_t),
  atribuir_unidade(uuid, uuid), admin_definir_perfil(uuid, papel_t, uuid, status_usuario_t),
  copiar_certame(uuid, uuid) to authenticated;
grant execute on function resultados_publicos(uuid), verificar_convite(text) to anon, authenticated;
