-- =====================================================================
-- Administrador também pode ver o sistema como usuário de uma unidade
-- perfis.perfil_ativo: 'admin' (padrão) | 'gestor' (do seu tribunal) | 'usuario' (da sua unidade)
--   • admin vinculado a um tribunal (tribunal_id)  → pode atuar como gestor dele;
--   • admin vinculado também a uma unidade desse tribunal (unidade_id) → pode atuar
--     como usuário dessa unidade. Esse vínculo é só de visualização: não ocupa a vaga
--     de "1 usuário ativo por unidade".
-- Substitui o booleano atuando_como_gestor (005_alternar_perfil.sql), mantido como
-- coluna calculada para compatibilidade.
-- =====================================================================

alter table perfis add column if not exists perfil_ativo text not null default 'admin';
update perfis set perfil_ativo = 'gestor' where atuando_como_gestor and perfil_ativo = 'admin';

alter table perfis drop constraint if exists perfis_modo_gestor_chk;
alter table perfis drop column if exists atuando_como_gestor;
alter table perfis add column atuando_como_gestor boolean generated always as (perfil_ativo = 'gestor') stored;

alter table perfis drop constraint if exists perfis_perfil_ativo_chk;
alter table perfis add constraint perfis_perfil_ativo_chk check (
  perfil_ativo in ('admin', 'gestor', 'usuario')
  and (perfil_ativo = 'admin' or (papel = 'admin' and tribunal_id is not null))
  and (perfil_ativo <> 'usuario' or unidade_id is not null));

-- ---------- Funções de permissão ----------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and status = 'ativo'
                 and papel = 'admin' and perfil_ativo = 'admin')
$$;

-- gestor do tribunal; o admin vinculado também é, exceto quando está vendo como usuário
create or replace function is_gestor(p_tribunal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and status = 'ativo' and tribunal_id = p_tribunal
                 and (papel = 'gestor' or (papel = 'admin' and perfil_ativo <> 'usuario')))
$$;

-- usuário de unidade responsável (pelo critério ou pela informação); inclui o admin no modo usuário
create or replace function is_responsavel(p_tribunal uuid, p_criterio uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfis p
    join acompanhamentos a on a.tribunal_id = p.tribunal_id and a.criterio_id = p_criterio
    where p.id = auth.uid() and p.status = 'ativo'
      and (p.papel = 'usuario' or (p.papel = 'admin' and p.perfil_ativo = 'usuario'))
      and p.tribunal_id = p_tribunal and p.unidade_id is not null
      and (a.unidade_criterio_id = p.unidade_id or a.unidade_informacao_id = p.unidade_id))
$$;

-- ---------- Limites ----------
create or replace function perfis_limites() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE'
     and new.papel is not distinct from old.papel and new.status is not distinct from old.status
     and new.tribunal_id is not distinct from old.tribunal_id and new.unidade_id is not distinct from old.unidade_id then
    return new;
  end if;
  -- admin vinculado a um tribunal conta como um dos 2 gestores
  if new.status = 'ativo' and new.tribunal_id is not null and new.papel in ('gestor', 'admin') then
    if (select count(*) from perfis p where p.tribunal_id = new.tribunal_id and p.papel in ('gestor', 'admin')
          and p.status = 'ativo' and p.id <> new.id) >= 2 then
      raise exception 'Este tribunal já possui 2 gestores ativos.' using errcode = 'P0001';
    end if;
  end if;
  -- unidade do admin (visualização como usuário) precisa ser do tribunal dele
  if new.papel = 'admin' and new.unidade_id is not null
     and (select u.tribunal_id from unidades u where u.id = new.unidade_id) is distinct from new.tribunal_id then
    raise exception 'A unidade não pertence ao tribunal vinculado ao administrador.' using errcode = 'P0001';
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

-- ---------- RPCs de administração ----------
create or replace function admin_definir_perfil(p_perfil uuid, p_papel papel_t, p_tribunal uuid, p_status status_usuario_t)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if p_perfil = auth.uid() and p_papel <> 'admin' then
    raise exception 'Você não pode remover o próprio acesso de administrador.' using errcode = 'P0001';
  end if;
  update perfis set papel = p_papel, tribunal_id = p_tribunal, status = p_status,
         unidade_id = case when p_papel in ('usuario', 'admin') and tribunal_id = p_tribunal then unidade_id else null end,
         perfil_ativo = case
           when p_papel <> 'admin' or p_tribunal is null then 'admin'
           when perfil_ativo = 'usuario' and not (tribunal_id = p_tribunal and unidade_id is not null) then 'admin'
           else perfil_ativo end
   where id = p_perfil;
end $$;

create or replace function atribuir_unidade(p_perfil uuid, p_unidade uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v perfis%rowtype;
begin
  select * into v from perfis where id = p_perfil;
  if not found then raise exception 'Cadastro não encontrado.' using errcode = 'P0001'; end if;
  if not (is_admin() or (v.papel = 'usuario' and is_gestor(v.tribunal_id))) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  update perfis set unidade_id = p_unidade,
         perfil_ativo = case when p_unidade is null and perfil_ativo = 'usuario' then 'admin' else perfil_ativo end
   where id = p_perfil;
end $$;

-- ---------- Troca de perfil pelo próprio admin ----------
-- Verifica o papel gravado (e não is_admin()), para que ele sempre consiga voltar.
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
  update perfis set perfil_ativo = p_perfil where id = auth.uid();
end $$;

-- compatibilidade com a versão anterior do app
create or replace function alternar_perfil(p_gestor boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform usar_perfil(case when p_gestor then 'gestor' else 'admin' end);
end $$;

revoke execute on function usar_perfil(text), alternar_perfil(boolean) from public, anon;
grant execute on function usar_perfil(text), alternar_perfil(boolean) to authenticated;
