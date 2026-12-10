-- =====================================================================
-- 030 · Próximo ciclo da análise de 12/2026 (docs/analise-melhorias-2026-12.md)
--
-- P1  RLS sem função por linha: as políticas comparam a coluna com um valor calculado uma vez por consulta
--     ((select ...)) ou com um conjunto (IN (select ...)), com o mesmo resultado das funções anteriores.
-- P3  Página pública: cálculo em conjunto (cada medição vale até a seguinte; agregação única) e cache de 10 minutos.
-- P7  RPCs transacionais para o admin: ramos do critério (mantém os parâmetros), indicador + faixas e certame ativo.
-- D1  Arrays sem FK viram tabelas associativas: acompanhamento_stakeholders e resultados_oficiais_cobertura.
-- D4  Unidade do mesmo tribunal por FK composta; responsáveis sem sobreposição por restrição de exclusão.
-- U4  salvar_acompanhamento: grava acompanhamento e stakeholders numa transação e recusa a gravação se outra pessoa
--     alterou o critério depois que a tela foi aberta (controle otimista por updated_at).
-- S9  Verificação em duas etapas (TOTP) exigível dos administradores (config_sistema.mfa_admin = 'obrigatorio').
-- S10 Trilha de auditoria (antes/depois) das alterações feitas pelo app; limpeza da fila de e-mails após 180 dias.
-- (P4 já está resolvido pela 028_medicao_por_tribunal: cada período pertence a um tribunal.)
-- =====================================================================

-- ---------- S9 · MFA dos administradores ----------
-- Com mfa_admin = 'obrigatorio', o admin só tem poderes de admin numa sessão com verificação em duas etapas (aal2).
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and status = 'ativo' and papel = 'admin' and perfil_ativo = 'admin')
     and (coalesce((select valor from config_sistema where chave = 'mfa_admin'), 'opcional') <> 'obrigatorio'
          or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
$$;

create or replace function mfa_admin_exigido() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select valor from config_sistema where chave = 'mfa_admin'), 'opcional') = 'obrigatorio'
$$;

-- Só quem está numa sessão aal2 liga a exigência (evita trancar o próprio acesso)
create or replace function definir_mfa_admin(p_obrigatorio boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if p_obrigatorio and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Ative a verificação em duas etapas em Meu perfil e entre com ela antes de exigi-la dos administradores.' using errcode = 'P0001';
  end if;
  insert into config_sistema (chave, valor) values ('mfa_admin', case when p_obrigatorio then 'obrigatorio' else 'opcional' end)
  on conflict (chave) do update set valor = excluded.valor;
end $$;

-- ---------- P1 · Funções de acesso calculadas uma vez por consulta ----------
-- Tribunal que o usuário vê inteiro: gestor, ou admin vinculado fora do modo "usuário" (= is_gestor)
create or replace function tribunal_gerido() returns uuid
language sql stable security definer set search_path = public as $$
  select tribunal_id from perfis where id = auth.uid() and status = 'ativo'
     and (papel = 'gestor' or (papel = 'admin' and perfil_ativo <> 'usuario'))
$$;
-- Unidade de quem atua como usuário de unidade (= minha_unidade do seu tribunal)
create or replace function unidade_atual() returns uuid
language sql stable security definer set search_path = public as $$
  select unidade_id from perfis where id = auth.uid() and status = 'ativo' and tribunal_id is not null
     and (papel = 'usuario' or (papel = 'admin' and perfil_ativo = 'usuario'))
$$;
-- Itens (tribunal, critério) em que a unidade do usuário é a responsável (= is_responsavel)
create or replace function itens_da_minha_unidade() returns table (tribunal_id uuid, criterio_id uuid)
language sql stable security definer set search_path = public as $$
  select a.tribunal_id, a.criterio_id from acompanhamentos a
    join perfis p on p.id = auth.uid() and p.status = 'ativo' and (p.papel = 'usuario' or (p.papel = 'admin' and p.perfil_ativo = 'usuario'))
   where a.tribunal_id = p.tribunal_id and a.unidade_criterio_id = p.unidade_id
$$;

-- ---------- D4 · Unidade do mesmo tribunal (FK composta) ----------
alter table unidades drop constraint if exists unidades_id_tribunal_key;
alter table unidades add constraint unidades_id_tribunal_key unique (id, tribunal_id);

alter table acompanhamentos drop constraint if exists acompanhamentos_unidade_criterio_id_fkey;
alter table acompanhamentos drop constraint if exists acompanhamentos_unidade_criterio_fk;
alter table acompanhamentos add constraint acompanhamentos_unidade_criterio_fk
  foreign key (unidade_criterio_id, tribunal_id) references unidades (id, tribunal_id) on delete set null (unidade_criterio_id);
alter table acompanhamentos drop constraint if exists acompanhamentos_unidade_informacao_id_fkey;
alter table acompanhamentos drop constraint if exists acompanhamentos_unidade_informacao_fk;
alter table acompanhamentos add constraint acompanhamentos_unidade_informacao_fk
  foreign key (unidade_informacao_id, tribunal_id) references unidades (id, tribunal_id) on delete set null (unidade_informacao_id);

alter table perfis drop constraint if exists perfis_unidade_id_fkey;
alter table perfis drop constraint if exists perfis_unidade_fk;
alter table perfis add constraint perfis_unidade_fk
  foreign key (unidade_id, tribunal_id) references unidades (id, tribunal_id) on delete set null (unidade_id);

alter table convites drop constraint if exists convites_unidade_id_fkey;
alter table convites drop constraint if exists convites_unidade_fk;
alter table convites add constraint convites_unidade_fk
  foreign key (unidade_id, tribunal_id) references unidades (id, tribunal_id) on delete cascade;

alter table ciclo_envios drop constraint if exists ciclo_envios_unidade_id_fkey;
alter table ciclo_envios drop constraint if exists ciclo_envios_unidade_fk;
alter table ciclo_envios add constraint ciclo_envios_unidade_fk
  foreign key (unidade_id, tribunal_id) references unidades (id, tribunal_id) on delete cascade;
alter table ciclo_reaberturas drop constraint if exists ciclo_reaberturas_unidade_id_fkey;
alter table ciclo_reaberturas drop constraint if exists ciclo_reaberturas_unidade_fk;
alter table ciclo_reaberturas add constraint ciclo_reaberturas_unidade_fk
  foreign key (unidade_id, tribunal_id) references unidades (id, tribunal_id) on delete cascade;

-- Responsáveis da unidade sem períodos sobrepostos (o trigger continua dando a mensagem amigável)
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
alter table unidade_responsaveis drop constraint if exists unidade_responsaveis_sem_sobreposicao;
alter table unidade_responsaveis add constraint unidade_responsaveis_sem_sobreposicao
  exclude using gist (unidade_id with =, daterange(coalesce(inicio, '-infinity'::date), coalesce(fim, 'infinity'::date), '[]') with &&);

-- ---------- D1 · Stakeholders do acompanhamento ----------
create table if not exists acompanhamento_stakeholders (
  tribunal_id  uuid not null,
  criterio_id  uuid not null,
  unidade_id   uuid not null,
  primary key (tribunal_id, criterio_id, unidade_id),
  foreign key (tribunal_id, criterio_id) references acompanhamentos (tribunal_id, criterio_id) on delete cascade,
  foreign key (unidade_id, tribunal_id) references unidades (id, tribunal_id) on delete cascade
);
create index if not exists acompanhamento_stakeholders_unidade_idx on acompanhamento_stakeholders (unidade_id);

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'acompanhamentos' and column_name = 'stakeholders') then
    insert into acompanhamento_stakeholders (tribunal_id, criterio_id, unidade_id)
    select distinct a.tribunal_id, a.criterio_id, s
      from acompanhamentos a cross join unnest(a.stakeholders) s
      join unidades u on u.id = s and u.tribunal_id = a.tribunal_id
    on conflict do nothing;
  end if;
end $$;
drop trigger if exists trg_acomp_stakeholders on acompanhamentos;
drop trigger if exists trg_unidades_remove_stakeholder on unidades;
drop function if exists acompanhamentos_stakeholders();
drop function if exists unidades_remove_stakeholder();
alter table acompanhamentos drop column if exists stakeholders;

-- Critério validado: a unidade não altera os stakeholders (como o restante do acompanhamento)
create or replace function acompanhamento_stakeholders_bloqueio() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_t uuid := coalesce(new.tribunal_id, old.tribunal_id); v_c uuid := coalesce(new.criterio_id, old.criterio_id); v_em timestamptz;
begin
  if auth.uid() is null or ve_tribunal(v_t) then return coalesce(new, old); end if;
  select validado_em into v_em from acompanhamentos where tribunal_id = v_t and criterio_id = v_c;
  if v_em is not null then
    raise exception 'Critério validado pelo gestor do Prêmio em %: alterações bloqueadas.', to_char(v_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_acomp_stakeholders_bloqueio on acompanhamento_stakeholders;
create trigger trg_acomp_stakeholders_bloqueio before insert or update or delete on acompanhamento_stakeholders
  for each row execute function acompanhamento_stakeholders_bloqueio();

alter table acompanhamento_stakeholders enable row level security;
drop policy if exists acomp_stk_leitura on acompanhamento_stakeholders;
create policy acomp_stk_leitura on acompanhamento_stakeholders for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i));
drop policy if exists acomp_stk_escrita on acompanhamento_stakeholders;
create policy acomp_stk_escrita on acompanhamento_stakeholders for all to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i))
  with check ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i));
revoke all on acompanhamento_stakeholders from anon;
grant select, insert, delete on acompanhamento_stakeholders to authenticated;

-- ---------- D1 · Itens cobertos por cada linha do resultado oficial ----------
create table if not exists resultados_oficiais_cobertura (
  resultado_id uuid not null references resultados_oficiais (id) on delete cascade,
  criterio_id  uuid not null references criterios (id) on delete cascade,
  primary key (resultado_id, criterio_id)
);
create index if not exists resultados_oficiais_cobertura_crit_idx on resultados_oficiais_cobertura (criterio_id);

-- linhas do resultado oficial / itens desdobrados que a unidade do usuário pode ver (definer: evita recursão de RLS)
create or replace function resultados_da_minha_unidade() returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct c.resultado_id from resultados_oficiais_cobertura c
    join resultados_oficiais r on r.id = c.resultado_id
    join itens_da_minha_unidade() i on i.tribunal_id = r.tribunal_id and i.criterio_id = c.criterio_id
$$;
create or replace function itens_oficiais_da_minha_unidade() returns table (resultado_id uuid, criterio_id uuid)
language sql stable security definer set search_path = public as $$
  select o.resultado_id, o.criterio_id from resultados_oficiais_itens o
    join resultados_oficiais r on r.id = o.resultado_id
    join itens_da_minha_unidade() i on i.tribunal_id = r.tribunal_id and i.criterio_id = o.criterio_id
$$;

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'resultados_oficiais' and column_name = 'criterios') then
    insert into resultados_oficiais_cobertura (resultado_id, criterio_id)
    select distinct o.id, c from resultados_oficiais o cross join unnest(o.criterios) c
      join criterios k on k.id = c
    on conflict do nothing;
  end if;
end $$;

alter table resultados_oficiais_cobertura enable row level security;
drop policy if exists ro_cob_leitura on resultados_oficiais_cobertura;
create policy ro_cob_leitura on resultados_oficiais_cobertura for select to authenticated
  using ((select is_admin())
         or resultado_id in (select r.id from resultados_oficiais r where r.tribunal_id = (select tribunal_gerido()))
         or resultado_id in (select resultados_da_minha_unidade()));
drop policy if exists ro_cob_admin on resultados_oficiais_cobertura;
create policy ro_cob_admin on resultados_oficiais_cobertura for all to authenticated
  using ((select is_admin())) with check ((select is_admin()));
revoke all on resultados_oficiais_cobertura from anon;
grant select, insert, update, delete on resultados_oficiais_cobertura to authenticated;

-- ---------- P1 · Políticas reescritas (mesmo resultado, sem função por linha) ----------
do $$
declare t text;
begin
  foreach t in array array['ramos','tribunais','certames','selos','eixos','subpremios','criterios','criterio_ramos','requisitos',
                           'criterio_tribunais','selo_faixas','criterio_indicadores','criterio_faixas','tribunal_portes','selos_lista_cnj',
                           'resultados_oficiais','resultados_oficiais_itens','selos_concedidos'] loop
    execute format('drop policy if exists %1$s_admin on %1$s', t);
    execute format('create policy %1$s_admin on %1$s for all to authenticated using ((select is_admin())) with check ((select is_admin()))', t);
  end loop;
end $$;

drop policy if exists unidades_leitura on unidades;
create policy unidades_leitura on unidades for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (id = (select unidade_atual()) and tribunal_id = (select meu_tribunal())));
drop policy if exists unidades_escrita on unidades;
create policy unidades_escrita on unidades for all to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido()))
  with check ((select is_admin()) or tribunal_id = (select tribunal_gerido()));

drop policy if exists perfis_leitura on perfis;
create policy perfis_leitura on perfis for select to authenticated
  using (id = (select auth.uid()) or (select is_admin()) or tribunal_id = (select tribunal_gerido()));
drop policy if exists perfis_proprio on perfis;
create policy perfis_proprio on perfis for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists convites_rw on convites;
create policy convites_rw on convites for all to authenticated
  using ((select is_admin()) or (papel = 'usuario' and tribunal_id = (select tribunal_gerido())))
  with check ((select is_admin()) or (papel = 'usuario' and tribunal_id = (select tribunal_gerido())));

-- acompanhamentos, medições mensais e quinzenais: pode_editar = admin, gestor do tribunal ou unidade responsável
drop policy if exists acomp_leitura on acompanhamentos;
create policy acomp_leitura on acompanhamentos for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i));
drop policy if exists acomp_insert on acompanhamentos;
create policy acomp_insert on acompanhamentos for insert to authenticated
  with check ((select is_admin()) or tribunal_id = (select tribunal_gerido()));
drop policy if exists acomp_update on acompanhamentos;
create policy acomp_update on acompanhamentos for update to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i))
  with check ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i));
drop policy if exists acomp_delete on acompanhamentos;
create policy acomp_delete on acompanhamentos for delete to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido()));

do $$
declare t text; p text;
begin
  foreach t in array array['medicoes', 'medicoes_quinzenais'] loop
    p := case t when 'medicoes' then 'med' else 'medq' end;
    execute format('drop policy if exists %1$s_leitura on %2$s', p, t);
    execute format('create policy %1$s_leitura on %2$s for select to authenticated using ((select is_admin()) or tribunal_id = (select tribunal_gerido()) '
                   'or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i))', p, t);
    execute format('drop policy if exists %1$s_insert on %2$s', p, t);
    execute format('create policy %1$s_insert on %2$s for insert to authenticated with check ((select is_admin()) or tribunal_id = (select tribunal_gerido()) '
                   'or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i))', p, t);
    execute format('drop policy if exists %1$s_update on %2$s', p, t);
    execute format('create policy %1$s_update on %2$s for update to authenticated using ((select is_admin()) or tribunal_id = (select tribunal_gerido()) '
                   'or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i)) '
                   'with check ((select is_admin()) or tribunal_id = (select tribunal_gerido()) '
                   'or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i))', p, t);
    execute format('drop policy if exists %1$s_delete on %2$s', p, t);
    execute format('create policy %1$s_delete on %2$s for delete to authenticated using ((select is_admin()) or tribunal_id = (select tribunal_gerido()))', p, t);
  end loop;
end $$;

drop policy if exists resultados_oficiais_leitura on resultados_oficiais;
create policy resultados_oficiais_leitura on resultados_oficiais for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido()) or id in (select resultados_da_minha_unidade()));
drop policy if exists resultados_oficiais_itens_leitura on resultados_oficiais_itens;
create policy resultados_oficiais_itens_leitura on resultados_oficiais_itens for select to authenticated
  using ((select is_admin())
         or resultado_id in (select r.id from resultados_oficiais r where r.tribunal_id = (select tribunal_gerido()))
         or (resultado_id, criterio_id) in (select x.resultado_id, x.criterio_id from itens_oficiais_da_minha_unidade() x));

drop policy if exists unidade_resp_leitura on unidade_responsaveis;
create policy unidade_resp_leitura on unidade_responsaveis for select to authenticated
  using ((select is_admin()) or unidade_id in (select u.id from unidades u where u.tribunal_id = (select tribunal_gerido()))
         or unidade_id = (select unidade_atual()));
drop policy if exists unidade_resp_escrita on unidade_responsaveis;
create policy unidade_resp_escrita on unidade_responsaveis for all to authenticated
  using ((select is_admin()) or unidade_id in (select u.id from unidades u where u.tribunal_id = (select tribunal_gerido())))
  with check ((select is_admin()) or unidade_id in (select u.id from unidades u where u.tribunal_id = (select tribunal_gerido())));

drop policy if exists selos_concedidos_leitura on selos_concedidos;
create policy selos_concedidos_leitura on selos_concedidos for select to authenticated
  using ((select is_admin()) or tribunal_id = (select meu_tribunal()));

drop policy if exists envios_leitura on ciclo_envios;
create policy envios_leitura on ciclo_envios for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (unidade_id = (select unidade_atual()) and tribunal_id = (select meu_tribunal())));
drop policy if exists reab_leitura on ciclo_reaberturas;
create policy reab_leitura on ciclo_reaberturas for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido())
         or (unidade_id = (select unidade_atual()) and tribunal_id = (select meu_tribunal())));

drop policy if exists ciclos_leitura on ciclos_medicao;
create policy ciclos_leitura on ciclos_medicao for select to authenticated
  using ((select is_admin()) or tribunal_id = (select meu_tribunal()));
drop policy if exists ciclos_gestor on ciclos_medicao;
create policy ciclos_gestor on ciclos_medicao for all to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido()))
  with check ((select is_admin()) or tribunal_id = (select tribunal_gerido()));
drop policy if exists medcfg_leitura on medicao_config;
create policy medcfg_leitura on medicao_config for select to authenticated
  using ((select is_admin()) or tribunal_id = (select meu_tribunal()));
drop policy if exists emails_admin on emails_fila;
create policy emails_admin on emails_fila for select to authenticated using ((select is_admin()));

-- ---------- D1 · Funções que usavam os arrays ----------
create or replace function pendencias_validacao(p_tribunal uuid, p_criterio uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when coalesce(trim(a.diagnostico), '') = '' then 'Diagnóstico' end,
    case when coalesce(trim(a.plano_acao), '') = '' then 'Plano de Ação' end,
    case when not exists (select 1 from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = p_criterio)
          and not exists (select 1 from resultados_oficiais o join resultados_oficiais_cobertura c on c.resultado_id = o.id
                           where o.tribunal_id = p_tribunal and c.criterio_id = p_criterio)
         then 'Pontuação Atual' end,
    case when not exists (select 1 from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = p_criterio
                           and m.expectativa_final is not null)
         then 'Expectativa Final' end
  ], null)
  from (select 1) x left join acompanhamentos a on a.tribunal_id = p_tribunal and a.criterio_id = p_criterio
$$;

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
        'id', o.id, 'tipo', o.tipo, 'requisito_id', o.requisito_id, 'inciso', o.inciso, 'alinea', o.alinea, 'descricao', o.descricao,
        'maximo', o.pontuacao_maxima, 'pontuacao', o.pontuacao, 'comentario', o.comentario,
        'criterios', coalesce((select jsonb_agg(c.criterio_id order by c.criterio_id) from resultados_oficiais_cobertura c
                               where c.resultado_id = o.id), '[]'::jsonb),
        'itens', coalesce((select jsonb_agg(jsonb_build_object('criterio_id', i.criterio_id, 'pontuacao', i.pontuacao,
                                                                'maximo', i.pontuacao_maxima, 'origem', i.origem))
                           from resultados_oficiais_itens i where i.resultado_id = o.id
                            and (v_todos or exists (select 1 from acompanhamentos a where a.tribunal_id = p_tribunal
                                                     and a.criterio_id = i.criterio_id and a.unidade_criterio_id = v_uni))), '[]'::jsonb)
      ) order by o.ordem, o.inciso, o.alinea)
      from resultados_oficiais o where o.tribunal_id = p_tribunal and o.certame_id = p_certame
        and (v_todos or exists (select 1 from resultados_oficiais_cobertura c join acompanhamentos a
                                  on a.criterio_id = c.criterio_id and a.tribunal_id = p_tribunal
                                 where c.resultado_id = o.id and a.unidade_criterio_id = v_uni))), '[]'::jsonb)
  );
end $$;

alter table resultados_oficiais drop column if exists criterios;

-- ---------- U4 + D1 · Gravação do acompanhamento numa transação, com controle de versão ----------
-- p_dados: meta_pontuacao, situacao, diagnostico, plano_acao, pontuacao_ano_anterior e, para o gestor, unidade_criterio_id e
-- unidade_informacao_id (chave ausente = mantém). p_stakeholders null = mantém. p_versao = updated_at lido pela tela.
create or replace function salvar_acompanhamento(p_tribunal uuid, p_criterio uuid, p_dados jsonb, p_stakeholders uuid[], p_versao timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a acompanhamentos; v_ve boolean := ve_tribunal(p_tribunal); v_quem text;
begin
  if not (v_ve or is_responsavel(p_tribunal, p_criterio)) then
    raise exception 'Sem permissão para editar este critério.' using errcode = '42501';
  end if;
  select * into a from acompanhamentos where tribunal_id = p_tribunal and criterio_id = p_criterio for update;
  if a.id is null then
    if not v_ve then raise exception 'Somente o gestor do Prêmio inicia o acompanhamento do critério.' using errcode = '42501'; end if;
    insert into acompanhamentos (tribunal_id, criterio_id) values (p_tribunal, p_criterio) returning * into a;
  elsif p_versao is not null and date_trunc('milliseconds', a.updated_at) <> date_trunc('milliseconds', p_versao) then
    select nome into v_quem from perfis where id = a.updated_by;
    raise exception 'Este critério foi alterado por % em %. Recarregue a página para ver a versão atual antes de salvar.',
      coalesce(v_quem, 'outra pessoa'), to_char(a.updated_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI')
      using errcode = 'P0001', hint = 'conflito_versao';
  end if;
  update acompanhamentos set
    meta_pontuacao = case when p_dados ? 'meta_pontuacao' then nullif(p_dados->>'meta_pontuacao', '')::numeric else meta_pontuacao end,
    situacao = case when p_dados ? 'situacao' then (p_dados->>'situacao')::situacao_t else situacao end,
    diagnostico = case when p_dados ? 'diagnostico' then nullif(p_dados->>'diagnostico', '') else diagnostico end,
    plano_acao = case when p_dados ? 'plano_acao' then nullif(p_dados->>'plano_acao', '') else plano_acao end,
    pontuacao_ano_anterior = case when p_dados ? 'pontuacao_ano_anterior' then nullif(p_dados->>'pontuacao_ano_anterior', '')::numeric else pontuacao_ano_anterior end,
    unidade_criterio_id = case when p_dados ? 'unidade_criterio_id' then nullif(p_dados->>'unidade_criterio_id', '')::uuid else unidade_criterio_id end,
    unidade_informacao_id = case when p_dados ? 'unidade_informacao_id' then nullif(p_dados->>'unidade_informacao_id', '')::uuid else unidade_informacao_id end
  where id = a.id returning * into a;
  if p_stakeholders is not null then
    delete from acompanhamento_stakeholders s where s.tribunal_id = p_tribunal and s.criterio_id = p_criterio
       and not (s.unidade_id = any(p_stakeholders));
    insert into acompanhamento_stakeholders (tribunal_id, criterio_id, unidade_id)
    select p_tribunal, p_criterio, x from (select distinct unnest(p_stakeholders) as x) d
     where x is not null and x is distinct from a.unidade_criterio_id
    on conflict do nothing;
  end if;
  return to_jsonb(a) || jsonb_build_object('stakeholders',
    coalesce((select jsonb_agg(s.unidade_id) from acompanhamento_stakeholders s where s.tribunal_id = p_tribunal and s.criterio_id = p_criterio), '[]'::jsonb));
end $$;

-- ---------- P7 · Operações do admin numa transação ----------
-- Pontuação máxima por ramo: grava os ramos informados (mantém os parâmetros de cada ramo) e remove os ausentes
create or replace function salvar_ramos_criterio(p_criterio uuid, p_ramos jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  delete from criterio_ramos cr where cr.criterio_id = p_criterio
     and cr.ramo not in (select x->>'ramo' from jsonb_array_elements(coalesce(p_ramos, '[]'::jsonb)) x);
  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros)
  select p_criterio, x->>'ramo', (x->>'pontuacao_maxima')::numeric, x->>'parametros'
    from jsonb_array_elements(coalesce(p_ramos, '[]'::jsonb)) x
  on conflict (criterio_id, ramo) do update set pontuacao_maxima = excluded.pontuacao_maxima,
    parametros = coalesce(excluded.parametros, criterio_ramos.parametros);
  get diagnostics n = row_count;
  return n;
end $$;

-- Indicador do item e faixas: p_indicador null remove os dois
create or replace function salvar_indicador(p_criterio uuid, p_indicador jsonb, p_faixas jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  delete from criterio_faixas where criterio_id = p_criterio;
  if p_indicador is null then
    delete from criterio_indicadores where criterio_id = p_criterio;
    return;
  end if;
  insert into criterio_indicadores (criterio_id, nome, unidade, tipo, sentido, casas_decimais, formula, fonte, observacao, revisado_em, revisado_por)
  values (p_criterio, p_indicador->>'nome', coalesce(p_indicador->>'unidade', '%'), coalesce(p_indicador->>'tipo', 'faixas'),
          nullif(p_indicador->>'sentido', ''), coalesce((p_indicador->>'casas_decimais')::smallint, 2), nullif(p_indicador->>'formula', ''),
          nullif(p_indicador->>'fonte', ''), nullif(p_indicador->>'observacao', ''),
          case when (p_indicador->>'revisado')::boolean then coalesce((p_indicador->>'revisado_em')::timestamptz, now()) end,
          case when (p_indicador->>'revisado')::boolean then coalesce((p_indicador->>'revisado_por')::uuid, auth.uid()) end)
  on conflict (criterio_id) do update set nome = excluded.nome, unidade = excluded.unidade, tipo = excluded.tipo, sentido = excluded.sentido,
    casas_decimais = excluded.casas_decimais, formula = excluded.formula, fonte = excluded.fonte, observacao = excluded.observacao,
    revisado_em = excluded.revisado_em, revisado_por = excluded.revisado_por;
  insert into criterio_faixas (criterio_id, ramo, minimo, minimo_incluso, maximo, maximo_incluso, pontos, ordem)
  select p_criterio, nullif(f->>'ramo', ''), (f->>'minimo')::numeric, coalesce((f->>'minimo_incluso')::boolean, true),
         (f->>'maximo')::numeric, coalesce((f->>'maximo_incluso')::boolean, true), (f->>'pontos')::numeric, coalesce((f->>'ordem')::int, n::int)
    from jsonb_array_elements(coalesce(p_faixas, '[]'::jsonb)) with ordinality as e(f, n);
end $$;

-- Certame ativo: um só, trocado numa única operação
create or replace function ativar_certame(p_certame uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if not exists (select 1 from certames where id = p_certame) then raise exception 'Certame não encontrado.' using errcode = 'P0001'; end if;
  update certames set ativo = false where ativo and id <> p_certame;
  update certames set ativo = true where id = p_certame and not ativo;
end $$;

-- ---------- P3 · Página pública: cálculo em uma passada e cache de 10 minutos ----------
create table if not exists resultados_publicos_cache (
  certame_id uuid primary key references certames (id) on delete cascade,
  dados      jsonb not null,
  gerado_em  timestamptz not null default now()
);
alter table resultados_publicos_cache enable row level security;
revoke all on resultados_publicos_cache from anon, authenticated;

create or replace function calcular_resultados_publicos(p_certame uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with cert as (select * from certames where id = p_certame),
  trib as (select * from tribunais where pagina_publica and ativo),
  ofic as (
    select o.tribunal_id, r.eixo_id, sum(o.pontuacao_maxima) as maximo, sum(o.pontuacao) as atual
    from resultados_oficiais o join trib t on t.id = o.tribunal_id
    left join requisitos r on r.id = o.requisito_id
    where o.certame_id = p_certame group by o.tribunal_id, r.eixo_id),
  com_ofic as (select distinct tribunal_id from ofic),
  -- máximo do item no tribunal: exceção por tribunal prevalece sobre o ramo (= max_criterio_tribunal, em junção)
  crit as (
    select t.id as tribunal_id, k.id, k.eixo_id, coalesce(k.requisito_id, k.id) as grupo, r.teto,
           case when ct.criterio_id is not null then ct.pontuacao_maxima else cr.pontuacao_maxima end as maximo
    from trib t cross join criterios k
    left join requisitos r on r.id = k.requisito_id
    left join criterio_tribunais ct on ct.criterio_id = k.id and ct.tribunal_sigla = t.sigla
    left join criterio_ramos cr on cr.criterio_id = k.id and cr.ramo = t.ramo
    where k.certame_id = p_certame and k.subpremio_id is null and k.ativo
      and t.id not in (select tribunal_id from com_ofic)),
  aplic as materialized (
    select c.* from crit c
    where c.maximo is not null
      and not exists (select 1 from acompanhamentos a where a.tribunal_id = c.tribunal_id
                      and a.criterio_id = c.id and a.situacao = 'nao_se_aplica')),
  ult as (
    select distinct on (m.tribunal_id, m.criterio_id) m.tribunal_id, m.criterio_id, m.pontuacao, m.expectativa_final
    from medicoes m join aplic c on c.id = m.criterio_id and c.tribunal_id = m.tribunal_id
    order by m.tribunal_id, m.criterio_id, m.competencia desc),
  grupos_med as (
    select c.tribunal_id, c.eixo_id, c.grupo,
           least(sum(c.maximo), coalesce(max(c.teto), sum(c.maximo))) as maximo,
           least(sum(coalesce(u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as atual,
           least(sum(coalesce(u.expectativa_final, u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as expectativa
    from aplic c left join ult u on u.tribunal_id = c.tribunal_id and u.criterio_id = c.id
    group by c.tribunal_id, c.eixo_id, c.grupo),
  grupos as materialized (
    select tribunal_id, eixo_id, maximo, atual, expectativa from grupos_med
    union all
    select tribunal_id, eixo_id, maximo, atual, atual from ofic),
  meses as (
    select generate_series(date_trunc('month', c.data_inicio), date_trunc('month', least(c.data_fim, current_date)), interval '1 month')::date as mes
    from cert c),
  -- série mensal: cada medição vale do seu mês até a medição seguinte (= a última medição até o mês)
  teto_grupo as (select tribunal_id, grupo, coalesce(max(teto), sum(maximo)) as teto from aplic group by tribunal_id, grupo),
  vigencia as (
    select m.tribunal_id, c.grupo, m.competencia, m.pontuacao,
           lead(m.competencia) over (partition by m.tribunal_id, m.criterio_id order by m.competencia) as proxima
    from medicoes m join aplic c on c.tribunal_id = m.tribunal_id and c.id = m.criterio_id),
  soma_grupo as (
    select v.tribunal_id, ms.mes, v.grupo, sum(v.pontuacao) as soma
    from vigencia v join meses ms on ms.mes >= v.competencia and (v.proxima is null or ms.mes < v.proxima)
    group by v.tribunal_id, ms.mes, v.grupo),
  serie as (
    select tm.tribunal_id, tm.mes, coalesce(sum(least(s.soma, tg.teto)), 0) as atual
    from (select distinct a.tribunal_id, ms.mes from aplic a cross join meses ms) tm
    left join soma_grupo s on s.tribunal_id = tm.tribunal_id and s.mes = tm.mes
    left join teto_grupo tg on tg.tribunal_id = s.tribunal_id and tg.grupo = s.grupo
    group by tm.tribunal_id, tm.mes
    union all
    select o.tribunal_id, date_trunc('month', c.data_fim)::date, sum(o.atual)
    from ofic o cross join cert c group by o.tribunal_id, c.data_fim),
  tot as (select tribunal_id, sum(maximo) as maximo, sum(atual) as atual, sum(expectativa) as expectativa from grupos group by tribunal_id),
  eix as (
    select tribunal_id, jsonb_agg(jsonb_build_object('eixo_id', eixo_id, 'maximo', maximo, 'atual', atual, 'expectativa', expectativa) order by eixo_id) as eixos
    from (select tribunal_id, eixo_id, sum(maximo) maximo, sum(atual) atual, sum(expectativa) expectativa from grupos group by tribunal_id, eixo_id) e
    group by tribunal_id),
  ser as (select tribunal_id, jsonb_agg(jsonb_build_object('mes', mes, 'atual', atual) order by mes) as serie from serie group by tribunal_id)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'sigla', t.sigla, 'nome', t.nome, 'ramo', t.ramo, 'uf', t.uf,
      'porte', coalesce(tp.porte, t.porte),
      'final', t.id in (select tribunal_id from com_ofic),
      'selo_id', sc.selo_id,
      'maximo', coalesce(tot.maximo, 0), 'atual', coalesce(tot.atual, 0), 'expectativa', coalesce(tot.expectativa, 0),
      'eixos', coalesce(eix.eixos, '[]'::jsonb),
      'serie', coalesce(ser.serie, '[]'::jsonb)
    ) order by t.sigla), '[]'::jsonb)
  from trib t
  left join tribunal_portes tp on tp.certame_id = p_certame and tp.tribunal_id = t.id
  left join selos_concedidos sc on sc.certame_id = p_certame and sc.tribunal_id = t.id
  left join tot on tot.tribunal_id = t.id
  left join eix on eix.tribunal_id = t.id
  left join ser on ser.tribunal_id = t.id
$$;

create or replace function resultados_publicos(p_certame uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v jsonb;
begin
  select dados into v from resultados_publicos_cache where certame_id = p_certame and gerado_em > now() - interval '10 minutes';
  if found then return v; end if;
  v := calcular_resultados_publicos(p_certame);
  begin
    insert into resultados_publicos_cache (certame_id, dados, gerado_em)
    select p_certame, v, now() where exists (select 1 from certames where id = p_certame)
    on conflict (certame_id) do update set dados = excluded.dados, gerado_em = excluded.gerado_em;
  exception when read_only_sql_transaction then null;   -- chamada em transação só de leitura: devolve sem guardar
  end;
  return v;
end $$;

-- página liberada/ocultada, tribunal inativado ou renomeado: o cache cai na hora
create or replace function resultados_publicos_invalidar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from resultados_publicos_cache;
  return null;
end $$;
drop trigger if exists trg_tribunais_cache_publico on tribunais;
create trigger trg_tribunais_cache_publico after update of pagina_publica, ativo, sigla, nome, porte on tribunais
  for each statement execute function resultados_publicos_invalidar();

-- ---------- S10 · Auditoria das alterações feitas pelo app ----------
create table if not exists auditoria (
  id           bigint generated always as identity primary key,
  em           timestamptz not null default now(),
  usuario_id   uuid,
  tabela       text not null,
  operacao     text not null check (operacao in ('INSERT', 'UPDATE', 'DELETE')),
  registro     text,
  tribunal_id  uuid,
  criterio_id  uuid,
  antes        jsonb,
  depois       jsonb
);
create index if not exists auditoria_tribunal_idx on auditoria (tribunal_id, em desc);
create index if not exists auditoria_criterio_idx on auditoria (tribunal_id, criterio_id, em desc);
create index if not exists auditoria_tabela_idx on auditoria (tabela, registro);

-- Grava antes/depois (no UPDATE, só os campos alterados). Só ações de usuários do app (auth.uid()); cargas por SQL ficam de fora.
create or replace function auditar() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; k text; ignorar constant text[] := array['updated_at', 'created_at', 'updated_by'];
begin
  if auth.uid() is null then return null; end if;
  o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k = any(ignorar) or (o -> k) is not distinct from (n -> k) then
        o := o - k; n := n - k;
      end if;
    end loop;
    if n = '{}'::jsonb then return null; end if;
  end if;
  insert into auditoria (usuario_id, tabela, operacao, registro, tribunal_id, criterio_id, antes, depois)
  values (auth.uid(), tg_table_name, tg_op,
          coalesce(to_jsonb(coalesce(new, old)) ->> 'id', concat_ws(':', to_jsonb(coalesce(new, old)) ->> 'tribunal_id',
                   to_jsonb(coalesce(new, old)) ->> 'criterio_id', to_jsonb(coalesce(new, old)) ->> 'unidade_id')),
          coalesce((to_jsonb(coalesce(new, old)) ->> 'tribunal_id')::uuid,
                   case when tg_table_name = 'unidade_responsaveis'
                        then (select u.tribunal_id from unidades u where u.id = (to_jsonb(coalesce(new, old)) ->> 'unidade_id')::uuid) end),
          case when tg_table_name in ('acompanhamentos', 'medicoes', 'medicoes_quinzenais', 'acompanhamento_stakeholders')
               then (to_jsonb(coalesce(new, old)) ->> 'criterio_id')::uuid end,
          o, n);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['acompanhamentos', 'acompanhamento_stakeholders', 'medicoes', 'medicoes_quinzenais', 'perfis', 'convites',
                           'unidades', 'unidade_responsaveis', 'ciclo_reaberturas', 'medicao_config', 'certames', 'criterios',
                           'criterio_ramos', 'criterio_indicadores', 'criterio_faixas', 'tribunais'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists trg_auditoria on %I', t);
      execute format('create trigger trg_auditoria after insert or update or delete on %I for each row execute function auditar()', t);
    end if;
  end loop;
end $$;

alter table auditoria enable row level security;
drop policy if exists auditoria_leitura on auditoria;
create policy auditoria_leitura on auditoria for select to authenticated
  using ((select is_admin()) or tribunal_id = (select tribunal_gerido()));
revoke all on auditoria from anon, authenticated;
grant select on auditoria to authenticated;

-- Histórico de alterações de um critério no tribunal (gestor e admin), com o nome de quem alterou
create or replace function historico_alteracoes(p_tribunal uuid, p_criterio uuid, p_limite int default 100)
returns table (em timestamptz, quem text, tabela text, operacao text, antes jsonb, depois jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio vê o histórico de alterações.' using errcode = '42501'; end if;
  return query
    select a.em, coalesce(p.nome, 'sistema'), a.tabela, a.operacao, a.antes, a.depois
      from auditoria a left join perfis p on p.id = a.usuario_id
     where a.tribunal_id = p_tribunal and a.criterio_id = p_criterio
     order by a.em desc limit least(greatest(coalesce(p_limite, 100), 1), 500);
end $$;

-- Fila de e-mails: enviados ou abandonados há mais de 180 dias são apagados (LGPD: só o necessário)
create or replace function limpar_emails_antigos() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from emails_fila where criado_em < now() - interval '180 days' and (enviado_em is not null or tentativas >= 5);
  get diagnostics n = row_count;
  return n;
end $$;
do $$ begin
  perform cron.schedule('limpar-emails', '20 4 * * *', 'select public.limpar_emails_antigos()');
exception when others then
  raise notice 'Agendamento não criado (%): rode limpar_emails_antigos() periodicamente por outro meio.', sqlerrm;
end $$;

-- ---------- Permissões (desde a 029, função nova nasce sem execução para anon/authenticated) ----------
grant execute on function tribunal_gerido(), unidade_atual(), itens_da_minha_unidade(), resultados_da_minha_unidade(),
  itens_oficiais_da_minha_unidade(), mfa_admin_exigido(), definir_mfa_admin(boolean),
  salvar_acompanhamento(uuid, uuid, jsonb, uuid[], timestamptz), salvar_ramos_criterio(uuid, jsonb),
  salvar_indicador(uuid, jsonb, jsonb), ativar_certame(uuid), historico_alteracoes(uuid, uuid, int) to authenticated;
revoke execute on function calcular_resultados_publicos(uuid), resultados_publicos_invalidar(), auditar(), limpar_emails_antigos(),
  acompanhamento_stakeholders_bloqueio() from public, anon, authenticated;
