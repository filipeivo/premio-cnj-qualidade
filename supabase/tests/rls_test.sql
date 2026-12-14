\set ON_ERROR_STOP 0
\set QUIET 1
-- certame de teste
insert into certames (id, ano, nome, data_inicio, data_fim, ativo) values ('11111111-1111-1111-1111-111111111111', 2099, 'Teste', '2026-01-01', '2026-12-31', false);
insert into eixos (id, certame_id, nome, ordem) values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Governança',1);
insert into criterios (id, certame_id, eixo_id, codigo, titulo) values ('33333333-3333-3333-3333-333333333333','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','Art. 1','Teste A'),
 ('33333333-3333-3333-3333-333333333334','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','Art. 2','Teste B');
insert into criterio_ramos values ('33333333-3333-3333-3333-333333333333','estadual',50),('33333333-3333-3333-3333-333333333334','estadual',30);
-- admin (bootstrap)
insert into auth.users (id,email,raw_user_meta_data) values ('aaaaaaaa-0000-0000-0000-000000000001','admin@cnj.jus.br', jsonb_build_object('nome','Admin','tribunal_id',(select id from tribunais where sigla='TJSC')));
update perfis set papel='admin', status='ativo', tribunal_id=null where id='aaaaaaaa-0000-0000-0000-000000000001';
-- gestores pedem cadastro
insert into auth.users (id,email,raw_user_meta_data) values ('bbbbbbbb-0000-0000-0000-000000000001','g1@tjsc.jus.br', jsonb_build_object('nome','Gestor SC','papel','gestor','tribunal_id',(select id from tribunais where sigla='TJSC')));
insert into auth.users (id,email,raw_user_meta_data) values ('bbbbbbbb-0000-0000-0000-000000000002','g2@tjsp.jus.br', jsonb_build_object('nome','Gestor SP','papel','gestor','tribunal_id',(select id from tribunais where sigla='TJSP')));
\echo '--- cadastro sem tribunal (deve falhar)'
insert into auth.users (email,raw_user_meta_data) values ('x@tjsc.jus.br','{"nome":"x"}');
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
insert into criterio_tribunais (criterio_id, tribunal_id, pontuacao_maxima, motivo) values ('33333333-3333-3333-3333-333333333333',(select id from tribunais where sigla='TJSC'),25,'teste');
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- quinzenal acima do máximo do tribunal (deve falhar: máxima 25)'
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-02-15',40);
\echo '--- quinzenal dentro do máximo do tribunal (passa)'
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-02-15',20);
\echo '--- gestor grava a medição mensal direto (passa)'
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao) values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333333','2026-02-01',20);
reset role;

\echo '=== 030 · GRAVAÇÃO COM VERSÃO, STAKEHOLDERS, FK COMPOSTA, MFA, AUDITORIA, RPCs DO ADMIN, CACHE PÚBLICO'
-- versão lida pela "tela" do usuário DGE
select updated_at as versao_a from acompanhamentos where criterio_id = '33333333-3333-3333-3333-333333333333' \gset
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário salva diagnóstico e stakeholder (DTI) com a versão atual (passa)'
select (r->>'diagnostico') as diagnostico, r->'stakeholders' as stakeholders
  from salvar_acompanhamento((select id from tribunais where sigla='TJSC'), '33333333-3333-3333-3333-333333333333',
       '{"diagnostico": "diag revisto"}', array['44444444-0000-0000-0000-000000000002']::uuid[], :'versao_a') r;
\echo '--- mesma tela salva de novo com a versão antiga (deve falhar: alterado por outra pessoa)'
select salvar_acompanhamento((select id from tribunais where sigla='TJSC'), '33333333-3333-3333-3333-333333333333',
       '{"plano_acao": "outro"}', null, :'versao_a');
\echo '--- usuário edita critério B, de outra unidade (deve falhar)'
select salvar_acompanhamento((select id from tribunais where sigla='TJSC'), '33333333-3333-3333-3333-333333333334', '{"diagnostico": "x"}', null, null);
\echo '--- usuário lê o histórico de alterações (deve falhar: só gestor)'
select count(*) from historico_alteracoes((select id from tribunais where sigla='TJSC'), '33333333-3333-3333-3333-333333333333');
reset role;

set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- gestor põe unidade de outro tribunal como responsável (deve falhar)'
update acompanhamentos set unidade_criterio_id = '44444444-0000-0000-0000-000000000009' where criterio_id = '33333333-3333-3333-3333-333333333334';
\echo '--- gestor grava stakeholder de outro tribunal direto na tabela (deve falhar: FK composta)'
insert into acompanhamento_stakeholders values ((select id from tribunais where sigla='TJSC'), '33333333-3333-3333-3333-333333333334', '44444444-0000-0000-0000-000000000009');
\echo '--- histórico de alterações do critério A visto pelo gestor (esperado: a alteração do usuário, com o nome)'
select quem, tabela, operacao, depois - 'tribunal_id' as depois from historico_alteracoes((select id from tribunais where sigla='TJSC'), '33333333-3333-3333-3333-333333333333')
 where tabela in ('acompanhamentos', 'acompanhamento_stakeholders') and quem = 'Servidor DGE' order by tabela collate "C", depois::text collate "C";
\echo '--- gestor chama RPC de admin (deve falhar)'
select ativar_certame('11111111-1111-1111-1111-111111111111');
reset role;

-- MFA dos administradores
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo '--- admin liga a exigência de MFA sem estar numa sessão aal2 (deve falhar)'
select definir_mfa_admin(true);
reset role;
insert into config_sistema values ('mfa_admin', 'obrigatorio') on conflict (chave) do update set valor = excluded.valor;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo '--- MFA exigido: admin em sessão aal1 / aal2 (esperado: f, t)'
select is_admin() as aal1;
set request.jwt.claims = '{"aal": "aal2"}';
select is_admin() as aal2;
\echo '--- admin (aal2): ramos do critério A mantêm os parâmetros; certame de teste vira o ativo'
reset role;
update criterio_ramos set parametros = 'regra do ramo' where criterio_id = '33333333-3333-3333-3333-333333333333';
set role authenticated;
select salvar_ramos_criterio('33333333-3333-3333-3333-333333333333', '[{"ramo": "estadual", "pontuacao_maxima": 60}, {"ramo": "federal", "pontuacao_maxima": 40}]');
select ramo, pontuacao_maxima, parametros from criterio_ramos where criterio_id = '33333333-3333-3333-3333-333333333333' order by ramo;
select ativar_certame('11111111-1111-1111-1111-111111111111');
select ano from certames where ativo;
reset role; reset request.jwt.claims;
update config_sistema set valor = 'opcional' where chave = 'mfa_admin';

\echo '--- página pública em cache; liberar/ocultar a página derruba o cache (esperado: 1, 0)'
set role anon; reset request.jwt.claim.sub;
select jsonb_array_length(resultados_publicos('11111111-1111-1111-1111-111111111111')) >= 0 as calculou;
reset role;
select count(*) as cache from resultados_publicos_cache where certame_id = '11111111-1111-1111-1111-111111111111';
update tribunais set pagina_publica = false where sigla = 'TJSC';
select count(*) as cache_depois from resultados_publicos_cache;
\echo '--- anon lê o cache ou a auditoria direto (devem vir 0 / sem permissão)'
set role anon;
select count(*) from resultados_publicos_cache;
select count(*) from auditoria;
reset role;

\echo '=== 031 · CONSISTÊNCIA, FEEDBACK, perfil_ativo, EXCLUSÃO PROTEGIDA'
-- D3: eixo do critério segue o do requisito; porte do tribunal segue a edição mais recente; e-mail do perfil segue o Auth
insert into eixos (id, certame_id, nome, ordem) values ('22222222-2222-2222-2222-222222222223','11111111-1111-1111-1111-111111111111','Produtividade',2);
insert into requisitos (id, certame_id, eixo_id, codigo, titulo) values ('66666666-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','2099.GOV.01.I','Req teste');
insert into criterios (id, certame_id, requisito_id, eixo_id, codigo, titulo) values ('33333333-3333-3333-3333-333333333335','11111111-1111-1111-1111-111111111111','66666666-0000-0000-0000-000000000001','22222222-2222-2222-2222-222222222223','Art. 3','Teste C');
\echo '--- critério com eixo diferente do requisito: o banco corrige (esperado: Governança); requisito muda de eixo e o item acompanha (Produtividade)'
select e.nome from criterios k join eixos e on e.id = k.eixo_id where k.id = '33333333-3333-3333-3333-333333333335';
update requisitos set eixo_id = '22222222-2222-2222-2222-222222222223' where id = '66666666-0000-0000-0000-000000000001';
select e.nome from criterios k join eixos e on e.id = k.eixo_id where k.id = '33333333-3333-3333-3333-333333333335';
\echo '--- porte da edição mais recente vira o porte do tribunal (esperado: pequeno)'
insert into tribunal_portes (certame_id, tribunal_id, porte) values ('11111111-1111-1111-1111-111111111111', (select id from tribunais where sigla='TJSC'), 'pequeno')
  on conflict (certame_id, tribunal_id) do update set porte = excluded.porte;
select porte from tribunais where sigla = 'TJSC';
\echo '--- troca de e-mail no Auth chega ao perfil (esperado: novo@tjsc.jus.br)'
update auth.users set email = 'novo@tjsc.jus.br' where id = 'cccccccc-0000-0000-0000-000000000001';
select email from perfis where id = 'cccccccc-0000-0000-0000-000000000001';

-- D7: perfil_ativo com papel_t, troca de perfil do admin continua funcionando
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
select admin_definir_perfil('aaaaaaaa-0000-0000-0000-000000000001', 'admin', (select id from tribunais where sigla='TJSC'), 'ativo');
\echo '--- admin passa a ver como gestor e volta (esperado: gestor/t, admin/f)'
select usar_perfil('gestor');
select perfil_ativo, atuando_como_gestor from perfis where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select usar_perfil('admin');
select perfil_ativo, atuando_como_gestor from perfis where id = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo '--- admin exclui critério com medições (deve falhar: inativar em vez de excluir)'
delete from criterios where id = '33333333-3333-3333-3333-333333333333';
\echo '--- admin exclui critério sem uso (passa)'
delete from criterios where id = '33333333-3333-3333-3333-333333333335';
\echo '--- admin exclui o tribunal com dados (deve falhar)'
delete from tribunais where sigla = 'TJSC';
reset role;

-- D5: feedback longo da medição do período chega inteiro à mensal
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, ciclo_id, pontuacao, expectativa_final, feedback)
values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333334', current_date, '55555555-0000-0000-0000-000000000001', 10, 20, repeat('x', 500));
reset role;
\echo '--- feedback de 500 caracteres na mensal (esperado: 500)'
select length(feedback) from medicoes where criterio_id = '33333333-3333-3333-3333-333333333334' and competencia = date_trunc('month', current_date)::date;

\echo '=== 033 · REGRAS DE DATA DA MEDIÇÃO (dia fixo ou dia da semana, mensal ou quinzenal)'
\echo '--- datas por regra (esperado: último dia → 2027-01-31 2027-02-28 2027-03-31 2027-04-30; dia 30 em fev → 2027-02-28)'
select string_agg(d::text, ' ') from datas_medicao('dia_fixo', array[31], null, '2027-01-01', '2027-04-30') d;
select string_agg(d::text, ' ') from datas_medicao('dia_fixo', array[30], null, '2027-02-01', '2027-02-28') d;
\echo '--- 15 e último dia em fevereiro bissexto (esperado: 2028-02-15 2028-02-29)'
select string_agg(d::text, ' ') from datas_medicao('dia_fixo', array[15, 31], null, '2028-02-01', '2028-02-29') d;
\echo '--- 1ª quarta-feira (esperado: 2027-01-06 2027-02-03 2027-03-03); 1ª e 3ª quarta de jan/2027 (2027-01-06 2027-01-20)'
select string_agg(d::text, ' ') from datas_medicao('dia_semana', array[1], 3, '2027-01-01', '2027-03-31') d;
select string_agg(d::text, ' ') from datas_medicao('dia_semana', array[1, 3], 3, '2027-01-01', '2027-01-31') d;
\echo '--- última sexta-feira (esperado: 2027-01-29 2027-02-26 2027-03-26); 2ª e 4ª segunda de mar/2027 (2027-03-08 2027-03-22)'
select string_agg(d::text, ' ') from datas_medicao('dia_semana', array[5], 5, '2027-01-01', '2027-03-31') d;
select string_agg(d::text, ' ') from datas_medicao('dia_semana', array[2, 4], 1, '2027-03-01', '2027-03-31') d;
\echo '--- só datas dentro do intervalo (esperado: 2027-02-03)'
select string_agg(d::text, ' ') from datas_medicao('dia_semana', array[1], 3, '2027-01-07', '2027-02-10') d;

-- certame futuro, para a geração não depender de hoje
insert into certames (id, ano, nome, data_inicio, data_fim, ativo) values ('11111111-1111-1111-1111-111111111198', 2098, 'Teste regras', '2098-01-01', '2098-06-30', false);
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- gestor: mensal na 1ª quarta-feira a partir de 10/01/2098 (esperado: 5 períodos)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'mensal', 3, '2098-01-10', 'dia_semana', null, array[1], 3);
select string_agg(data_referencia::text || '→' || fecha_em::text, ' ' order by data_referencia) from ciclos_medicao
 where certame_id = '11111111-1111-1111-1111-111111111198';
\echo '--- gestor: quinzenal na 3ª e 1ª segunda-feira, fora de ordem (esperado: 12 períodos, semanas {1,3}, todas segundas)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'quinzenal', 5, '2098-01-01', 'dia_semana', null, array[3, 1], 1);
select periodicidade, regra, dias, semanas, dia_semana, prazo_dias from medicao_config where certame_id = '11111111-1111-1111-1111-111111111198';
select count(*), bool_and(extract(dow from data_referencia) = 1), min(data_referencia), max(data_referencia) from ciclos_medicao
 where certame_id = '11111111-1111-1111-1111-111111111198';
\echo '--- gestor: quinzenal nos dias 10 e 25 (esperado: 12 períodos, de 2098-01-10 a 2098-06-25)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'quinzenal', 3, '2098-01-01', 'dia_fixo', array[25, 10]);
select count(*), min(data_referencia), max(data_referencia) from ciclos_medicao where certame_id = '11111111-1111-1111-1111-111111111198';
\echo '--- chamada antiga, sem regra (esperado: quinzenal 15 e último dia → {15,31}; mensal → dia do início {20})'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'quinzenal', 3, '2098-01-01');
select regra, dias, semanas, dia_semana from medicao_config where certame_id = '11111111-1111-1111-1111-111111111198';
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'mensal', 3, '2098-01-20');
select regra, dias, semanas, dia_semana from medicao_config where certame_id = '11111111-1111-1111-1111-111111111198';
\echo '--- quinzenal nos dias 15 e 18 (deve falhar: 7 dias de distância)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'quinzenal', 3, '2098-01-01', 'dia_fixo', array[15, 18]);
\echo '--- quinzenal na 4ª e na última quarta (deve falhar: podem coincidir)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'quinzenal', 3, '2098-01-01', 'dia_semana', null, array[4, 5], 3);
\echo '--- quinzenal com a mesma semana duas vezes (deve falhar)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'quinzenal', 3, '2098-01-01', 'dia_semana', null, array[2, 2], 3);
\echo '--- mensal por dia da semana sem o dia (deve falhar)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'mensal', 3, '2098-01-01', 'dia_semana', null, array[1]);
\echo '--- mensal com dois dias (deve falhar)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'mensal', 3, '2098-01-01', 'dia_fixo', array[5, 20]);
\echo '--- prazo de 20 dias (deve falhar)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'mensal', 20, '2098-01-01', 'dia_fixo', array[5]);
\echo '--- configuração mantida depois das falhas (esperado: mensal dia_fixo {20})'
select periodicidade, regra, dias from medicao_config where certame_id = '11111111-1111-1111-1111-111111111198';
reset role;
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário de unidade configura a medição (deve falhar)'
select configurar_medicao('11111111-1111-1111-1111-111111111198', (select id from tribunais where sigla='TJSC'), 'mensal', 3, '2098-01-01', 'dia_fixo', array[5]);
reset role;

\echo '=== 036 · CADASTRO ABERTO SÓ COM E-MAIL INSTITUCIONAL'
reset role; reset request.jwt.claim.sub; reset request.jwt.claims;
\echo '--- cadastro com e-mail de fora (deve falhar: só institucional)'
insert into auth.users (email, encrypted_password, raw_user_meta_data) values ('alguem@gmail.com', 'x', jsonb_build_object('nome','Fulano','tribunal_id',(select id from tribunais where sigla='TJSC')));
\echo '--- cadastro com e-mail .jus.br (passa, fica pendente)'
insert into auth.users (email, encrypted_password, raw_user_meta_data) values ('servidor@trf4.jus.br', 'x', jsonb_build_object('nome','Servidor TRF4','tribunal_id',(select id from tribunais where sigla='TRF4')));
select email, status from perfis where email = 'servidor@trf4.jus.br';
set role anon;
\echo '--- domínios: tribunal, só jus.br, maiúsculas, domínio parecido, outro (esperado: t, t, t, f, f)'
select email_institucional('a@tjsc.jus.br') as tribunal, email_institucional('a@jus.br') as jus, email_institucional('A@CNJ.JUS.BR') as maiusculas,
       email_institucional('a@fakejus.br') as parecido, email_institucional('a@gmail.com') as outro;
reset role;
insert into config_sistema values ('cadastro_dominios', 'jus.br, parceiro.org.br');
\echo '--- lista configurada com um domínio a mais (esperado: t, f)'
select email_institucional('a@parceiro.org.br') as parceiro, email_institucional('a@gmail.com') as outro;
delete from config_sistema where chave = 'cadastro_dominios';
-- convite para e-mail de fora continua possível (canal controlado pelo gestor)
insert into unidades (id, tribunal_id, nome, sigla) values ('44444444-0000-0000-0000-000000000003',(select id from tribunais where sigla='TJSC'),'Diretoria de Planejamento','DPL');
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
insert into convites (email, papel, tribunal_id, unidade_id) values ('consultor@gmail.com','usuario',(select id from tribunais where sigla='TJSC'),'44444444-0000-0000-0000-000000000003');
reset role; reset request.jwt.claim.sub;
insert into auth.users (id, email, raw_user_meta_data) values ('cccccccc-0000-0000-0000-000000000009','consultor@gmail.com','{"nome":"Consultor"}');
\echo '--- convidado com e-mail de fora (esperado: conta criada pelo convite, pendente até abrir o link)'
select email, status from perfis where id = 'cccccccc-0000-0000-0000-000000000009';

\echo '=== 038 · ENVIO DA MEDIÇÃO COM CRITÉRIO DE COLETA AUTOMÁTICA'
insert into criterios (id, certame_id, eixo_id, codigo, titulo) values ('33333333-3333-3333-3333-333333333336','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','Art. 6','Teste automático');
insert into criterio_ramos values ('33333333-3333-3333-3333-333333333336','estadual',40);
insert into acompanhamentos (tribunal_id, criterio_id, unidade_criterio_id, fonte)
values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333336','44444444-0000-0000-0000-000000000001','tribunal');
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- critério automático sem medição (deve falhar: falta expectativa e feedback, não a pontuação)'
select enviar_medicao_ciclo('55555555-0000-0000-0000-000000000001', (select id from tribunais where sigla='TJSC'), '44444444-0000-0000-0000-000000000001');
\echo '--- unidade registra só a expectativa, sem nota da coleta (deve falhar: falta o feedback)'
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, ciclo_id, expectativa_final)
values ((select id from tribunais where sigla='TJSC'),'33333333-3333-3333-3333-333333333336', current_date, '55555555-0000-0000-0000-000000000001', 30);
select enviar_medicao_ciclo('55555555-0000-0000-0000-000000000001', (select id from tribunais where sigla='TJSC'), '44444444-0000-0000-0000-000000000001');
\echo '--- com o feedback, envia mesmo sem a nota da coleta (esperado: t)'
update medicoes_quinzenais set feedback = 'aguardando a coleta' where criterio_id = '33333333-3333-3333-3333-333333333336';
select enviar_medicao_ciclo('55555555-0000-0000-0000-000000000001', (select id from tribunais where sigla='TJSC'), '44444444-0000-0000-0000-000000000001') is not null as enviado;
\echo '--- o critério volta a ser manual: a pontuação passa a ser exigida (deve falhar: falta pontuação)'
update acompanhamentos set fonte = null where criterio_id = '33333333-3333-3333-3333-333333333336';
select enviar_medicao_ciclo('55555555-0000-0000-0000-000000000001', (select id from tribunais where sigla='TJSC'), '44444444-0000-0000-0000-000000000001');
reset role;

\echo '=== 042 · PAINEL DO ADMINISTRADOR'
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- gestor pede o painel geral (deve falhar)'
select painel_admin('11111111-1111-1111-1111-111111111111') is not null as recebeu;
\echo '--- cálculo de todos os tribunais direto (deve falhar: sem permissão)'
select calcular_resultados('11111111-1111-1111-1111-111111111111', false) is not null as recebeu;
reset role; set role anon; reset request.jwt.claim.sub;
\echo '--- anônimo (deve falhar: sem permissão)'
select painel_admin('11111111-1111-1111-1111-111111111111') is not null as recebeu;
reset role;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo '--- admin: um item por tribunal ativo, seções presentes e nenhum e-mail na resposta (esperado: t, t, t)'
select jsonb_array_length(v -> 'tribunais') = (select count(*) from tribunais where ativo) as todos_os_tribunais,
       v ?& array['tribunais', 'requisitos', 'agenda', 'historico', 'sistema'] as secoes,
       position('@' in v::text) = 0 as sem_email
  from (select painel_admin('11111111-1111-1111-1111-111111111111') as v) x;
\echo '--- admin: TJSC no certame de teste (pessoas, unidades e itens acompanhados)'
select t -> 'pessoas' ->> 'gestores' as gestores, t -> 'pessoas' ->> 'usuarios' as pontos_focais,
       t -> 'unidades' ->> 'total' as unidades, t -> 'itens' ->> 'total' as itens, t -> 'itens' ->> 'com_unidade' as com_unidade
  from jsonb_array_elements(painel_admin('11111111-1111-1111-1111-111111111111') -> 'tribunais') t where t ->> 'sigla' = 'TJSC';
reset role;

\echo '=== 043 · REFERÊNCIAS DO JUSTIÇA EM NÚMEROS (leitura por tribunal)'
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- gestor SC: IPC-Jus do item 2027.PRO.10.I do TJSC (esperado: eff 85,5 / 79,2 / 72,8 / 100; eff1 81,6; eff2 78,8; só eff mede igual)'
select i ->> 'codigo' as indicador, (i ->> 'mede_igual')::boolean as mede_igual,
       (select string_agg(v ->> 'ano' || '=' || round((v ->> 'valor')::numeric, 1), ' ' order by (v ->> 'ano')::int desc)
          from jsonb_array_elements(i -> 'valores') v where (v ->> 'ano')::int >= 2020) as valores
  from jsonb_array_elements(referencias_jn((select id from criterios where codigo = '2027.PRO.10.I'), (select id from tribunais where sigla = 'TJSC')) -> 'indicadores') i;
\echo '--- a mesma série vale nas edições anteriores (esperado: 2019, 2023 e 2026 com 3 indicadores; base de 23/06/2026)'
select k.codigo, jsonb_array_length(x -> 'indicadores') as indicadores, x -> 'base' ->> 'data_base' as base
  from criterios k, referencias_jn(k.id, (select id from tribunais where sigla = 'TJSC')) x
 where k.codigo in ('2019.PRO.07.I', '2023.PRO.06.I', '2026.PRO.10.I') order by k.codigo;
\echo '--- gestor SC pede a série do TJSP: recebe os indicadores sem valores (esperado: 0 valores)'
select coalesce(sum(jsonb_array_length(i -> 'valores')), 0) as valores
  from jsonb_array_elements(referencias_jn((select id from criterios where codigo = '2027.PRO.10.I'), (select id from tribunais where sigla = 'TJSP')) -> 'indicadores') i;
\echo '--- gestor SC lê a tabela direto: só o próprio tribunal (esperado: 1 tribunal, TJSC)'
select count(distinct tribunal_id) as tribunais, min(t.sigla) as sigla from jn_series s join tribunais t on t.id = s.tribunal_id;
\echo '--- gestor SC grava valor na série (deve falhar: só o administrador)'
insert into jn_series (base_id, indicador, tribunal_id, ano, valor) values ('JN-2026-06-23', 'eff', (select id from tribunais where sigla = 'TJSC'), 2030, 1);
reset role;
set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000001';
\echo '--- usuário de unidade do TJSC: lê a série do próprio tribunal (esperado: t)'
select count(*) > 0 as le_proprio, count(*) filter (where t.sigla <> 'TJSC') = 0 as so_tjsc from jn_series s join tribunais t on t.id = s.tribunal_id;
reset role;
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
\echo '--- gestor SP: não vê o TJSC (esperado: 0)'
select count(*) as linhas_tjsc from jn_series where tribunal_id = (select id from tribunais where sigla = 'TJSC');
reset role; set role anon; reset request.jwt.claim.sub;
\echo '--- anônimo lê a série ou chama a função (devem falhar: sem permissão)'
select count(*) from jn_series;
select referencias_jn((select id from criterios limit 1), (select id from tribunais limit 1));
reset role;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo '--- admin: todos os tribunais do repo têm série (esperado: t)'
select count(distinct tribunal_id) = (select count(*) from tribunais) as todos from jn_series;
reset role;

-- 045 · e-mail ainda não confirmado (a tela de Usuários avisa o gestor)
update auth.users set email_confirmed_at = now() where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001');
set role authenticated; set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000001';
\echo '--- gestor SC: só perfis do TJSC sem e-mail confirmado (esperado: sem g1 e sem o TJSP)'
select p.email from emails_nao_confirmados() e join perfis p on p.id = e order by 1;
reset role;
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
\echo '--- admin: inclui o gestor SP (esperado: t)'
select 'bbbbbbbb-0000-0000-0000-000000000002'::uuid in (select emails_nao_confirmados()) as ve_sp;
reset role; set role anon; reset request.jwt.claim.sub;
\echo '--- anônimo chama a função (deve falhar: sem permissão)'
select emails_nao_confirmados();
reset role;
