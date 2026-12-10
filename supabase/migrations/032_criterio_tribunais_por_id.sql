-- =====================================================================
-- 032 · D2 da análise de 12/2026: exceções por tribunal (criterio_tribunais) ligadas pelo id do tribunal
--
-- A tabela era a única com chave estrangeira pela sigla (texto, com on update cascade). Passa a usar tribunal_id, como
-- as demais: a chave primária vira (criterio_id, tribunal_id) e tribunal_sigla sai. As três funções que liam a sigla
-- (max_criterio_tribunal, calcular_resultados_publicos e copiar_certame) passam a usar o id.
-- Front: o cálculo aceita os dois formatos (id e, durante a transição, sigla), então pode ser publicado antes desta migração.
-- Scripts de seed (gerar-seed-edicao.py, gerar-sync-itens.py, gerar-sync-metas.py) geram SQL para o banco depois desta migração.
-- =====================================================================

alter table criterio_tribunais add column if not exists tribunal_id uuid;
update criterio_tribunais ct set tribunal_id = t.id from tribunais t where t.sigla = ct.tribunal_sigla and ct.tribunal_id is null;
do $$ begin
  if exists (select 1 from criterio_tribunais where tribunal_id is null) then
    raise exception 'Há exceções de critério com sigla de tribunal sem cadastro: corrija antes de aplicar a 032.';
  end if;
end $$;
alter table criterio_tribunais alter column tribunal_id set not null;
alter table criterio_tribunais drop constraint if exists criterio_tribunais_pkey;
alter table criterio_tribunais add constraint criterio_tribunais_pkey primary key (criterio_id, tribunal_id);
alter table criterio_tribunais drop constraint if exists criterio_tribunais_tribunal_id_fkey;
alter table criterio_tribunais add constraint criterio_tribunais_tribunal_id_fkey foreign key (tribunal_id) references tribunais (id) on delete cascade;
create index if not exists criterio_tribunais_tribunal_idx on criterio_tribunais (tribunal_id);

-- ---------- Funções que liam a sigla ----------
-- Pontuação máxima do item para o tribunal: a exceção do tribunal prevalece sobre o ramo (null = não se aplica)
create or replace function max_criterio_tribunal(p_criterio uuid, p_tribunal uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case when ct.criterio_id is not null then ct.pontuacao_maxima else cr.pontuacao_maxima end
  from tribunais t
  left join criterio_tribunais ct on ct.criterio_id = p_criterio and ct.tribunal_id = t.id
  left join criterio_ramos cr on cr.criterio_id = p_criterio and cr.ramo = t.ramo
  where t.id = p_tribunal
$$;

create or replace function calcular_resultados_publicos(p_certame uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with cert as (select * from certames where id = p_certame),
  trib as (select * from tribunais where pagina_publica and ativo),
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

create or replace function copiar_certame(p_origem uuid, p_destino uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
declare n int; v_ano int; v_ano_origem int;
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if exists (select 1 from criterios where certame_id = p_destino) then
    raise exception 'O certame de destino já possui critérios.' using errcode = 'P0001';
  end if;
  select ano into v_ano from certames where id = p_destino;
  select ano into v_ano_origem from certames where id = p_origem;
  insert into eixos (certame_id, nome, descricao, ordem)
    select p_destino, nome, descricao, ordem from eixos where certame_id = p_origem on conflict do nothing;
  insert into selos (certame_id, nome, percentual_minimo, ordem)
    select p_destino, nome, percentual_minimo, ordem from selos where certame_id = p_origem on conflict do nothing;
  insert into selo_faixas (selo_id, ramo, porte, acima_de, colocacao, piso, dispositivo, escopo)
    select sd.id, f.ramo, f.porte, f.acima_de, f.colocacao, f.piso, f.dispositivo, f.escopo
    from selo_faixas f join selos so on so.id = f.selo_id and so.certame_id = p_origem
    join selos sd on sd.certame_id = p_destino and sd.nome = so.nome on conflict do nothing;
  insert into tribunal_portes (certame_id, tribunal_id, porte, fonte)
    select p_destino, tribunal_id, porte, 'Provisório: porte da edição ' || v_ano_origem || ' (atualizar pelo Justiça em Números indicado no regulamento)'
    from tribunal_portes where certame_id = p_origem on conflict do nothing;
  insert into subpremios (certame_id, nome, descricao, regras, url)
    select p_destino, nome, descricao, regras, url from subpremios where certame_id = p_origem on conflict do nothing;

  create temp table _mapr on commit drop as
    select r.id as old_id, gen_random_uuid() as new_id from requisitos r where r.certame_id = p_origem;
  insert into requisitos (id, certame_id, eixo_id, codigo, referencia, artigo, inciso, titulo, normas, tribunais_texto,
                          fonte_apuracao, anexo, pagina, teto, codigo_anterior, ordem)
    select m.new_id, p_destino, ed.id, regexp_replace(r.codigo, '^\d{4}\.', v_ano || '.'), r.referencia, r.artigo, r.inciso,
           r.titulo, r.normas, r.tribunais_texto, r.fonte_apuracao, r.anexo, r.pagina, r.teto, r.codigo, r.ordem
    from requisitos r join _mapr m on m.old_id = r.id
    left join eixos eo on eo.id = r.eixo_id
    left join eixos ed on ed.certame_id = p_destino and ed.nome = eo.nome;

  create temp table _map on commit drop as
    select k.id as old_id, gen_random_uuid() as new_id from criterios k where k.certame_id = p_origem;
  insert into criterios (id, certame_id, eixo_id, subpremio_id, requisito_id, codigo, codigo_anterior, referencia, item, apelido,
                         titulo, descricao, regras, comprovacao, periodo_texto, nota,
                         temporalidade, unidade_medida, preenchimento, ordem, ativo)
    select m.new_id, p_destino, ed.id, sd.id, mr.new_id,
           case when k.codigo ~ '^\d{4}\.' then regexp_replace(k.codigo, '^\d{4}\.', v_ano || '.') else k.codigo end,
           k.codigo, k.referencia, k.item, k.apelido, k.titulo, k.descricao, k.regras, k.comprovacao, k.periodo_texto, k.nota,
           k.temporalidade, k.unidade_medida, k.preenchimento, k.ordem, k.ativo
    from criterios k join _map m on m.old_id = k.id
    left join _mapr mr on mr.old_id = k.requisito_id
    left join eixos eo on eo.id = k.eixo_id
    left join eixos ed on ed.certame_id = p_destino and ed.nome = eo.nome
    left join subpremios so on so.id = k.subpremio_id
    left join subpremios sd on sd.certame_id = p_destino and sd.nome = so.nome;
  get diagnostics n = row_count;

  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros)
    select m.new_id, cr.ramo, cr.pontuacao_maxima, cr.parametros from criterio_ramos cr join _map m on m.old_id = cr.criterio_id;
  insert into criterio_tribunais (criterio_id, tribunal_id, pontuacao_maxima, motivo)
    select m.new_id, ct.tribunal_id, ct.pontuacao_maxima, ct.motivo from criterio_tribunais ct join _map m on m.old_id = ct.criterio_id;
  insert into criterio_indicadores (criterio_id, nome, unidade, tipo, sentido, casas_decimais, formula, fonte, observacao)
    select m.new_id, i.nome, i.unidade, i.tipo, i.sentido, i.casas_decimais, i.formula, i.fonte, i.observacao
    from criterio_indicadores i join _map m on m.old_id = i.criterio_id;
  insert into criterio_faixas (criterio_id, ramo, minimo, minimo_incluso, maximo, maximo_incluso, pontos, ordem)
    select m.new_id, f.ramo, f.minimo, f.minimo_incluso, f.maximo, f.maximo_incluso, f.pontos, f.ordem
    from criterio_faixas f join _map m on m.old_id = f.criterio_id;

  update subpremios sd set criterio_id = m.new_id
    from subpremios so join _map m on m.old_id = so.criterio_id
   where so.certame_id = p_origem and sd.certame_id = p_destino and sd.nome = so.nome;
  return n;
end $$;

alter table criterio_tribunais drop column if exists tribunal_sigla;
