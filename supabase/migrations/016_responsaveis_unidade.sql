-- =====================================================================
-- Histórico de responsáveis das unidades (nome, e-mail, início e fim)
-- O gestor registra a troca de responsável sem perder quem respondeu antes.
-- unidades.responsavel / email_responsavel continuam existindo e passam a ser
-- preenchidos automaticamente com o responsável vigente (compatibilidade).
-- =====================================================================

create table if not exists unidade_responsaveis (
  id          uuid primary key default gen_random_uuid(),
  unidade_id  uuid not null references unidades(id) on delete cascade,
  nome        text not null check (length(trim(nome)) > 0),
  email       text,
  inicio      date,            -- null = início não informado
  fim         date,            -- null = em exercício
  criado_por  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  check (fim is null or inicio is null or fim >= inicio)
);
create index if not exists unidade_responsaveis_unidade_idx on unidade_responsaveis (unidade_id, inicio desc);

-- Validação: e-mail normalizado e períodos sem sobreposição na mesma unidade
create or replace function unidade_responsaveis_valida() returns trigger
language plpgsql security definer set search_path = public as $$
declare o unidade_responsaveis%rowtype;
begin
  new.nome := trim(new.nome);
  new.email := nullif(lower(trim(coalesce(new.email, ''))), '');
  if new.email is not null and new.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail do responsável inválido.' using errcode = 'P0001';
  end if;
  select * into o from unidade_responsaveis r
   where r.unidade_id = new.unidade_id and r.id <> new.id
     and daterange(coalesce(r.inicio, '-infinity'::date), coalesce(r.fim, 'infinity'::date), '[]')
      && daterange(coalesce(new.inicio, '-infinity'::date), coalesce(new.fim, 'infinity'::date), '[]')
   limit 1;
  if found then
    raise exception 'O período se sobrepõe ao de % (% a %). Ajuste as datas para que haja um responsável por vez.',
      o.nome, coalesce(to_char(o.inicio, 'DD/MM/YYYY'), 'início não informado'), coalesce(to_char(o.fim, 'DD/MM/YYYY'), 'atual')
      using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_unidade_responsaveis_valida on unidade_responsaveis;
create trigger trg_unidade_responsaveis_valida before insert or update on unidade_responsaveis
  for each row execute function unidade_responsaveis_valida();

-- Responsável vigente numa data (o de início mais recente que cobre a data)
create or replace function responsavel_vigente(p_unidade uuid, p_data date default current_date)
returns unidade_responsaveis language sql stable security definer set search_path = public as $$
  select * from unidade_responsaveis r
   where r.unidade_id = p_unidade
     and (r.inicio is null or r.inicio <= p_data) and (r.fim is null or r.fim >= p_data)
   order by r.inicio desc nulls last limit 1
$$;

-- Mantém unidades.responsavel / email_responsavel com o responsável vigente
create or replace function unidade_responsaveis_sincroniza() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_unidade uuid := coalesce(new.unidade_id, old.unidade_id); v unidade_responsaveis%rowtype;
begin
  v := responsavel_vigente(v_unidade);
  update unidades set responsavel = v.nome, email_responsavel = v.email where id = v_unidade;
  return null;
end $$;
drop trigger if exists trg_unidade_responsaveis_sincroniza on unidade_responsaveis;
create trigger trg_unidade_responsaveis_sincroniza after insert or update or delete on unidade_responsaveis
  for each row execute function unidade_responsaveis_sincroniza();

-- Troca de responsável: encerra o vigente na véspera e registra o novo, numa operação
create or replace function trocar_responsavel_unidade(p_unidade uuid, p_nome text, p_email text, p_inicio date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_trib uuid; v_id uuid;
begin
  select tribunal_id into v_trib from unidades where id = p_unidade;
  if not found then raise exception 'Unidade não encontrada.' using errcode = 'P0001'; end if;
  if not (is_admin() or is_gestor(v_trib)) then
    raise exception 'Apenas o gestor do tribunal pode alterar o responsável da unidade.' using errcode = '42501';
  end if;
  if coalesce(trim(p_nome), '') = '' then raise exception 'Informe o nome do responsável.' using errcode = 'P0001'; end if;
  if p_inicio is null then raise exception 'Informe a data de início do novo responsável.' using errcode = 'P0001'; end if;
  update unidade_responsaveis set fim = p_inicio - 1
   where unidade_id = p_unidade and (fim is null or fim >= p_inicio) and (inicio is null or inicio < p_inicio);
  insert into unidade_responsaveis (unidade_id, nome, email, inicio) values (p_unidade, p_nome, p_email, p_inicio)
  returning id into v_id;
  return v_id;
end $$;

-- ---------- RLS ----------
alter table unidade_responsaveis enable row level security;
drop policy if exists unidade_resp_leitura on unidade_responsaveis;
create policy unidade_resp_leitura on unidade_responsaveis for select to authenticated
  using (exists (select 1 from unidades u where u.id = unidade_id and is_membro(u.tribunal_id)));
drop policy if exists unidade_resp_escrita on unidade_responsaveis;
create policy unidade_resp_escrita on unidade_responsaveis for all to authenticated
  using (exists (select 1 from unidades u where u.id = unidade_id and (is_admin() or is_gestor(u.tribunal_id))))
  with check (exists (select 1 from unidades u where u.id = unidade_id and (is_admin() or is_gestor(u.tribunal_id))));
revoke all on unidade_responsaveis from anon;
grant select, insert, update, delete on unidade_responsaveis to authenticated;

revoke execute on function trocar_responsavel_unidade(uuid, text, text, date), responsavel_vigente(uuid, date) from public, anon;
grant execute on function trocar_responsavel_unidade(uuid, text, text, date), responsavel_vigente(uuid, date) to authenticated;

-- ---------- Dados existentes: responsável atual vira o primeiro período (início não informado) ----------
insert into unidade_responsaveis (unidade_id, nome, email, inicio, fim, criado_por)
select u.id, trim(u.responsavel), u.email_responsavel, null, null, null
  from unidades u
 where coalesce(trim(u.responsavel), '') <> ''
   and not exists (select 1 from unidade_responsaveis r where r.unidade_id = u.id);
