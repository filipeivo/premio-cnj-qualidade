-- Fixture da equivalência app × banco (D10): um tribunal (variável sigla), certame 2027, todos os itens, situações e medições variadas
-- (determinísticas, pelo hash do código). Gera um JSON com a estrutura do certame (como getEstrutura), o painel do
-- gestor (RPC painel) e a linha do tribunal em resultados_publicos. Lido por src/lib/equivalencia.test.ts.
-- Uso (banco recém-migrado, sem outros dados de teste): psql -v sigla=TJSC -v saida=<arquivo.json> -f equivalencia.sql
\set QUIET 1
\set ON_ERROR_STOP 1
select id as cert from certames where ano = 2027 \gset
select id as trib from tribunais where sigla = :'sigla' \gset

insert into unidades (tribunal_id, nome, sigla) values (:'trib', 'Unidade de equivalência', 'EQV') on conflict do nothing;
insert into acompanhamentos (tribunal_id, criterio_id, unidade_criterio_id, situacao)
select :'trib', k.id, (select id from unidades where tribunal_id = :'trib' and sigla = 'EQV'),
       (case when abs(hashtext(k.codigo)) % 13 = 0 then 'nao_se_aplica' else 'em_andamento' end)::situacao_t
  from criterios k where k.certame_id = :'cert' and k.ativo and max_criterio_tribunal(k.id, :'trib') is not null
on conflict (tribunal_id, criterio_id) do update set situacao = excluded.situacao;
-- cerca de 60% dos meses com medição; um terço sem expectativa
insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final)
select :'trib', k.id, m::date,
       round((abs(hashtext(k.codigo || m::text)) % 1000) / 1000.0 * max_criterio_tribunal(k.id, :'trib'), 2),
       case when abs(hashtext(m::text || k.codigo)) % 3 = 0 then null
            else round((abs(hashtext('e' || k.codigo || m::text)) % 1000) / 1000.0 * max_criterio_tribunal(k.id, :'trib'), 2) end
  from criterios k cross join generate_series(date '2026-07-01', date '2027-06-01', interval '1 month') m
 where k.certame_id = :'cert' and k.ativo and max_criterio_tribunal(k.id, :'trib') is not null
   and abs(hashtext(k.codigo || 'm' || m::text)) % 10 < 6
on conflict do nothing;
update tribunais set pagina_publica = true where id = :'trib';

-- gestor do tribunal: o painel sai com as permissões reais
insert into auth.users (id, email, raw_user_meta_data) values ('eeeeeeee-0000-0000-0000-000000000001', 'eqv@teste.jus.br',
  jsonb_build_object('nome', 'Gestor EQV', 'papel', 'gestor', 'tribunal_id', :'trib')) on conflict do nothing;
update perfis set status = 'ativo' where id = 'eeeeeeee-0000-0000-0000-000000000001';

set role authenticated;
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000001';
\pset tuples_only on
\pset format unaligned
\o :saida
select jsonb_build_object(
  'tribunal', (select jsonb_build_object('id', id, 'ramo', ramo, 'sigla', sigla, 'porte', porte) from tribunais where id = :'trib'),
  'estrutura', jsonb_build_object(
    'certame', (select to_jsonb(c) from certames c where c.id = :'cert'),
    'eixos', (select coalesce(jsonb_agg(to_jsonb(e) order by e.ordem), '[]') from eixos e where e.certame_id = :'cert'),
    'selos', (select coalesce(jsonb_agg(to_jsonb(s) order by s.ordem), '[]') from selos s where s.certame_id = :'cert'),
    'selo_faixas', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from selo_faixas f join selos s on s.id = f.selo_id where s.certame_id = :'cert'),
    'subpremios', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from subpremios s where s.certame_id = :'cert'),
    'requisitos', (select coalesce(jsonb_agg(to_jsonb(r) order by r.ordem), '[]') from requisitos r where r.certame_id = :'cert'),
    'portes', (select coalesce(jsonb_agg(to_jsonb(tp)), '[]') from tribunal_portes tp where tp.certame_id = :'cert'),
    'criterios', (select jsonb_agg(to_jsonb(k) || jsonb_build_object(
        'criterio_ramos', coalesce((select jsonb_agg(to_jsonb(cr)) from criterio_ramos cr where cr.criterio_id = k.id), '[]'),
        'criterio_tribunais', coalesce((select jsonb_agg(to_jsonb(ct)) from criterio_tribunais ct where ct.criterio_id = k.id), '[]'),
        'criterio_indicadores', (select to_jsonb(i) from criterio_indicadores i where i.criterio_id = k.id),
        'criterio_faixas', coalesce((select jsonb_agg(to_jsonb(f)) from criterio_faixas f where f.criterio_id = k.id), '[]'))
      order by k.ordem, k.codigo) from criterios k where k.certame_id = :'cert')),
  'painel', painel(:'cert', :'trib'),
  'publico', (select x from jsonb_array_elements(resultados_publicos(:'cert')) x where x->>'sigla' = :'sigla'));
\o
reset role;
