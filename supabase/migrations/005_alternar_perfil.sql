-- =====================================================================
-- Administrador que também é gestor de um tribunal
-- O admin vinculado a um tribunal (perfis.tribunal_id) pode alternar o perfil ativo:
--   • modo administrador (padrão): acesso total, como antes;
--   • modo gestor: o banco o trata exatamente como gestor do seu tribunal
--     (is_admin() = false), então ele vê o sistema como um gestor do Prêmio vê.
-- =====================================================================

alter table perfis add column if not exists atuando_como_gestor boolean not null default false;

alter table perfis drop constraint if exists perfis_modo_gestor_chk;
alter table perfis add constraint perfis_modo_gestor_chk
  check (not atuando_como_gestor or (papel = 'admin' and tribunal_id is not null));

-- Admin só tem poderes de admin quando não está atuando como gestor
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and status = 'ativo'
                 and papel = 'admin' and not atuando_como_gestor)
$$;

-- Admin vinculado a um tribunal também é gestor dele
create or replace function is_gestor(p_tribunal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and status = 'ativo'
                 and papel in ('gestor', 'admin') and tribunal_id = p_tribunal)
$$;

-- Limites: o admin vinculado a um tribunal conta como um dos 2 gestores.
-- Só valida quando muda algo relevante (evita travar edições de nome ou de modo).
create or replace function perfis_limites() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and new.papel is not distinct from old.papel and new.status is not distinct from old.status
     and new.tribunal_id is not distinct from old.tribunal_id and new.unidade_id is not distinct from old.unidade_id then
    return new;
  end if;
  if new.status = 'ativo' and new.tribunal_id is not null and new.papel in ('gestor', 'admin') then
    if (select count(*) from perfis p where p.tribunal_id = new.tribunal_id and p.papel in ('gestor', 'admin')
          and p.status = 'ativo' and p.id <> new.id) >= 2 then
      raise exception 'Este tribunal já possui 2 gestores ativos.' using errcode = 'P0001';
    end if;
  end if;
  if new.status = 'ativo' and new.papel = 'usuario' then
    if new.unidade_id is null then
      raise exception 'Usuário de unidade precisa estar vinculado a uma unidade.' using errcode = 'P0001';
    end if;
    if (select count(*) from perfis p where p.unidade_id = new.unidade_id and p.papel = 'usuario'
          and p.status = 'ativo' and p.id <> new.id) >= 1 then
      raise exception 'Esta unidade já possui um usuário ativo.' using errcode = 'P0001';
    end if;
    if (select u.tribunal_id from unidades u where u.id = new.unidade_id) is distinct from new.tribunal_id then
      raise exception 'A unidade não pertence ao tribunal do usuário.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

-- Admin: alterar papel/tribunal de um perfil (zera o modo gestor quando deixa de valer)
create or replace function admin_definir_perfil(p_perfil uuid, p_papel papel_t, p_tribunal uuid, p_status status_usuario_t)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if p_perfil = auth.uid() and p_papel <> 'admin' then
    raise exception 'Você não pode remover o próprio acesso de administrador.' using errcode = 'P0001';
  end if;
  update perfis set papel = p_papel, tribunal_id = p_tribunal, status = p_status,
         unidade_id = case when p_papel = 'usuario' and tribunal_id = p_tribunal then unidade_id else null end,
         atuando_como_gestor = case when p_papel = 'admin' and p_tribunal is not null then atuando_como_gestor else false end
   where id = p_perfil;
end $$;

-- O próprio admin alterna entre "administrador" e "gestor do meu tribunal".
-- Verifica o papel gravado (e não is_admin()), para que ele sempre consiga voltar.
create or replace function alternar_perfil(p_gestor boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v perfis%rowtype;
begin
  select * into v from perfis where id = auth.uid();
  if not found or v.papel <> 'admin' or v.status <> 'ativo' then
    raise exception 'Apenas administradores podem alternar o perfil.' using errcode = '42501';
  end if;
  if p_gestor and v.tribunal_id is null then
    raise exception 'Vincule seu usuário a um tribunal para atuar como gestor.' using errcode = 'P0001';
  end if;
  update perfis set atuando_como_gestor = coalesce(p_gestor, false) where id = auth.uid();
end $$;

revoke execute on function alternar_perfil(boolean) from public, anon;
grant execute on function alternar_perfil(boolean) to authenticated;
