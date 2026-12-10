-- =====================================================================
-- 033 · Cadastro aberto só com e-mail institucional (S9 da análise de 12/2026)
--
-- Na página de entrada, só se cadastra quem usa e-mail de domínio institucional. Padrão: jus.br, que cobre os tribunais
-- (tjsc.jus.br, trf4.jus.br…) e o CNJ (cnj.jus.br). A lista fica em config_sistema.cadastro_dominios (separada por vírgula;
-- '*' desliga a restrição): insert into config_sistema values ('cadastro_dominios', 'jus.br') on conflict (chave) do update ….
-- Convites enviados pelo gestor ou pelo admin continuam aceitando qualquer e-mail (canal controlado, registrado na auditoria).
-- Contas já existentes não são afetadas.
-- =====================================================================

-- O domínio do e-mail (depois do último @) é um dos domínios aceitos ou subdomínio dele
create or replace function email_institucional(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from unnest(string_to_array(coalesce((select valor from config_sistema where chave = 'cadastro_dominios'), 'jus.br'), ',')) as d(dominio),
           lateral (select lower(trim(d.dominio)) as dom, lower(substring(trim(p_email) from '@([^@]+)$')) as do_email) x
     where x.dom = '*' or (x.dom <> '' and (x.do_email = x.dom or x.do_email like '%.' || x.dom)))
$$;

create or replace function handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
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
    -- Conta com senha = cadastro feito na página de entrada (ou link mágico, que também gera senha): recusado,
    -- pois quem se cadastra não prova ser o dono do e-mail. A conta do convite nasce sem senha (inviteUserByEmail).
    if coalesce(new.encrypted_password, '') <> '' then
      raise exception 'Este e-mail recebeu um convite: entre pelo link enviado por e-mail.' using errcode = 'P0001';
    end if;
    insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id)
    values (new.id, v_nome, new.email, v_conv.papel, 'pendente', v_conv.tribunal_id, v_conv.unidade_id);
    return new;
  end if;

  -- cadastro aberto (sem convite): só com e-mail institucional (033)
  if not email_institucional(new.email) then
    raise exception 'Cadastro só com e-mail institucional (%).',
      coalesce((select valor from config_sistema where chave = 'cadastro_dominios'), 'jus.br') using errcode = 'P0001';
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

revoke execute on function email_institucional(text) from public;
grant execute on function email_institucional(text) to anon, authenticated;
