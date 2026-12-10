\set ON_ERROR_STOP 0
\set QUIET 1
-- certame de teste
insert into certames (id, ano, nome, data_inicio, data_fim, ativo) values ('11111111-1111-1111-1111-111111111111', 2026, 'Teste', '2026-01-01', '2026-12-31', true);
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
reset role;
-- usuário convidado se cadastra -> ativo automaticamente
insert into auth.users (id,email,raw_user_meta_data) values ('cccccccc-0000-0000-0000-000000000001','U1@tjsc.jus.br','{"nome":"Servidor DGE"}');
\echo '--- usuário convidado'
select email, papel, status, unidade_id is not null as tem_unidade from perfis where id='cccccccc-0000-0000-0000-000000000001';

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
\echo '--- gestor valida com situação "não iniciado" (deve falhar listando o que falta)'
select validar_criterio((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333');
update acompanhamentos set situacao='em_andamento' where criterio_id='33333333-3333-3333-3333-333333333333';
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
