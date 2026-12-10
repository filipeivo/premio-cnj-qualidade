\set ON_ERROR_STOP 0
\set QUIET 1
-- certame de teste
insert into certames (id, ano, nome, data_inicio, data_fim, ativo) values ('11111111-1111-1111-1111-111111111111', 2099, 'Teste', '2026-01-01', '2026-12-31', false);
insert into eixos (id, certame_id, nome, ordem) values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Governança',1);
insert into criterios (id, certame_id, eixo_id, codigo, titulo) values ('33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','Art. 1','Teste A'),
 ('33333333-3333-3333-3333-333333333334','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','Art. 2','Teste B');
insert into criterio_ramos values ('33333333-3333-3333-3333-333333333333','estadual',50),('33333333-3333-3333-3333-333333333334','estadual',30);
-- admin (bootstrap)
insert into auth.users (id,email,raw_user_meta_data) values ('aaaaaaaa-0000-0000-0000-000000000001','admin@x.com', jsonb_build_object('nome','Admin','tribunal_id',(select id from tribunais where sigla='TJSC')));
update perfis set papel='admin', status='ativo', tribunal_id=null where id='aaaaaaaa-0000-0000-0000-000000000001';
-- gestores pedem cadastro
insert into auth.users (id,email,raw_user_meta_data) values ('bbbbbbbb-0000-0000-0000-000000000001','g1@tjsc.jus.br', jsonb_build_object('nome','Gestor SC','papel','gestor','tribunal_id',(select id from tribunais where sigla='TJSC')));
insert into auth.users (id,email,raw_user_meta_data) values ('bbbbbbbb-0000-0000-0000-000000000002','g2@tjsp.jus.br', jsonb_build_object('nome','Gestor SP','papel','gestor','tribunal_id',(select id from tribunais where sigla='TJSP')));
\echo '--- cadastro sem tribunal (deve falhar)'
insert into auth.users (email,raw_user_meta_data) values ('x@x.com','{"nome":"x"}');
\echo '--- perfis criados'
select email, papel, status from perfis order by email;

-- admin aprova gestores
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select aprovar_usuario('bbbbbbbb-0000-0000-0000-000000000001'); select aprovar_usuario('bbbbbbbb-0000-0000-0000-000000000002');
reset role;
-- gestor SC cria unidade + convite
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
insert into unidades (id, tribunal_id, nome, sigla) values ('44444444-0000-0000-0000-000000000001',(select id from tribunais where sigla='TJSC'),'Diretoria de Gestão Estratégica','DGE');
insert into unidades (id, tribunal_id, nome, sigla) values ('44444444-0000-0000-0000-000000000002',(select id from tribunais where sigla='TJSC'),'Diretoria de TI','DTI');
\echo '--- gestor SC tenta criar unidade no TJSP (deve falhar)'
insert into unidades (tribunal_id, nome, sigla) values ((select id from tribunais where sigla='TJSP'),'X','X');
insert into convites (email, papel, tribunal_id, unidade_id) values ('u1@tjsc.jus.br','usuario',(select id from tribunais where sigla='TJSC'),'44444444-0000-0000-0000-000000000001');
\echo '--- segundo convite para mesma unidade (deve falhar)'
insert into convites (email, papel, tribunal_id, unidade_id) values ('u9@tjsc.jus.br','usuario',(select id from tribunais where sigla='TJSC'),'44444444-0000-0000-0000-000000000001');
\echo '--- gestor tenta convidar gestor (deve falhar)'
insert into convites (email, papel, tribunal_id) values ('g3@tjsc.jus.br','gestor',(select id from tribunais where sigla='TJSC'));
insert into acompanhamentos (tribunal_id, criterio_id, unidade_criterio_id, meta_pontuacao, diagnostico) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','44444444-0000-0000-0000-000000000001',45,'diag A');
insert into acompanhamentos (tribunal_id, criterio_id, unidade_criterio_id, meta_pontuacao, diagnostico) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333334','44444444-0000-0000-0000-000000000002',30,'diag B');
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final, feedback) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-03-01',20,40,'ok');
\echo '--- pontuação acima do máximo (deve falhar)'
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-04-01',60);
\echo '--- competência fora do certame (deve falhar)'
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2025-04-01',6);
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333334','2026-05-01',10,25);
-- DGE é só a unidade da informação do critério B: isso não dá acesso ao usuário da DGE (018)
update acompanhamentos set unidade_informacao_id='44444444-0000-0000-0000-000000000001' where criterio_id='33333333-3333-3333-3333-333333333334';
reset role; reset request.jwt.claim.sub;   -- operações do Supabase Auth rodam sem usuário no JWT
\echo '--- cadastro com senha num e-mail convidado (deve falhar: só pelo link do convite, 029)'
insert into auth.users (email,encrypted_password,raw_user_meta_data) values ('u1@tjsc.jus.br','$2a$10$hash', jsonb_build_object('nome','Intruso','tribunal_id',(select id from tribunais where sigla='TJSC')));
-- convite enviado pela Edge Function "convidar" (inviteUserByEmail): conta sem senha; o Auth grava invited_at
insert into auth.users (id,email,raw_user_meta_data) values ('cccccccc-0000-0000-0000-000000000001','U1@tjsc.jus.br','{"nome":"Servidor DGE"}');
update auth.users set invited_at = now() where id = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- convidado antes de abrir o link (esperado: pendente, convite aberto)'
select p.status, (select count(*) from convites c where lower(c.email) = 'u1@tjsc.jus.br' and c.usado_em is null) as convites_abertos
  from perfis p where p.id='cccccccc-0000-0000-0000-000000000001';
-- a pessoa abre o link: o Auth confirma o e-mail
update auth.users set email_confirmed_at = now() where id = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário convidado depois de abrir o link (esperado: ativo, com unidade, convite usado)'
select email, papel, status, unidade_id is not null as tem_unidade,
       (select count(*) from convites c where lower(c.email) = 'u1@tjsc.jus.br' and c.usado_em is null) as convites_abertos
  from perfis where id='cccccccc-0000-0000-0000-000000000001';

\echo '=== VISÃO GESTOR SP (não pode ver nada do TJSC)'
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
select 'unidades' t, count(*) from unidades union all select 'acomp', count(*) from acompanhamentos union all select 'medicoes', count(*) from medicoes union all select 'perfis', count(*) from perfis union all select 'convites', count(*) from convites;
\echo '--- painel do TJSC (deve falhar)'
select painel('11111111-1111-1111-1111-111111111111',(select id from tribunais where sigla='TJSC'));
\echo '--- gestor SP grava medição no TJSC (deve falhar)'
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-06-01',6);
\echo '--- gestor SP tenta se promover a admin (deve falhar)'
update perfis set papel='admin' where id='bbbbbbbb-0000-0000-0000-000000000002';
\echo '--- gestor SP tenta liberar página pública do TJSC (deve falhar)'
select definir_pagina_publica((select id from tribunais where sigla='TJSC'), true);
reset role;

\echo '=== VISÃO USUÁRIO DGE/TJSC (só o critério A, em que a DGE é a responsável; esperado 1 em tudo)'
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
select 'acomp' t, count(*) from acompanhamentos union all select 'medicoes', count(*) from medicoes union all select 'unidades', count(*) from unidades union all select 'perfis', count(*) from perfis;
select jsonb_array_length(p->'acompanhamentos') as acomp_no_painel, jsonb_array_length(p->'medicoes') as medicoes_no_painel, jsonb_array_length(p->'unidades') as unidades_no_painel
  from (select painel('11111111-1111-1111-1111-111111111111',(select id from tribunais where sigla='TJSC')) p) x;
select count(*) as preenchimento from preenchimento_criterios('11111111-1111-1111-1111-111111111111',(select id from tribunais where sigla='TJSC'));
\echo '--- histórico do critério B (não é da DGE; deve falhar)'
select historico_criterio((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333334');
\echo '--- usuário grava a medição mensal direto (deve falhar: só pela Medição do período, 029)'
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-04-01',25,42);
\echo '--- usuário grava no critério B (não é responsável; deve falhar)'
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333334','2026-06-01',6);
\echo '--- usuário troca unidade responsável (deve falhar)'
update acompanhamentos set unidade_criterio_id='44444444-0000-0000-0000-000000000002' where criterio_id='33333333-3333-3333-3333-333333333333';
update acompanhamentos set plano_acao='plano do usuario' where criterio_id='33333333-3333-3333-3333-333333333333';
reset role;

\echo '=== GESTOR SC libera página pública; ANON lê resultados'
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
select definir_pagina_publica((select id from tribunais where sigla='TJSC'), true);
reset role; set role anon; reset request.jwt.claim.sub;
select x->>'sigla' sigla, x->>'atual' atual, x->>'expectativa' exp, x->>'maximo' max, jsonb_array_length(x->'serie') meses from jsonb_array_elements(resultados_publicos('11111111-1111-1111-1111-111111111111')) x;
\echo '--- anon lê medicoes/perfis (deve vir 0 / erro)'
select count(*) from medicoes; select count(*) from perfis;
reset role;
select plano_acao from acompanhamentos where criterio_id='33333333-3333-3333-3333-333333333333';

\echo '=== VALIDAÇÃO PELO GESTOR (020)'
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário tenta validar (deve falhar)'
select validar_criterio((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333');
reset role;
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- gestor valida o critério B, sem plano de ação (deve falhar listando o que falta)'
select validar_criterio((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333334');
\echo '--- critério A: diagnóstico, plano, pontuação e expectativa preenchidos (valida)'
select validar_criterio((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333') is not null as validado;
reset role;
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário altera plano e medição do critério validado (devem falhar)'
update acompanhamentos set plano_acao='depois da validação' where criterio_id='33333333-3333-3333-3333-333333333333';
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-07-01',30);
reset role;
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
select desfazer_validacao((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333');
reset role;

\echo '=== 029 · CONVITES, MEDIÇÃO MENSAL, PERMISSÕES, MÁXIMO NA QUINZENAL'
-- unidade de outro tribunal (para tentar desviar um convite) e convite aberto para a DTI do TJSC
insert into unidades (id, tribunal_id, nome, sigla) values ('44444444-0000-0000-0000-000000000009',(select id from tribunais where sigla='TJSP'),'Unidade SP','USP');
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
insert into convites (email, papel, tribunal_id, unidade_id) values ('u2@tjsc.jus.br','usuario',(select id from tribunais where sigla='TJSC'),'44444444-0000-0000-0000-000000000002');
\echo '--- gestor desvia o convite para unidade de outro tribunal (deve falhar)'
update convites set unidade_id = '44444444-0000-0000-0000-000000000009' where email = 'u2@tjsc.jus.br';
reset role;

set role anon; reset request.jwt.claim.sub;
\echo '--- anon: verificar_convite só diz se há convite (esperado: t, f)'
select verificar_convite('U2@tjsc.jus.br') as com_convite, verificar_convite('ninguem@tjsc.jus.br') as sem_convite;
reset role;

set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário chama responsavel_vigente e vincular_historico (devem falhar: sem permissão)'
select responsavel_vigente('44444444-0000-0000-0000-000000000009');
select vincular_historico();
reset role;

-- período de medição aberto hoje no certame de teste
insert into ciclos_medicao (id, certame_id, tribunal_id, data_referencia, abre_em, fecha_em)
values ('55555555-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111',(select id from tribunais where sigla='TJSC'), current_date, current_date, current_date + 2);
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário registra a medição do período (passa e vira a medição mensal)'
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, ciclo_id, pontuacao, expectativa_final, feedback)
values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333', current_date, '55555555-0000-0000-0000-000000000001', 30, 45, 'medido no período');
\echo '--- usuário altera a medição mensal gerada (deve falhar)'
update medicoes set pontuacao = 50 where criterio_id = '33333333-3333-3333-3333-333333333333' and competencia = date_trunc('month', current_date)::date;
reset role;
\echo '--- medição mensal gerada pelo período (esperado: 30 / 45)'
select pontuacao, expectativa_final from medicoes
 where criterio_id = '33333333-3333-3333-3333-333333333333' and competencia = date_trunc('month', current_date)::date;

-- exceção do TJSC no critério A: máximo 25 (o ramo estadual tem 50)
insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values ('33333333-3333-3333-3333-333333333333','TJSC',25,'teste');
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- quinzenal acima do máximo do tribunal (deve falhar: máxima 25)'
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-02-15',40);
\echo '--- quinzenal dentro do máximo do tribunal (passa)'
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-02-15',20);
\echo '--- gestor grava a medição mensal direto (passa)'
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-02-01',20);
reset role;
