-- =====================================================================
-- 031 · Etapa "Depois" da análise de 12/2026 (docs/analise-melhorias-2026-12.md)
--
-- D3  Colunas derivadas que podiam divergir passam a ser mantidas pelo banco:
--     criterios.eixo_id = eixo do requisito; tribunais.porte = porte da edição mais recente (tribunal_portes);
--     perfis.email acompanha a troca de e-mail no Supabase Auth. unidades.responsavel/email_responsavel já eram mantidos (016).
-- D5  A medição mensal guarda o feedback inteiro (text, como a quinzenal): a cópia do período não corta mais em 200 caracteres.
-- D7  perfis.perfil_ativo passa a usar o tipo papel_t (como perfis.papel).
-- D8  Dados de negócio não somem em cascata: excluir critério, tribunal ou certame com acompanhamento, medição ou resultado
--     oficial é recusado (o caminho é inativar). Partes do próprio registro (stakeholders, cobertura, itens) seguem em cascata.
-- =====================================================================

-- ---------- D3 · Eixo do critério = eixo do requisito ----------
create or replace function criterios_eixo_do_requisito() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.requisito_id is not null then
    new.eixo_id := (select r.eixo_id from requisitos r where r.id = new.requisito_id);
  end if;
  return new;
end $$;
drop trigger if exists trg_criterios_eixo on criterios;
create trigger trg_criterios_eixo before insert or update of requisito_id, eixo_id on criterios
  for each row execute function criterios_eixo_do_requisito();

create or replace function requisitos_eixo_nos_criterios() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update criterios set eixo_id = new.eixo_id where requisito_id = new.id and eixo_id is distinct from new.eixo_id;
  return null;
end $$;
drop trigger if exists trg_requisitos_eixo on requisitos;
create trigger trg_requisitos_eixo after update of eixo_id on requisitos
  for each row execute function requisitos_eixo_nos_criterios();
comment on column criterios.eixo_id is 'Eixo do item: igual ao eixo do requisito (mantido pelo banco); próprio só em item sem requisito.';

-- ---------- D3 · Porte atual do tribunal = porte da edição mais recente ----------
create or replace function tribunal_portes_sincroniza() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t uuid := coalesce(new.tribunal_id, old.tribunal_id); v_p text;
begin
  select tp.porte into v_p from tribunal_portes tp join certames c on c.id = tp.certame_id
   where tp.tribunal_id = v_t order by c.ano desc limit 1;
  if v_p is not null then update tribunais set porte = v_p where id = v_t and porte is distinct from v_p; end if;
  return null;
end $$;
drop trigger if exists trg_tribunal_portes_sincroniza on tribunal_portes;
create trigger trg_tribunal_portes_sincroniza after insert or update or delete on tribunal_portes
  for each row execute function tribunal_portes_sincroniza();
comment on column tribunais.porte is 'Porte atual: o da edição mais recente em tribunal_portes (mantido pelo banco); para cada edição, use tribunal_portes.';

-- ---------- D3 · E-mail do perfil acompanha o Supabase Auth ----------
create or replace function handle_user_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update perfis set email = new.email where id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_email on auth.users;
create trigger on_auth_user_email after update of email on auth.users
  for each row execute function handle_user_email();
comment on column perfis.email is 'Cópia do e-mail do Supabase Auth (mantida pelo banco), para listas e permissões.';
comment on column unidades.responsavel is 'Responsável vigente: derivado de unidade_responsaveis (mantido pelo banco).';
comment on column unidades.email_responsavel is 'E-mail do responsável vigente: derivado de unidade_responsaveis (mantido pelo banco).';
comment on column selos.percentual_minimo is 'Limiar geral do selo, usado quando o ramo não tem faixa própria em selo_faixas.';

-- ---------- D5 · Feedback inteiro na medição mensal ----------
alter table medicoes alter column feedback type text;
create or replace function medicoes_quinzenais_para_mensal() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_comp date := date_trunc('month', new.data)::date; r medicoes_quinzenais;
begin
  if new.ciclo_id is null then return null; end if;
  select q.* into r from medicoes_quinzenais q
   where q.tribunal_id = new.tribunal_id and q.criterio_id = new.criterio_id
     and q.data >= v_comp and q.data < (v_comp + interval '1 month') and q.pontuacao is not null
   order by q.data desc limit 1;
  if r.id is null then return null; end if;
  insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final, feedback, origem, registrado_por,
                        valor_indicador, valor_esperado, ajuste_manual, justificativa_ajuste)
  values (r.tribunal_id, r.criterio_id, v_comp, r.pontuacao, r.expectativa_final, r.feedback, r.origem, r.registrado_por,
          r.valor_indicador, r.valor_esperado, r.ajuste_manual, r.justificativa_ajuste)
  on conflict (tribunal_id, criterio_id, competencia) do update
    set pontuacao = excluded.pontuacao, expectativa_final = excluded.expectativa_final, feedback = excluded.feedback,
        origem = excluded.origem, registrado_por = excluded.registrado_por,
        valor_indicador = excluded.valor_indicador, valor_esperado = excluded.valor_esperado,
        ajuste_manual = excluded.ajuste_manual, justificativa_ajuste = excluded.justificativa_ajuste;
  return null;
end $$;

-- ---------- D7 · perfil_ativo com o tipo papel_t ----------
do $$ begin
  if (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'perfis' and column_name = 'perfil_ativo') = 'text' then
    alter table perfis drop column if exists atuando_como_gestor;
    alter table perfis drop constraint if exists perfis_perfil_ativo_chk;
    alter table perfis alter column perfil_ativo drop default;
    alter table perfis alter column perfil_ativo type papel_t using perfil_ativo::papel_t;
    alter table perfis alter column perfil_ativo set default 'admin';
    alter table perfis add column atuando_como_gestor boolean generated always as (perfil_ativo = 'gestor') stored;
    -- o tipo já restringe os valores; ficam as regras de quem pode atuar como gestor ou usuário
    alter table perfis add constraint perfis_perfil_ativo_chk check (
      (perfil_ativo = 'admin' or (papel = 'admin' and tribunal_id is not null))
      and (perfil_ativo <> 'usuario' or unidade_id is not null));
  end if;
end $$;

create or replace function usar_perfil(p_perfil text) returns void
language plpgsql security definer set search_path = public as $$
declare v perfis%rowtype;
begin
  select * into v from perfis where id = auth.uid();
  if not found or v.papel <> 'admin' or v.status <> 'ativo' then
    raise exception 'Apenas administradores podem alternar o perfil.' using errcode = '42501';
  end if;
  if p_perfil is null or p_perfil not in ('admin', 'gestor', 'usuario') then
    raise exception 'Perfil inválido.' using errcode = 'P0001';
  end if;
  if p_perfil in ('gestor', 'usuario') and v.tribunal_id is null then
    raise exception 'Vincule seu usuário a um tribunal para atuar como gestor ou usuário.' using errcode = 'P0001';
  end if;
  if p_perfil = 'usuario' and v.unidade_id is null then
    raise exception 'Vincule seu usuário a uma unidade para ver o sistema como usuário dela.' using errcode = 'P0001';
  end if;
  update perfis set perfil_ativo = p_perfil::papel_t where id = auth.uid();
end $$;

-- ---------- D8 · Sem exclusão em cascata de dados de negócio ----------
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tabela, c.conname, pg_get_constraintdef(c.oid) as def
      from pg_constraint c
     where c.contype = 'f' and c.confdeltype = 'c'
       and (c.conrelid::regclass::text, c.confrelid::regclass::text) in (
         ('acompanhamentos', 'criterios'), ('acompanhamentos', 'tribunais'),
         ('medicoes', 'criterios'), ('medicoes', 'tribunais'),
         ('medicoes_quinzenais', 'criterios'), ('medicoes_quinzenais', 'tribunais'),
         ('resultados_oficiais', 'certames'), ('resultados_oficiais', 'tribunais'),
         ('resultados_oficiais_itens', 'criterios'), ('resultados_oficiais_cobertura', 'criterios'),
         ('selos_concedidos', 'tribunais'), ('ciclo_envios', 'tribunais'), ('ciclo_reaberturas', 'tribunais'))
  loop
    execute format('alter table %s drop constraint %I', r.tabela, r.conname);
    execute format('alter table %s add constraint %I %s', r.tabela, r.conname, replace(r.def, 'ON DELETE CASCADE', 'ON DELETE RESTRICT'));
  end loop;
end $$;

-- ---------- Permissões (funções de trigger não são chamáveis pelo app) ----------
revoke execute on function criterios_eixo_do_requisito(), requisitos_eixo_nos_criterios(), tribunal_portes_sincroniza(),
  handle_user_email(), medicoes_quinzenais_para_mensal() from public, anon, authenticated;
