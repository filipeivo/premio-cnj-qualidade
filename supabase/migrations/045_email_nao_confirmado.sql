-- =====================================================================
-- 045 · Cadastro com e-mail ainda não confirmado
--
-- O cadastro aberto tem duas travas independentes: a confirmação do e-mail (Supabase Auth, auth.users.email_confirmed_at)
-- e a aprovação do perfil (perfis.status). Aprovar não confirma o e-mail: enquanto a pessoa não abre o link enviado no
-- cadastro, o login é recusado ("Email not confirmed"), mesmo com o perfil ativo. No e-mail institucional o link pode
-- levar de minutos a mais de uma hora para chegar (filtros e quarentena dos tribunais).
--
-- emails_nao_confirmados(): ids dos perfis que o gestor (do próprio tribunal) ou o administrador (todos) enxerga e cuja
-- conta ainda não confirmou o e-mail. A tela de Usuários mostra o aviso ao lado do nome. Só devolve ids: o e-mail e o
-- nome já vêm de perfis, com a RLS de sempre.
-- =====================================================================

create or replace function emails_nao_confirmados() returns setof uuid
language sql stable security definer set search_path = public as $$
  select p.id
    from perfis p
    join auth.users u on u.id = p.id
   where u.email_confirmed_at is null
     and (is_admin() or is_gestor(p.tribunal_id))
$$;

revoke execute on function emails_nao_confirmados() from public, anon;
grant execute on function emails_nao_confirmados() to authenticated;
