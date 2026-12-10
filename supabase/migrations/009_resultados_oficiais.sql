-- =====================================================================
-- 009 · Resultados finais oficiais (fichas avaliativas do CNJ)
--
-- resultados_oficiais        = uma linha por linha da ficha (requisito ou alínea, como publicado),
--                              com máximo considerado pelo CNJ, pontuação final e comentário.
-- resultados_oficiais_itens  = desdobramento por item do sistema, quando possível sem ambiguidade:
--                              'ficha'      → a linha da ficha corresponde a um único item;
--                              'comentario' → o comentário traz a pontuação de cada item e a soma confere;
--                              'inferencia' → pontuação 0 (todos os itens 0) ou máxima (todos no máximo).
-- O resultado final não é medição mensal: fica separado de "medicoes".
-- =====================================================================

create table if not exists resultados_oficiais (
  id                uuid primary key default gen_random_uuid(),
  certame_id        uuid not null references certames(id) on delete cascade,
  tribunal_id       uuid not null references tribunais(id) on delete cascade,
  requisito_id      uuid references requisitos(id) on delete set null,
  inciso            text not null,                 -- como na ficha: "Art. 9º, I", "Art. 9º, XXV, b"
  alinea            text not null default '-',     -- como na ficha: "-", "a)", "b.1)"
  descricao         text,
  ordem             int,
  pontuacao_maxima  numeric(8,2) not null check (pontuacao_maxima >= 0),
  pontuacao         numeric(8,2) not null check (pontuacao >= 0),
  comentario        text,
  criterios         uuid[] not null default '{}',  -- itens do sistema cobertos pela linha
  fonte             text,
  importado_em      timestamptz not null default now(),
  check (pontuacao <= pontuacao_maxima),
  unique (certame_id, tribunal_id, inciso, alinea)
);
create index if not exists resultados_oficiais_trib_idx on resultados_oficiais (tribunal_id, certame_id);
create index if not exists resultados_oficiais_req_idx on resultados_oficiais (requisito_id);

create table if not exists resultados_oficiais_itens (
  resultado_id      uuid not null references resultados_oficiais(id) on delete cascade,
  criterio_id       uuid not null references criterios(id) on delete cascade,
  pontuacao         numeric(8,2) not null check (pontuacao >= 0),
  pontuacao_maxima  numeric(8,2) not null check (pontuacao_maxima >= 0),
  origem            text not null check (origem in ('ficha', 'comentario', 'inferencia')),
  primary key (resultado_id, criterio_id)
);
create index if not exists resultados_oficiais_itens_crit_idx on resultados_oficiais_itens (criterio_id);

alter table resultados_oficiais       enable row level security;
alter table resultados_oficiais_itens enable row level security;
drop policy if exists resultados_oficiais_leitura on resultados_oficiais;
create policy resultados_oficiais_leitura on resultados_oficiais for select to authenticated using (is_membro(tribunal_id));
drop policy if exists resultados_oficiais_admin on resultados_oficiais;
create policy resultados_oficiais_admin on resultados_oficiais for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists resultados_oficiais_itens_leitura on resultados_oficiais_itens;
create policy resultados_oficiais_itens_leitura on resultados_oficiais_itens for select to authenticated
  using (exists (select 1 from resultados_oficiais r where r.id = resultado_id and is_membro(r.tribunal_id)));
drop policy if exists resultados_oficiais_itens_admin on resultados_oficiais_itens;
create policy resultados_oficiais_itens_admin on resultados_oficiais_itens for all to authenticated using (is_admin()) with check (is_admin());
revoke all on resultados_oficiais, resultados_oficiais_itens from anon;

-- Totais oficiais por tribunal e eixo (respeita a RLS de quem consulta)
create or replace view vw_resultados_oficiais_totais with (security_invoker = true) as
  select c.ano, o.certame_id, o.tribunal_id, t.sigla, t.ramo, e.nome as eixo, e.ordem as eixo_ordem,
         sum(o.pontuacao_maxima) as pontuacao_maxima, sum(o.pontuacao) as pontuacao,
         round(100 * sum(o.pontuacao) / nullif(sum(o.pontuacao_maxima), 0), 2) as percentual
  from resultados_oficiais o
  join certames c on c.id = o.certame_id
  join tribunais t on t.id = o.tribunal_id
  left join requisitos r on r.id = o.requisito_id
  left join eixos e on e.id = r.eixo_id
  group by c.ano, o.certame_id, o.tribunal_id, t.sigla, t.ramo, e.nome, e.ordem;
revoke all on vw_resultados_oficiais_totais from anon;
grant select on vw_resultados_oficiais_totais to authenticated;

-- ---------- Painel do tribunal: inclui o resultado oficial, quando houver ----------
create or replace function painel(p_certame uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_membro(p_tribunal) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'acompanhamentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', a.criterio_id, 'meta_pontuacao', a.meta_pontuacao, 'situacao', a.situacao,
        'unidade_criterio_id', a.unidade_criterio_id, 'unidade_informacao_id', a.unidade_informacao_id))
      from acompanhamentos a join criterios k on k.id = a.criterio_id
      where a.tribunal_id = p_tribunal and k.certame_id = p_certame), '[]'::jsonb),
    'medicoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', m.criterio_id, 'competencia', m.competencia,
        'pontuacao', m.pontuacao, 'expectativa_final', m.expectativa_final) order by m.competencia)
      from medicoes m join criterios k on k.id = m.criterio_id
      where m.tribunal_id = p_tribunal and k.certame_id = p_certame), '[]'::jsonb),
    'unidades', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome) order by u.sigla)
      from unidades u where u.tribunal_id = p_tribunal), '[]'::jsonb),
    'oficiais', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'requisito_id', o.requisito_id, 'inciso', o.inciso, 'alinea', o.alinea, 'descricao', o.descricao,
        'maximo', o.pontuacao_maxima, 'pontuacao', o.pontuacao, 'comentario', o.comentario, 'criterios', to_jsonb(o.criterios),
        'itens', coalesce((select jsonb_agg(jsonb_build_object('criterio_id', i.criterio_id, 'pontuacao', i.pontuacao,
                                                                'maximo', i.pontuacao_maxima, 'origem', i.origem))
                           from resultados_oficiais_itens i where i.resultado_id = o.id), '[]'::jsonb)
      ) order by o.ordem, o.inciso, o.alinea)
      from resultados_oficiais o where o.tribunal_id = p_tribunal and o.certame_id = p_certame), '[]'::jsonb)
  );
end $$;

-- ---------- Resultados públicos: usa o resultado oficial quando existir ----------
create or replace function resultados_publicos(p_certame uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with cert as (select * from certames where id = p_certame),
  trib as (select * from tribunais where pagina_publica and ativo),
  ofic as (
    select o.tribunal_id, r.eixo_id, sum(o.pontuacao_maxima) as maximo, sum(o.pontuacao) as atual
    from resultados_oficiais o join trib t on t.id = o.tribunal_id
    left join requisitos r on r.id = o.requisito_id
    where o.certame_id = p_certame group by o.tribunal_id, r.eixo_id),
  com_ofic as (select distinct tribunal_id from ofic),
  crit as (
    select t.id as tribunal_id, k.id, k.eixo_id, coalesce(k.requisito_id, k.id) as grupo, r.teto,
           max_criterio_tribunal(k.id, t.id) as maximo
    from trib t cross join criterios k
    left join requisitos r on r.id = k.requisito_id
    where k.certame_id = p_certame and k.subpremio_id is null and k.ativo
      and t.id not in (select tribunal_id from com_ofic)),
  aplic as (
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
  grupos as (
    select tribunal_id, eixo_id, maximo, atual, expectativa from grupos_med
    union all
    select tribunal_id, eixo_id, maximo, atual, atual from ofic),
  meses as (
    select generate_series(date_trunc('month', c.data_inicio), date_trunc('month', least(c.data_fim, current_date)), interval '1 month')::date as mes
    from cert c),
  serie as (
    select x.tribunal_id, x.mes, sum(x.v) as atual from (
      select c.tribunal_id, ms.mes, c.grupo,
             least(sum(coalesce((select m.pontuacao from medicoes m
                                  where m.tribunal_id = c.tribunal_id and m.criterio_id = c.id and m.competencia <= ms.mes
                                  order by m.competencia desc limit 1), 0)),
                   coalesce(max(c.teto), sum(c.maximo))) as v
      from aplic c cross join meses ms
      group by c.tribunal_id, ms.mes, c.grupo) x
    group by x.tribunal_id, x.mes
    union all
    select o.tribunal_id, date_trunc('month', c.data_fim)::date, sum(o.atual)
    from ofic o cross join cert c group by o.tribunal_id, c.data_fim)
  select coalesce(jsonb_agg(x order by x->>'sigla'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', t.id, 'sigla', t.sigla, 'nome', t.nome, 'ramo', t.ramo, 'uf', t.uf, 'porte', t.porte,
      'final', t.id in (select tribunal_id from com_ofic),
      'maximo', (select coalesce(sum(maximo), 0) from grupos g where g.tribunal_id = t.id),
      'atual', (select coalesce(sum(atual), 0) from grupos g where g.tribunal_id = t.id),
      'expectativa', (select coalesce(sum(expectativa), 0) from grupos g where g.tribunal_id = t.id),
      'eixos', (select coalesce(jsonb_agg(jsonb_build_object('eixo_id', e.eixo_id, 'maximo', e.maximo, 'atual', e.atual, 'expectativa', e.expectativa)), '[]'::jsonb)
                from (select eixo_id, sum(maximo) maximo, sum(atual) atual, sum(expectativa) expectativa
                      from grupos g where g.tribunal_id = t.id group by eixo_id) e),
      'serie', (select coalesce(jsonb_agg(jsonb_build_object('mes', s.mes, 'atual', s.atual) order by s.mes), '[]'::jsonb)
                from serie s where s.tribunal_id = t.id)
    ) as x
    from trib t
  ) q
$$;

-- ---------- Histórico: resultado oficial tem precedência sobre medições ----------
create or replace function historico_criterio(p_tribunal uuid, p_criterio uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare k criterios%rowtype; v_req requisitos%rowtype;
begin
  if not is_membro(p_tribunal) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  select * into k from criterios where id = p_criterio;
  if not found then return '{"itens": [], "requisitos": []}'::jsonb; end if;
  select * into v_req from requisitos where id = k.requisito_id;
  return jsonb_build_object(
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
        'ano', c.ano, 'codigo', a.codigo, 'referencia', a.referencia, 'titulo', a.titulo,
        'oficial', oi.criterio_id is not null,
        'maximo', coalesce(oi.pontuacao_maxima, max_criterio_tribunal(a.id, p_tribunal)),
        'pontuacao', coalesce(oi.pontuacao, (select m.pontuacao from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = a.id order by m.competencia desc limit 1)),
        'expectativa', coalesce(oi.pontuacao, (select coalesce(m.expectativa_final, m.pontuacao) from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = a.id order by m.competencia desc limit 1)),
        'comentario', oi.comentario
      ) order by c.ano desc)
      from criterios a join certames c on c.id = a.certame_id
      left join lateral (select i.criterio_id, i.pontuacao, i.pontuacao_maxima, o.comentario
                         from resultados_oficiais_itens i join resultados_oficiais o on o.id = i.resultado_id
                         where i.criterio_id = a.id and o.tribunal_id = p_tribunal limit 1) oi on true
      where k.serie is not null and a.serie = k.serie and a.id <> k.id), '[]'::jsonb),
    'requisitos', coalesce((
      select jsonb_agg(x order by (x->>'ano')::int desc) from (
        select jsonb_build_object(
          'ano', g.ano, 'codigo', g.codigo, 'referencia', g.referencia, 'titulo', g.titulo, 'itens', g.itens,
          'oficial', g.of_max is not null,
          'maximo', coalesce(g.of_max, least(g.maximo, coalesce(g.teto, g.maximo))),
          'pontuacao', coalesce(g.of_pts, case when g.medidos > 0 then least(g.pontos, coalesce(g.teto, g.maximo)) end),
          'comentario', g.of_coment
        ) as x
        from (
          select c.ano, r.codigo, r.referencia, r.titulo, r.teto, count(a.id) as itens,
                 sum(v.maximo) as maximo, sum(coalesce(v.pontos, 0)) as pontos, count(v.pontos) as medidos,
                 (select sum(o.pontuacao_maxima) from resultados_oficiais o where o.requisito_id = r.id and o.tribunal_id = p_tribunal) as of_max,
                 (select sum(o.pontuacao) from resultados_oficiais o where o.requisito_id = r.id and o.tribunal_id = p_tribunal) as of_pts,
                 (select string_agg(nullif(o.alinea, '-') || ' ' || coalesce(o.comentario, ''), E'\n\n' order by o.ordem, o.alinea)
                    filter (where o.alinea <> '-')
                  from resultados_oficiais o where o.requisito_id = r.id and o.tribunal_id = p_tribunal) as of_coment_al,
                 (select o.comentario from resultados_oficiais o where o.requisito_id = r.id and o.tribunal_id = p_tribunal and o.alinea = '-' limit 1) as of_coment_req
          from requisitos r join certames c on c.id = r.certame_id
          join criterios a on a.requisito_id = r.id and a.subpremio_id is null and a.ativo
          cross join lateral (select max_criterio_tribunal(a.id, p_tribunal) as maximo,
                                     (select m.pontuacao from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = a.id
                                      order by m.competencia desc limit 1) as pontos) v
          where v_req.serie is not null and r.serie = v_req.serie and v.maximo is not null
          group by c.ano, r.id, r.codigo, r.referencia, r.titulo, r.teto) g0
        cross join lateral (select g0.*, coalesce(g0.of_coment_req, g0.of_coment_al) as of_coment) g) q), '[]'::jsonb)
  );
end $$;
