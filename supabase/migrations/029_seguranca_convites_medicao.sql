-- =====================================================================
-- 029 · Segurança e correções da análise de 12/2026 (etapa "Agora" de docs/analise-melhorias-2026-12.md)
--
-- S1  Convite só vale para quem abre o link enviado ao e-mail. O gestor envia o convite pela Edge Function
--     "convidar" (auth.admin.inviteUserByEmail). A conta nasce sem senha e o perfil fica pendente; quando a
--     pessoa abre o link (confirma o e-mail), o perfil é ativado e o convite, usado. O cadastro com senha para um
--     e-mail convidado é recusado: antes, quem soubesse o e-mail escolhia a senha de uma conta que já nascia ativa.
--     verificar_convite passa a responder só se há convite (sem tribunal nem unidade).
-- S2  A unidade não grava mais a medição mensal (medicoes) diretamente: ela é gerada pela Medição do período
--     (medicoes_quinzenais), que tem prazo, reabertura e respeita a fonte automática. Gestor e admin continuam livres.
-- S3  disparar_emails envia o segredo da Edge Function enviar-emails (header x-emails-segredo).
-- S4  responsavel_vigente deixa de ser chamável pelo app (expunha nome e e-mail de unidades de outros tribunais).
-- S5  Funções novas deixam de ser executáveis por padrão por anon/authenticated; revoga as abertas sem necessidade.
-- S6  convites_guard também valida alterações (antes só a inclusão).
-- D6  A medição quinzenal usa o máximo do item para o tribunal (exceções de criterio_tribunais), como a mensal.
-- P2  Índices das colunas usadas pela RLS, pelos triggers e pelas exclusões em cascata.
-- =====================================================================

-- ---------- S1 · Convites ----------
-- Ativa o perfil criado por convite e marca o convite como usado. Se o limite (2 gestores / 1 usuário por unidade)
-- já estiver ocupado, o perfil continua pendente para o gestor decidir, como antes.
create or replace function ativar_convite(p_user uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_email text; v_conv convites%rowtype;
begin
  select u.email into v_email from auth.users u where u.id = p_user;
  select * into v_conv from convites c
   where lower(c.email) = lower(v_email) and c.usado_em is null
   order by c.created_at desc limit 1;
  if not found then return false; end if;
  begin
    update perfis set status = 'ativo', papel = v_conv.papel, tribunal_id = v_conv.tribunal_id,
                      unidade_id = v_conv.unidade_id, aprovado_por = v_conv.criado_por, aprovado_em = now()
     where id = p_user and status = 'pendente';
  exception when others then
    return false;
  end;
  -- o gestor pode ter aprovado o perfil antes do aceite: o convite também se encerra
  update convites set usado_em = now()
   where id = v_conv.id and exists (select 1 from perfis p where p.id = p_user and p.status = 'ativo');
  return found;
end $$;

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
    -- Conta com senha = cadastro feito na página de entrada (ou link mágico, que também gera senha): recusado,
    -- pois quem se cadastra não prova ser o dono do e-mail. A conta do convite nasce sem senha (inviteUserByEmail).
    if coalesce(new.encrypted_password, '') <> '' then
      raise exception 'Este e-mail recebeu um convite: entre pelo link enviado por e-mail.' using errcode = 'P0001';
    end if;
    insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id)
    values (new.id, v_nome, new.email, v_conv.papel, 'pendente', v_conv.tribunal_id, v_conv.unidade_id);
    return new;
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

-- A pessoa abriu o link do convite: o Supabase Auth confirma o e-mail de uma conta com invited_at (só o convite do
-- administrador da API grava esse campo) e o perfil é ativado.
create or replace function handle_user_confirmed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.invited_at is not null and old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform ativar_convite(new.id);
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row execute function handle_user_confirmed();

-- Só diz se há convite aberto (a tela de cadastro orienta a pessoa a usar o link do e-mail)
drop function if exists verificar_convite(text);
create function verificar_convite(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from convites c where lower(c.email) = lower(trim(p_email)) and c.usado_em is null)
$$;

-- S6 · alterações de convite passam pelas mesmas regras (marcar como usado continua livre)
create or replace function convites_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.email := lower(trim(new.email));
  if tg_op = 'UPDATE' and new.email = old.email and new.papel = old.papel and new.tribunal_id = old.tribunal_id
     and new.unidade_id is not distinct from old.unidade_id then
    return new;
  end if;
  if tg_op = 'INSERT' then new.criado_por := coalesce(new.criado_por, auth.uid()); end if;
  if tg_op = 'UPDATE' and new.criado_por is distinct from old.criado_por and auth.uid() is not null then
    new.criado_por := old.criado_por;
  end if;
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
create trigger trg_convites_guard before insert or update on convites
  for each row execute function convites_guard();

-- ---------- S2 · Medição mensal: a unidade registra pela Medição do período ----------
-- A medição do período (medicoes_quinzenais) tem prazo, reabertura e fonte automática; a mensal é a cópia da última
-- do mês (trigger medicoes_quinzenais_para_mensal). Gravação direta em medicoes fica com o gestor e o admin.
create or replace function medicoes_somente_periodo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or ve_tribunal(new.tribunal_id) then return new; end if;   -- rotina administrativa, gestor ou admin
  if pg_trigger_depth() > 1 then return new; end if;                                  -- cópia feita pela medição do período
  if not is_responsavel(new.tribunal_id, new.criterio_id) then return new; end if;   -- sem acesso ao item: a RLS recusa
  raise exception 'A unidade registra a medição na tela “Medição do período”, dentro do prazo; a medição mensal é gerada a partir dela.'
    using errcode = 'P0001';
end $$;
drop trigger if exists trg_medicoes_somente_periodo on medicoes;
create trigger trg_medicoes_somente_periodo before insert or update on medicoes
  for each row execute function medicoes_somente_periodo();

-- ---------- D6 · Quinzenal com o máximo do item para o tribunal ----------
create or replace function medicoes_quinzenais_validar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_max numeric; v_ini date; v_fim date;
begin
  v_max := max_criterio_tribunal(new.criterio_id, new.tribunal_id);
  if v_max is null then
    raise exception 'Critério não se aplica a este tribunal.' using errcode = 'P0001';
  end if;
  if new.pontuacao > v_max or new.expectativa_final > v_max then
    raise exception 'Pontuação ou expectativa acima da máxima do critério (%).', v_max using errcode = 'P0001';
  end if;
  select c.data_inicio, c.data_fim into v_ini, v_fim from criterios k join certames c on c.id = k.certame_id where k.id = new.criterio_id;
  if new.data < v_ini or new.data > v_fim then
    raise exception 'Data fora do período do certame (% a %).', to_char(v_ini, 'DD/MM/YYYY'), to_char(v_fim, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- ---------- S3 · Segredo da Edge Function enviar-emails ----------
-- O segredo fica em config_sistema (chave emails_segredo, sem leitura pelo app) ou no Vault (nome emails_segredo).
create or replace function disparar_emails() returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_chave text; v_segredo text;
begin
  if not exists (select 1 from emails_fila where enviado_em is null and tentativas < 5) then return; end if;
  select valor into v_url from config_sistema where chave = 'emails_url';
  select valor into v_chave from config_sistema where chave = 'emails_chave';
  select valor into v_segredo from config_sistema where chave = 'emails_segredo';
  if v_segredo is null and to_regclass('vault.decrypted_secrets') is not null then
    execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_segredo using 'emails_segredo';
  end if;
  if v_url is null or to_regnamespace('net') is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using v_url,
          jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(v_chave, ''),
                             'x-emails-segredo', coalesce(v_segredo, '')),
          '{}'::jsonb;
end $$;

-- ---------- S4 / S5 · Permissões de execução ----------
-- Funções criadas daqui em diante não ficam executáveis por anon/authenticated: cada RPC precisa de grant explícito
-- (e a função usada em política de RLS também, para o papel que consulta).
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

revoke execute on function responsavel_vigente(uuid, date), fonte_efetiva(uuid, uuid), ciclo_aberto(uuid, uuid, uuid),
  vincular_historico(), pontuar_indicador(uuid, uuid, numeric), ativar_convite(uuid)
  from public, anon, authenticated;
revoke execute on function verificar_convite(text) from public;
grant execute on function verificar_convite(text) to anon, authenticated;

-- ---------- P2 · Índices ----------
create index if not exists acompanhamentos_unidade_criterio_idx on acompanhamentos (unidade_criterio_id);
create index if not exists acompanhamentos_unidade_informacao_idx on acompanhamentos (unidade_informacao_id);
create index if not exists acompanhamentos_criterio_idx on acompanhamentos (criterio_id);
create index if not exists perfis_unidade_idx on perfis (unidade_id);
create index if not exists perfis_email_idx on perfis (lower(email));
create index if not exists convites_unidade_idx on convites (unidade_id);
create index if not exists resultados_oficiais_criterios_idx on resultados_oficiais using gin (criterios);
create index if not exists subpremios_criterio_idx on subpremios (criterio_id);
create index if not exists criterios_subpremio_idx on criterios (subpremio_id);
create index if not exists criterios_eixo_idx on criterios (eixo_id);
create index if not exists criterios_anterior_idx on criterios (criterio_anterior_id);
create index if not exists requisitos_anterior_idx on requisitos (requisito_anterior_id);
create index if not exists medicoes_criterio_idx on medicoes (criterio_id);
create index if not exists medicoes_quinzenais_criterio_idx on medicoes_quinzenais (criterio_id);
create index if not exists ciclo_envios_unidade_idx on ciclo_envios (unidade_id);
create index if not exists ciclo_reaberturas_unidade_idx on ciclo_reaberturas (unidade_id);
