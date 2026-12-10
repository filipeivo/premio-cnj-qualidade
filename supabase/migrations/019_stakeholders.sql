-- =====================================================================
-- Stakeholders do critério: unidades do tribunal que participam do fomento do item
-- Marcadas no diagnóstico (acompanhamento) por quem pode editá-lo: gestor ou usuário da unidade responsável.
-- =====================================================================
alter table acompanhamentos add column if not exists stakeholders uuid[] not null default '{}';

-- Só unidades do próprio tribunal, sem repetição
create or replace function acompanhamentos_stakeholders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.stakeholders := coalesce((select array_agg(distinct s) from unnest(new.stakeholders) s where s is not null), '{}');
  if exists (select 1 from unnest(new.stakeholders) s
              where not exists (select 1 from unidades u where u.id = s and u.tribunal_id = new.tribunal_id)) then
    raise exception 'Stakeholder informado não é unidade deste tribunal.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_acomp_stakeholders on acompanhamentos;
create trigger trg_acomp_stakeholders before insert or update of stakeholders, tribunal_id on acompanhamentos
  for each row execute function acompanhamentos_stakeholders();

-- Unidade excluída deixa de ser stakeholder
create or replace function unidades_remove_stakeholder() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update acompanhamentos set stakeholders = array_remove(stakeholders, old.id)
   where tribunal_id = old.tribunal_id and old.id = any(stakeholders);
  return old;
end $$;
drop trigger if exists trg_unidades_remove_stakeholder on unidades;
create trigger trg_unidades_remove_stakeholder before delete on unidades
  for each row execute function unidades_remove_stakeholder();

-- Lista de unidades do tribunal (só sigla e nome) para escolher stakeholders.
-- O usuário de unidade não lê a tabela unidades inteira (018); aqui recebe apenas a identificação das unidades.
create or replace function unidades_do_tribunal(p_tribunal uuid)
returns table (id uuid, sigla text, nome text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_membro(p_tribunal) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  return query select u.id, u.sigla, u.nome from unidades u where u.tribunal_id = p_tribunal order by u.sigla;
end $$;
revoke execute on function unidades_do_tribunal(uuid) from public, anon;
grant execute on function unidades_do_tribunal(uuid) to authenticated;
