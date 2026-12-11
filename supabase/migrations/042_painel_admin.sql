-- =====================================================================
-- 042 · Painel do Administrador
--
-- O painel do admin deixa de ser o de um tribunal (que passa à área "Visão dos Tribunais") e mostra o sistema como um todo:
-- adesão e uso, a medição do período escolhida por cada tribunal, a qualidade dos dados, os resultados do certame
-- (geral, por ramo, por porte e por tribunal), a série histórica dos resultados oficiais e a saúde do sistema.
--
-- 1. calcular_resultados(certame, somente_publicos): o cálculo da página pública (032) para todos os tribunais ativos
--    (somente_publicos = false, uso do admin) ou só para os que liberaram a página. calcular_resultados_publicos passa a
--    chamá-lo com true: mesmo resultado de antes (conferido pelo teste de equivalência app × banco).
-- 2. painel_admin(certame): todos os agregados do painel numa chamada. Só o administrador (is_admin, com a exigência de
--    verificação em duas etapas quando ligada). Não devolve e-mails nem textos de diagnóstico ou plano: só contagens,
--    datas e o nome de quem aguarda aprovação.
-- 3. Índice auditoria (em): atividade diária do sistema sem varrer a tabela.
-- =====================================================================

-- ---------- 1. Resultados de todos os tribunais (admin) ou só dos públicos ----------
create or replace function calcular_resultados(p_certame uuid, p_somente_publicos boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  with cert as (select * from certames where id = p_certame),
  trib as (select * from tribunais where ativo and (pagina_publica or not p_somente_publicos)),
  ofic as (
    select o.tribunal_id, r.eixo_id, sum(o.pontuacao_maxima) as maximo, sum(o.pontuacao) as atual
    from resultados_oficiais o join trib t on t.id = o.tribunal_id
    left join requisitos r on r.id = o.requisito_id
    where o.certame_id = p_certame group by o.tribunal_id, r.eixo_id),
  com_ofic as (select distinct tribunal_id from ofic),
  -- máximo do item no tribunal: exceção por tribunal prevalece sobre o ramo (= max_criterio_tribunal, em junção)
  crit as (
    select t.id as tribunal_id, k.id, k.eixo_id, coalesce(k.requisito_id, k.id) as grupo, r.teto,
           case when ct.criterio_id is not null then ct.pontuacao_maxima else cr.pontuacao_maxima end as maximo
    from trib t cross join criterios k
    left join requisitos r on r.id = k.requisito_id
    left join criterio_tribunais ct on ct.criterio_id = k.id and ct.tribunal_id = t.id
    left join criterio_ramos cr on cr.criterio_id = k.id and cr.ramo = t.ramo
    where k.certame_id = p_certame and k.subpremio_id is null and k.ativo
      and t.id not in (select tribunal_id from com_ofic)),
  aplic as materialized (
    select c.* from crit c
    where c.maximo is not null
      and not exists (select 1 from acompanhamentos a where a.tribunal_id = c.tribunal_id
                      and a.criterio_id = c.id and a.situacao = 'nao_se_aplica')),
  ult as (
    select distinct on (m.tribunal_id, m.criterio_id) m.tribunal_id, m.criterio_id, m.pontuacao, m.expectativa_final
    from medicoes m join aplic c on c.id = m.criterio_id and c.tribunal_id = m.tribunal_id
    order by m.tribunal_id, m.criterio_id, m.competencia desc),
  grupos_med as (
    select c.tribunal_id, c.eixo_id, c.grupo,
           least(sum(c.maximo), coalesce(max(c.teto), sum(c.maximo))) as maximo,
           least(sum(coalesce(u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as atual,
           least(sum(coalesce(u.expectativa_final, u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as expectativa
    from aplic c left join ult u on u.tribunal_id = c.tribunal_id and u.criterio_id = c.id
    group by c.tribunal_id, c.eixo_id, c.grupo),
  grupos as materialized (
    select tribunal_id, eixo_id, maximo, atual, expectativa from grupos_med
    union all
    select tribunal_id, eixo_id, maximo, atual, atual from ofic),
  meses as (
    select generate_series(date_trunc('month', c.data_inicio), date_trunc('month', least(c.data_fim, current_date)), interval '1 month')::date as mes
    from cert c),
  -- série mensal: cada medição vale do seu mês até a medição seguinte (= a última medição até o mês)
  teto_grupo as (select tribunal_id, grupo, coalesce(max(teto), sum(maximo)) as teto from aplic group by tribunal_id, grupo),
  vigencia as (
    select m.tribunal_id, c.grupo, m.competencia, m.pontuacao,
           lead(m.competencia) over (partition by m.tribunal_id, m.criterio_id order by m.competencia) as proxima
    from medicoes m join aplic c on c.tribunal_id = m.tribunal_id and c.id = m.criterio_id),
  soma_grupo as (
    select v.tribunal_id, ms.mes, v.grupo, sum(v.pontuacao) as soma
    from vigencia v join meses ms on ms.mes >= v.competencia and (v.proxima is null or ms.mes < v.proxima)
    group by v.tribunal_id, ms.mes, v.grupo),
  serie as (
    select tm.tribunal_id, tm.mes, coalesce(sum(least(s.soma, tg.teto)), 0) as atual
    from (select distinct a.tribunal_id, ms.mes from aplic a cross join meses ms) tm
    left join soma_grupo s on s.tribunal_id = tm.tribunal_id and s.mes = tm.mes
    left join teto_grupo tg on tg.tribunal_id = s.tribunal_id and tg.grupo = s.grupo
    group by tm.tribunal_id, tm.mes
    union all
    select o.tribunal_id, date_trunc('month', c.data_fim)::date, sum(o.atual)
    from ofic o cross join cert c group by o.tribunal_id, c.data_fim),
  tot as (select tribunal_id, sum(maximo) as maximo, sum(atual) as atual, sum(expectativa) as expectativa from grupos group by tribunal_id),
  eix as (
    select tribunal_id, jsonb_agg(jsonb_build_object('eixo_id', eixo_id, 'maximo', maximo, 'atual', atual, 'expectativa', expectativa) order by eixo_id) as eixos
    from (select tribunal_id, eixo_id, sum(maximo) maximo, sum(atual) atual, sum(expectativa) expectativa from grupos group by tribunal_id, eixo_id) e
    group by tribunal_id),
  ser as (select tribunal_id, jsonb_agg(jsonb_build_object('mes', mes, 'atual', atual) order by mes) as serie from serie group by tribunal_id)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'sigla', t.sigla, 'nome', t.nome, 'ramo', t.ramo, 'uf', t.uf,
      'porte', coalesce(tp.porte, t.porte),
      'final', t.id in (select tribunal_id from com_ofic),
      'selo_id', sc.selo_id,
      'maximo', coalesce(tot.maximo, 0), 'atual', coalesce(tot.atual, 0), 'expectativa', coalesce(tot.expectativa, 0),
      'eixos', coalesce(eix.eixos, '[]'::jsonb),
      'serie', coalesce(ser.serie, '[]'::jsonb)
    ) order by t.sigla), '[]'::jsonb)
  from trib t
  left join tribunal_portes tp on tp.certame_id = p_certame and tp.tribunal_id = t.id
  left join selos_concedidos sc on sc.certame_id = p_certame and sc.tribunal_id = t.id
  left join tot on tot.tribunal_id = t.id
  left join eix on eix.tribunal_id = t.id
  left join ser on ser.tribunal_id = t.id
$$;

create or replace function calcular_resultados_publicos(p_certame uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select calcular_resultados(p_certame, true)
$$;

revoke execute on function calcular_resultados(uuid, boolean), calcular_resultados_publicos(uuid) from public, anon, authenticated;

-- ---------- 3. Atividade diária (auditoria) ----------
create index if not exists auditoria_em_idx on auditoria (em);

-- ---------- 2. Painel do Administrador ----------
-- Uma chamada com tudo o que o painel usa; o front agrupa por ramo e porte e calcula os índices.
--   tribunais  : um objeto por tribunal ativo (pessoas, unidades, itens, medições, regra de datas, períodos, envios,
--                integração, atividade e resultado do certame)
--   requisitos : desempenho por requisito somado por ramo e porte (resultado oficial ou última medição)
--   agenda     : datas de medição dos próximos 60 dias (e as ainda abertas) com os tribunais de cada uma
--   historico  : por certame, os selos, o porte dos tribunais na edição e o resultado oficial de cada tribunal
--   sistema    : usuários, aprovações pendentes, e-mails, integrações, relatórios e atividade diária
create or replace function painel_admin(p_certame uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_hoje date := hoje_br();
  v_cert certames;
  v_tribunais jsonb; v_requisitos jsonb; v_agenda jsonb; v_historico jsonb; v_sistema jsonb;
begin
  if not is_admin() then
    raise exception 'Apenas o administrador do sistema acessa o Painel do Administrador.' using errcode = '42501';
  end if;
  select * into v_cert from certames where id = p_certame;
  if v_cert.id is null then raise exception 'Certame não encontrado.' using errcode = 'P0001'; end if;

  -- ---------- por tribunal ----------
  with trib as (
    select t.id, t.sigla, t.nome, t.ramo, t.uf, t.pagina_publica, coalesce(tp.porte, t.porte) as porte
      from tribunais t left join tribunal_portes tp on tp.certame_id = p_certame and tp.tribunal_id = t.id
     where t.ativo),
  pessoas as (
    select p.tribunal_id,
           count(*) filter (where p.status = 'ativo' and p.papel in ('gestor', 'admin')) as gestores,
           count(*) filter (where p.status = 'ativo' and p.papel = 'usuario') as usuarios,
           count(*) filter (where p.status = 'pendente') as pendentes,
           count(*) filter (where p.status = 'inativo') as inativos,
           max(a.ultimo) filter (where p.status = 'ativo') as ultimo_acesso,
           count(*) filter (where p.status = 'ativo' and a.ultimo >= now() - interval '30 days') as acessos_30d
      from perfis p
      -- last_sign_in_at existe no Supabase (o banco de teste não tem a coluna: lida pelo jsonb)
      left join lateral (select (to_jsonb(u) ->> 'last_sign_in_at')::timestamptz as ultimo from auth.users u where u.id = p.id) a on true
     where p.tribunal_id is not null
     group by p.tribunal_id),
  unid as (
    select u.tribunal_id, count(*) as unidades,
           count(*) filter (where exists (select 1 from perfis p where p.unidade_id = u.id and p.status = 'ativo')) as com_ponto_focal
      from unidades u group by u.tribunal_id),
  crit as (
    select t.id as tribunal_id, k.id as criterio_id, k.fonte as fonte_padrao,
           case when ct.criterio_id is not null then ct.pontuacao_maxima else cr.pontuacao_maxima end as maximo
      from trib t cross join criterios k
      left join criterio_tribunais ct on ct.criterio_id = k.id and ct.tribunal_id = t.id
      left join criterio_ramos cr on cr.criterio_id = k.id and cr.ramo = t.ramo
     where k.certame_id = p_certame and k.ativo),
  -- itens que o tribunal acompanha no certame: aplicáveis a ele e não marcados "não se aplica"
  itens as materialized (
    select c.tribunal_id, c.criterio_id, a.unidade_criterio_id, a.meta_pontuacao, a.situacao, a.validado_em,
           coalesce(a.fonte, c.fonte_padrao) as fonte,
           coalesce(trim(a.diagnostico), '') <> '' as tem_diagnostico,
           coalesce(trim(a.plano_acao), '') <> '' as tem_plano
      from crit c
      left join acompanhamentos a on a.tribunal_id = c.tribunal_id and a.criterio_id = c.criterio_id
     where c.maximo is not null and a.situacao is distinct from 'nao_se_aplica'),
  itens_tot as (
    select tribunal_id, count(*) as total,
           count(*) filter (where unidade_criterio_id is not null) as com_unidade,
           count(*) filter (where meta_pontuacao is not null) as com_meta,
           count(*) filter (where tem_diagnostico) as com_diagnostico,
           count(*) filter (where tem_plano) as com_plano,
           count(*) filter (where validado_em is not null) as validados,
           count(*) filter (where situacao is null or situacao = 'nao_iniciado') as nao_iniciados,
           count(*) filter (where situacao = 'em_andamento') as em_andamento,
           count(*) filter (where situacao = 'em_risco') as em_risco,
           count(*) filter (where situacao = 'concluido') as concluidos,
           count(*) filter (where fonte <> 'manual') as automaticos,
           count(distinct unidade_criterio_id) as unidades_com_itens
      from itens group by tribunal_id),
  nsa as (
    select a.tribunal_id, count(*) as nao_se_aplica
      from acompanhamentos a join criterios k on k.id = a.criterio_id and k.certame_id = p_certame and k.ativo
     where a.situacao = 'nao_se_aplica' group by a.tribunal_id),
  -- medição do período (quinzenal/mensal): registros completos = pontuação, expectativa e feedback
  med_q as (
    select q.tribunal_id, count(*) as registros,
           count(*) filter (where q.pontuacao is not null and q.expectativa_final is not null and coalesce(trim(q.feedback), '') <> '') as completos,
           count(*) filter (where q.ajuste_manual) as ajustes_manuais,
           max(q.updated_at) as ultimo_registro
      from medicoes_quinzenais q join itens i on i.tribunal_id = q.tribunal_id and i.criterio_id = q.criterio_id
     group by q.tribunal_id),
  -- base do painel (a medição do período é copiada para cá): itens com alguma medição no certame
  med_m as (
    select m.tribunal_id, count(distinct m.criterio_id) as itens_medidos
      from medicoes m join itens i on i.tribunal_id = m.tribunal_id and i.criterio_id = m.criterio_id
     group by m.tribunal_id),
  ciclos as (
    select c.tribunal_id, count(*) as total,
           count(*) filter (where c.fecha_em < v_hoje) as encerrados,
           count(*) filter (where c.abre_em <= v_hoje and c.fecha_em >= v_hoje) as abertos,
           min(c.data_referencia) filter (where c.abre_em > v_hoje) as proxima,
           max(c.data_referencia) filter (where c.fecha_em < v_hoje) as ultima_encerrada
      from ciclos_medicao c where c.certame_id = p_certame group by c.tribunal_id),
  envios as (
    select c.tribunal_id, count(*) as enviados,
           count(*) filter (where (e.enviado_em at time zone 'America/Sao_Paulo')::date <= c.fecha_em) as no_prazo
      from ciclos_medicao c join ciclo_envios e on e.ciclo_id = c.id and e.tribunal_id = c.tribunal_id
     where c.certame_id = p_certame and c.fecha_em < v_hoje group by c.tribunal_id),
  reab as (
    select c.tribunal_id, count(*) as reaberturas
      from ciclos_medicao c join ciclo_reaberturas r on r.ciclo_id = c.id and r.tribunal_id = c.tribunal_id
     where c.certame_id = p_certame group by c.tribunal_id),
  integ as (
    select i.tribunal_id, i.coleta_ativa, i.envio_token_hash is not null as token_envio,
           i.ultima_execucao_em, i.ultima_execucao_status,
           (select count(*) from integracao_execucoes x where x.integracao_id = i.id and x.status = 'erro'
               and x.criado_em >= now() - interval '30 days') as erros_30d
      from integracoes_tribunal i),
  res as (select r as dados from jsonb_array_elements(calcular_resultados(p_certame, false)) r)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'sigla', t.sigla, 'nome', t.nome, 'ramo', t.ramo, 'uf', t.uf, 'porte', t.porte, 'pagina_publica', t.pagina_publica,
      'pessoas', jsonb_build_object('gestores', coalesce(p.gestores, 0), 'usuarios', coalesce(p.usuarios, 0),
                   'pendentes', coalesce(p.pendentes, 0), 'inativos', coalesce(p.inativos, 0),
                   'ultimo_acesso', p.ultimo_acesso, 'acessos_30d', coalesce(p.acessos_30d, 0)),
      'unidades', jsonb_build_object('total', coalesce(u.unidades, 0), 'com_ponto_focal', coalesce(u.com_ponto_focal, 0),
                    'com_itens', coalesce(it.unidades_com_itens, 0)),
      'itens', jsonb_build_object('total', coalesce(it.total, 0), 'com_unidade', coalesce(it.com_unidade, 0),
                 'com_meta', coalesce(it.com_meta, 0), 'com_diagnostico', coalesce(it.com_diagnostico, 0),
                 'com_plano', coalesce(it.com_plano, 0), 'validados', coalesce(it.validados, 0),
                 'nao_iniciados', coalesce(it.nao_iniciados, 0), 'em_andamento', coalesce(it.em_andamento, 0),
                 'em_risco', coalesce(it.em_risco, 0), 'concluidos', coalesce(it.concluidos, 0),
                 'automaticos', coalesce(it.automaticos, 0), 'nao_se_aplica', coalesce(n.nao_se_aplica, 0),
                 'com_medicao', coalesce(mm.itens_medidos, 0)),
      'medicoes', jsonb_build_object('registros', coalesce(q.registros, 0), 'completos', coalesce(q.completos, 0),
                    'ajustes_manuais', coalesce(q.ajustes_manuais, 0), 'ultimo_registro', q.ultimo_registro),
      'config', (select jsonb_build_object('periodicidade', mc.periodicidade, 'prazo_dias', mc.prazo_dias, 'inicio', mc.inicio,
                          'regra', mc.regra, 'dias', mc.dias, 'semanas', mc.semanas, 'dia_semana', mc.dia_semana,
                          'atualizado_em', mc.atualizado_em)
                   from medicao_config mc where mc.certame_id = p_certame and mc.tribunal_id = t.id),
      'ciclos', jsonb_build_object('total', coalesce(c.total, 0), 'encerrados', coalesce(c.encerrados, 0),
                  'abertos', coalesce(c.abertos, 0), 'proxima', c.proxima, 'ultima_encerrada', c.ultima_encerrada,
                  'enviados', coalesce(e.enviados, 0), 'no_prazo', coalesce(e.no_prazo, 0), 'reaberturas', coalesce(r.reaberturas, 0)),
      'integracao', case when ig.tribunal_id is null then null else jsonb_build_object('coleta_ativa', ig.coleta_ativa,
                      'token_envio', ig.token_envio, 'ultima_execucao_em', ig.ultima_execucao_em,
                      'ultima_execucao_status', ig.ultima_execucao_status, 'erros_30d', ig.erros_30d) end,
      'atividade', jsonb_build_object(
                     'alteracoes_30d', (select count(*) from auditoria au where au.tribunal_id = t.id and au.usuario_id is not null
                                          and au.em >= now() - interval '30 days'),
                     'ultima_alteracao', (select max(au.em) from auditoria au where au.tribunal_id = t.id and au.usuario_id is not null)),
      'relatorio', exists (select 1 from relatorios_premio rp where rp.certame_id = p_certame and rp.tribunal_id = t.id),
      'resultado', (select x.dados - 'id' - 'sigla' - 'nome' - 'ramo' - 'uf' - 'porte' - 'serie' from res x where (x.dados ->> 'id')::uuid = t.id)
    ) order by t.sigla), '[]'::jsonb)
    into v_tribunais
    from trib t
    left join pessoas p on p.tribunal_id = t.id
    left join unid u on u.tribunal_id = t.id
    left join itens_tot it on it.tribunal_id = t.id
    left join nsa n on n.tribunal_id = t.id
    left join med_q q on q.tribunal_id = t.id
    left join med_m mm on mm.tribunal_id = t.id
    left join ciclos c on c.tribunal_id = t.id
    left join envios e on e.tribunal_id = t.id
    left join reab r on r.tribunal_id = t.id
    left join integ ig on ig.tribunal_id = t.id;

  -- ---------- desempenho por requisito (somado por ramo e porte) ----------
  -- Com resultado oficial: linhas da ficha (tipo critério). Sem ele: última medição de cada item, limitada ao teto do requisito.
  with trib as (
    select t.id, t.ramo, coalesce(tp.porte, t.porte) as porte
      from tribunais t left join tribunal_portes tp on tp.certame_id = p_certame and tp.tribunal_id = t.id
     where t.ativo),
  com_ofic as (select distinct o.tribunal_id from resultados_oficiais o where o.certame_id = p_certame),
  ofic as (
    select o.tribunal_id, o.requisito_id, sum(o.pontuacao) as atual, sum(o.pontuacao_maxima) as maximo
      from resultados_oficiais o join trib t on t.id = o.tribunal_id
     where o.certame_id = p_certame and o.tipo = 'criterio' and o.requisito_id is not null
     group by o.tribunal_id, o.requisito_id),
  crit as (
    select t.id as tribunal_id, k.id, k.requisito_id, r.teto,
           case when ct.criterio_id is not null then ct.pontuacao_maxima else cr.pontuacao_maxima end as maximo
      from trib t cross join criterios k
      join requisitos r on r.id = k.requisito_id
      left join criterio_tribunais ct on ct.criterio_id = k.id and ct.tribunal_id = t.id
      left join criterio_ramos cr on cr.criterio_id = k.id and cr.ramo = t.ramo
     where k.certame_id = p_certame and k.ativo and k.subpremio_id is null
       and t.id not in (select tribunal_id from com_ofic)),
  aplic as materialized (
    select c.* from crit c
     where c.maximo is not null
       and not exists (select 1 from acompanhamentos a where a.tribunal_id = c.tribunal_id and a.criterio_id = c.id
                          and a.situacao = 'nao_se_aplica')),
  ult as (
    select distinct on (m.tribunal_id, m.criterio_id) m.tribunal_id, m.criterio_id, m.pontuacao, m.expectativa_final
      from medicoes m join aplic c on c.id = m.criterio_id and c.tribunal_id = m.tribunal_id
     order by m.tribunal_id, m.criterio_id, m.competencia desc),
  med as (
    select c.tribunal_id, c.requisito_id,
           least(sum(c.maximo), coalesce(max(c.teto), sum(c.maximo))) as maximo,
           least(sum(coalesce(u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as atual,
           least(sum(coalesce(u.expectativa_final, u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as expectativa,
           count(u.criterio_id) > 0 as com_dado
      from aplic c left join ult u on u.tribunal_id = c.tribunal_id and u.criterio_id = c.id
     group by c.tribunal_id, c.requisito_id),
  tr as (
    select tribunal_id, requisito_id, atual, atual as expectativa, maximo, true as com_dado, true as oficial from ofic
    union all
    select tribunal_id, requisito_id, atual, expectativa, maximo, com_dado, false from med)
  select coalesce(jsonb_agg(jsonb_build_object(
      'requisito_id', x.requisito_id, 'ramo', x.ramo, 'porte', x.porte, 'tribunais', x.tribunais, 'com_dado', x.com_dado,
      'oficiais', x.oficiais, 'atual', x.atual, 'expectativa', x.expectativa, 'maximo', x.maximo,
      'cheios', x.cheios, 'zerados', x.zerados)), '[]'::jsonb)
    into v_requisitos
    from (select tr.requisito_id, t.ramo, t.porte, count(*) as tribunais,
                 count(*) filter (where tr.com_dado) as com_dado,
                 count(*) filter (where tr.oficial) as oficiais,
                 coalesce(sum(tr.atual) filter (where tr.com_dado), 0) as atual,
                 coalesce(sum(tr.expectativa) filter (where tr.com_dado), 0) as expectativa,
                 coalesce(sum(tr.maximo) filter (where tr.com_dado), 0) as maximo,
                 count(*) filter (where tr.com_dado and tr.atual >= tr.maximo) as cheios,
                 count(*) filter (where tr.com_dado and tr.atual <= 0) as zerados
            from tr join trib t on t.id = tr.tribunal_id
           where tr.maximo > 0
           group by tr.requisito_id, t.ramo, t.porte) x;

  -- ---------- agenda das medições: abertas hoje e as dos próximos 60 dias ----------
  select coalesce(jsonb_agg(jsonb_build_object('data', d.data_referencia, 'abre_em', d.abre_em, 'fecha_em', d.fecha_em,
                                               'tribunais', d.tribunais) order by d.data_referencia), '[]'::jsonb)
    into v_agenda
    from (select c.data_referencia, min(c.abre_em) as abre_em, max(c.fecha_em) as fecha_em,
                 jsonb_agg(c.tribunal_id order by t.sigla) as tribunais
            from ciclos_medicao c join tribunais t on t.id = c.tribunal_id and t.ativo
           where c.certame_id = p_certame and c.fecha_em >= v_hoje and c.data_referencia <= v_hoje + 60
           group by c.data_referencia) d;

  -- ---------- série histórica: resultado oficial de cada tribunal em cada certame ----------
  -- percentual do selo concedido (com penalidades e pontos extras); sem apuração, a soma da ficha oficial.
  -- Formato compacto (são ~90 tribunais × todas as edições): por certame, {t: tribunal, p: percentual, s: selo, c: colocação, n: concorrentes}
  with ofic as (
    select o.certame_id, o.tribunal_id, sum(o.pontuacao) as pontos, sum(o.pontuacao_maxima) as maximo
      from resultados_oficiais o group by o.certame_id, o.tribunal_id),
  base as (
    select coalesce(sc.certame_id, o.certame_id) as certame_id, coalesce(sc.tribunal_id, o.tribunal_id) as tribunal_id,
           coalesce(sc.percentual, round(100 * o.pontos / nullif(o.maximo, 0), 2)) as percentual,
           sc.selo_id, sc.colocacao, sc.concorrentes
      from selos_concedidos sc full join ofic o on o.certame_id = sc.certame_id and o.tribunal_id = sc.tribunal_id)
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'ano', c.ano, 'nome', c.nome, 'ativo', c.ativo,
      'selos', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'ordem', s.ordem) order by s.ordem), '[]'::jsonb)
                  from selos s where s.certame_id = c.id),
      'portes', (select coalesce(jsonb_object_agg(tp.tribunal_id, tp.porte), '{}'::jsonb) from tribunal_portes tp where tp.certame_id = c.id),
      'resultados', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('t', b.tribunal_id, 'p', b.percentual, 's', b.selo_id,
                                                                                   'c', b.colocacao, 'n', b.concorrentes))), '[]'::jsonb)
                       from base b join tribunais t on t.id = b.tribunal_id where b.certame_id = c.id and b.percentual is not null)
    ) order by c.ano), '[]'::jsonb)
    into v_historico from certames c;

  -- ---------- sistema ----------
  select jsonb_build_object(
      'hoje', v_hoje,
      'usuarios', (select jsonb_build_object(
                      'admins', count(*) filter (where papel = 'admin' and status = 'ativo'),
                      'gestores', count(*) filter (where papel = 'gestor' and status = 'ativo'),
                      'usuarios', count(*) filter (where papel = 'usuario' and status = 'ativo'),
                      'pendentes', count(*) filter (where status = 'pendente'),
                      'inativos', count(*) filter (where status = 'inativo'),
                      'novos_30d', count(*) filter (where created_at >= now() - interval '30 days'))
                     from perfis),
      'acessos', (select jsonb_build_object(
                     'd7', count(*) filter (where (to_jsonb(u) ->> 'last_sign_in_at')::timestamptz >= now() - interval '7 days'),
                     'd30', count(*) filter (where (to_jsonb(u) ->> 'last_sign_in_at')::timestamptz >= now() - interval '30 days'))
                    from perfis p join auth.users u on u.id = p.id where p.status = 'ativo'),
      -- quem aguarda aprovação: o admin aprova os gestores; os pontos focais são aprovados pelo gestor do tribunal
      'pendentes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'papel', x.papel,
                                                                 'tribunal_id', x.tribunal_id, 'desde', x.created_at) order by x.created_at), '[]'::jsonb)
                      from (select * from perfis where status = 'pendente' order by created_at limit 100) x),
      'emails', (select jsonb_build_object(
                    'enviados_30d', count(*) filter (where enviado_em >= now() - interval '30 days'),
                    'na_fila', count(*) filter (where enviado_em is null and tentativas < 5),
                    'atrasados', count(*) filter (where enviado_em is null and tentativas < 5 and criado_em < now() - interval '2 hours'),
                    'falhas', count(*) filter (where enviado_em is null and tentativas >= 5),
                    'ultimo_envio', max(enviado_em))
                   from emails_fila),
      'integracoes', (select jsonb_build_object(
                         'configuradas', count(*), 'coleta_ativa', count(*) filter (where coleta_ativa),
                         'token_envio', count(*) filter (where envio_token_hash is not null),
                         'com_erro', count(*) filter (where ultima_execucao_status = 'erro'))
                        from integracoes_tribunal),
      'mfa_admin', mfa_admin_exigido(),
      'relatorios', (select count(*) from relatorios_premio where certame_id = p_certame),
      'atividade', (select coalesce(jsonb_agg(jsonb_build_object('dia', a.dia, 'alteracoes', a.alteracoes, 'tribunais', a.tribunais,
                                                                 'pessoas', a.pessoas) order by a.dia), '[]'::jsonb)
                      from (select (em at time zone 'America/Sao_Paulo')::date as dia, count(*) as alteracoes,
                                   count(distinct tribunal_id) as tribunais, count(distinct usuario_id) as pessoas
                              from auditoria
                             where em >= now() - interval '90 days' and usuario_id is not null
                             group by 1) a))
    into v_sistema;

  return jsonb_build_object('certame_id', p_certame, 'gerado_em', now(), 'tribunais', v_tribunais, 'requisitos', v_requisitos,
                            'agenda', v_agenda, 'historico', v_historico, 'sistema', v_sistema);
end $$;

revoke execute on function painel_admin(uuid) from public, anon;
grant execute on function painel_admin(uuid) to authenticated;
