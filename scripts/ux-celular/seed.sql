-- Dados de teste do layout no celular (scripts/ux-celular/rodar.sh): admin vinculado ao TJSC e à unidade DGE, para
-- alternar entre os perfis admin, gestor e Ponto Focal; 8 unidades com nomes longos; acompanhamentos e medições do
-- certame ativo; períodos de medição. Gatilhos desligados só durante a carga (session_replication_role).
set session_replication_role = replica;
-- usuários
insert into auth.users (id,email,raw_user_meta_data,email_confirmed_at) values
 ('aaaaaaaa-0000-0000-0000-000000000001','admin@teste.jus.br','{"nome":"Admin de Teste"}',now()),
 ('bbbbbbbb-0000-0000-0000-000000000001','gestor@teste.jus.br','{"nome":"Gestora de Teste"}',now()),
 ('cccccccc-0000-0000-0000-000000000001','pf1@teste.jus.br','{"nome":"Ponto Focal Um"}',now()),
 ('cccccccc-0000-0000-0000-000000000002','pf2@teste.jus.br','{"nome":"Ponto Focal Dois"}',now());
-- unidades do TJSC
insert into unidades (id, tribunal_id, nome, sigla, responsavel, email_responsavel)
select u.id::uuid, t.id, u.nome, u.sigla, u.resp, u.email from tribunais t,
 (values ('44444444-0000-0000-0000-000000000001','Diretoria de Gestão Estratégica e Governança Institucional','DGE','Ponto Focal Um','pf1@teste.jus.br'),
         ('44444444-0000-0000-0000-000000000002','Diretoria de Tecnologia da Informação','DTI','Ponto Focal Dois','pf2@teste.jus.br'),
         ('44444444-0000-0000-0000-000000000003','Corregedoria-Geral da Justiça','CGJ',null,null),
         ('44444444-0000-0000-0000-000000000004','Secretaria de Gestão de Pessoas','SGP',null,null),
         ('44444444-0000-0000-0000-000000000005','Núcleo Permanente de Métodos Consensuais de Solução de Conflitos','NUPEMEC',null,null),
         ('44444444-0000-0000-0000-000000000006','Assessoria de Comunicação Social','ASCOM',null,null),
         ('44444444-0000-0000-0000-000000000007','Secretaria de Orçamento e Finanças','SOF',null,null),
         ('44444444-0000-0000-0000-000000000008','Ouvidoria Judicial','OUV',null,null)) as u(id,nome,sigla,resp,email)
 where t.sigla='TJSC';
insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id, perfil_ativo)
select 'aaaaaaaa-0000-0000-0000-000000000001','Admin de Teste','admin@teste.jus.br','admin','ativo',id,'44444444-0000-0000-0000-000000000001','admin' from tribunais where sigla='TJSC';
insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id, perfil_ativo)
select 'bbbbbbbb-0000-0000-0000-000000000001','Gestora de Teste','gestor@teste.jus.br','gestor','ativo',id,null,'admin' from tribunais where sigla='TJSC';
insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id, perfil_ativo)
select 'cccccccc-0000-0000-0000-000000000001','Ponto Focal Um','pf1@teste.jus.br','usuario','ativo',id,'44444444-0000-0000-0000-000000000002','admin' from tribunais where sigla='TJSC';
insert into perfis (id, nome, email, papel, status, tribunal_id, unidade_id, perfil_ativo)
select 'cccccccc-0000-0000-0000-000000000002','Ponto Focal Dois','pf2@teste.jus.br','usuario','pendente',id,null,'admin' from tribunais where sigla='TJSC';
-- acompanhamentos do certame ativo
with c as (
  select k.id, k.ordem, row_number() over (order by k.ordem, k.codigo) rn, cr.pontuacao_maxima mx
  from criterios k join certames ce on ce.id=k.certame_id and ce.ativo
  join criterio_ramos cr on cr.criterio_id=k.id and cr.ramo='estadual')
insert into acompanhamentos (tribunal_id, criterio_id, unidade_criterio_id, meta_pontuacao, diagnostico, plano_acao, situacao)
select t.id, c.id, ('44444444-0000-0000-0000-00000000000' || (1 + c.rn % 8))::uuid, c.mx * 0.9,
  case when c.rn % 3 <> 0 then 'Diagnóstico: o tribunal atende parcialmente ao requisito; faltam evidências documentais e a publicação no portal.' end,
  case when c.rn % 2 = 0 then 'Plano: publicar o painel até março, revisar o normativo interno e validar com a Presidência.' end,
  (array['nao_iniciado','em_andamento','concluido','em_andamento'])[1 + c.rn % 4]::situacao_t
from c, tribunais t where t.sigla='TJSC';
-- medições mensais jul-nov/2026
with c as (
  select k.id, row_number() over (order by k.ordem, k.codigo) rn, cr.pontuacao_maxima mx
  from criterios k join certames ce on ce.id=k.certame_id and ce.ativo
  join criterio_ramos cr on cr.criterio_id=k.id and cr.ramo='estadual')
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final, feedback)
select t.id, c.id, m::date, round(c.mx * least(1, (0.3 + 0.12*extract(month from m)::int % 6 + (c.rn % 5)*0.08))::numeric, 2), c.mx*0.9,
  'Evolução conforme o plano; aguardando a publicação do relatório.'
from c, tribunais t, generate_series('2026-07-01'::date,'2026-11-01'::date,'1 month') m where t.sigla='TJSC';
-- configuração e ciclo aberto
insert into medicao_config (certame_id, tribunal_id, periodicidade, prazo_dias, inicio, regra, dias)
select ce.id, t.id, 'mensal', 10, '2026-07-01', 'dia_fixo', array[1] from certames ce, tribunais t where ce.ativo and t.sigla='TJSC';
insert into ciclos_medicao (certame_id, tribunal_id, data_referencia, abre_em, fecha_em)
select ce.id, t.id, d::date, d::date, (d + interval '10 days')::date from certames ce, tribunais t,
  generate_series('2026-08-01'::date,'2026-12-01'::date,'1 month') d where ce.ativo and t.sigla='TJSC';
set session_replication_role = origin;
