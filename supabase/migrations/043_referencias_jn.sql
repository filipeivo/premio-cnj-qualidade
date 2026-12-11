-- =====================================================================
-- 043 · Referências do Justiça em Números (CNJ) por item
--
-- A tela do critério mostra a série histórica do indicador do JN que mais se aproxima do item, como referência para o
-- diagnóstico e o plano de ação. É um retrato datado do CSV do painel do JN (a mesma base do justicaemdados.org),
-- carregado por 044_referencias_jn_dados.sql (scripts/gerar-referencias-jn.py); o app não consulta o JN ao vivo.
--
-- jn_bases: cada retrato (fonte, data da base, arquivo e sha256).
-- jn_indicadores: indicador do JN (variável ou fórmula da Res. 219), unidade, sentido, ressalva e se mede igual ao
--   critério (só o IPC-Jus) ou só a tendência; compara_faixas = as faixas do item podem ser desenhadas no gráfico.
-- criterio_jn: liga a série do item (criterios.serie, chave estável entre edições: vale em 2027, nas anteriores e nas
--   próximas copiadas por copiar_certame) ao indicador.
-- jn_series: valor por base, indicador, tribunal e ano-base.
--
-- Acesso: o dado é público do CNJ, mas segue a regra das demais tabelas por tribunal (039, 009): cada tribunal lê só a
-- própria série (membros ativos) e o administrador lê todas; o anônimo não lê. Assim a tabela não vira uma vitrine
-- comparativa entre tribunais dentro do app, e a regra "ninguém vê dado de outro tribunal" continua sem exceção.
-- Catálogos (bases, indicadores e ligações) são leitura de qualquer usuário autenticado. Escrita só do administrador.
-- =====================================================================

create table if not exists jn_bases (
  id          text primary key,
  fonte       text not null,
  data_base   date not null,
  arquivo     text,
  sha256      text,
  url         text,
  observacao  text,
  carregado_em timestamptz not null default now()
);
comment on table jn_bases is 'Retratos do Justiça em Números (CNJ) carregados: fonte, data da base e arquivo (044, scripts/gerar-referencias-jn.py).';

create table if not exists jn_indicadores (
  codigo          text primary key,
  grupo           text not null,
  nome            text not null,
  variavel        text not null,
  unidade         text not null default '%',
  casas           smallint not null default 1 check (casas between 0 and 4),
  sentido         text check (sentido in ('maior_melhor', 'menor_melhor')),
  mede_igual      boolean not null default false,
  compara_faixas  boolean not null default false,
  ressalva        text,
  ordem           int not null default 0
);
comment on table jn_indicadores is 'Indicadores do Justiça em Números usados como referência nos itens. mede_igual: o JN mede o mesmo que o critério (senão é tendência, não pontuação).';

create table if not exists criterio_jn (
  serie      text not null,
  indicador  text not null references jn_indicadores(codigo) on update cascade on delete cascade,
  ordem      int not null default 0,
  itens      text,
  faixas_em  text[],
  primary key (serie, indicador)
);
comment on table criterio_jn is 'Série do item (criterios.serie) -> indicador do JN. A série é a chave estável entre edições. itens: códigos do mapa que originaram a ligação.';
comment on column criterio_jn.faixas_em is 'Quando vários itens dividem a série (ex.: conciliação até 2024), códigos dos itens em que as faixas se comparam com este indicador; null = todos.';

create table if not exists jn_series (
  base_id     text not null references jn_bases(id) on delete cascade,
  indicador   text not null references jn_indicadores(codigo) on update cascade on delete cascade,
  tribunal_id uuid not null references tribunais(id) on delete cascade,
  ano         smallint not null check (ano between 2000 and 2100),
  valor       numeric not null,
  primary key (base_id, indicador, tribunal_id, ano)
);
create index if not exists jn_series_trib_idx on jn_series (tribunal_id, indicador);
comment on table jn_series is 'Valor do indicador do JN por tribunal e ano-base, no retrato jn_bases. Leitura: admin e membros do próprio tribunal.';

alter table jn_bases enable row level security;
alter table jn_indicadores enable row level security;
alter table criterio_jn enable row level security;
alter table jn_series enable row level security;
do $$
declare t text;
begin
  foreach t in array array['jn_bases', 'jn_indicadores', 'criterio_jn'] loop
    execute format('drop policy if exists %1$s_leitura on %1$s', t);
    execute format('create policy %1$s_leitura on %1$s for select to authenticated using (true)', t);
    execute format('drop policy if exists %1$s_admin on %1$s', t);
    execute format('create policy %1$s_admin on %1$s for all to authenticated using ((select is_admin())) with check ((select is_admin()))', t);
  end loop;
end $$;
drop policy if exists jn_series_leitura on jn_series;
create policy jn_series_leitura on jn_series for select to authenticated
  using ((select is_admin()) or tribunal_id = (select meu_tribunal()));
drop policy if exists jn_series_admin on jn_series;
create policy jn_series_admin on jn_series for all to authenticated
  using ((select is_admin())) with check ((select is_admin()));
revoke all on jn_bases, jn_indicadores, criterio_jn, jn_series from anon;

-- ---------- Referências de um item para um tribunal ----------
-- security invoker: a RLS de jn_series decide (o tribunal só recebe a própria série). Liga pelo item e, se o item não
-- tiver ligação própria, pela série do requisito (edições em que o requisito era um item só). Quando a série é dividida
-- por vários itens, o indicador do próprio item vem primeiro e só ele compara com as faixas (faixas_em).
create or replace function referencias_jn(p_criterio uuid, p_tribunal uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  with alvo as (
    select k.codigo, k.serie as serie_item, r.serie as serie_req from criterios k left join requisitos r on r.id = k.requisito_id where k.id = p_criterio
  ), lig as (
    select cj.indicador, cj.ordem, cj.faixas_em is null or a.codigo = any(cj.faixas_em) as do_item, cj.faixas_em is not null and a.codigo = any(cj.faixas_em) as proprio
      from criterio_jn cj, alvo a where cj.serie = a.serie_item
    union
    select cj.indicador, cj.ordem, cj.faixas_em is null or a.codigo = any(cj.faixas_em), cj.faixas_em is not null and a.codigo = any(cj.faixas_em)
      from criterio_jn cj, alvo a
     where cj.serie = a.serie_req and not exists (select 1 from criterio_jn x where x.serie = a.serie_item)
  ), base as (
    select * from jn_bases order by data_base desc limit 1
  )
  select case when not exists (select 1 from lig) then null else jsonb_build_object(
    'base', (select jsonb_build_object('id', b.id, 'fonte', b.fonte, 'data_base', b.data_base, 'url', b.url) from base b),
    'indicadores', coalesce((
      select jsonb_agg(jsonb_build_object(
               'codigo', i.codigo, 'grupo', i.grupo, 'nome', i.nome, 'variavel', i.variavel, 'unidade', i.unidade, 'casas', i.casas,
               'sentido', i.sentido, 'mede_igual', i.mede_igual, 'compara_faixas', i.compara_faixas and l.do_item, 'ressalva', i.ressalva,
               'valores', coalesce((select jsonb_agg(jsonb_build_object('ano', s.ano, 'valor', s.valor) order by s.ano)
                                      from jn_series s, base b
                                     where s.base_id = b.id and s.indicador = i.codigo and s.tribunal_id = p_tribunal), '[]'::jsonb))
             order by l.proprio desc, l.ordem, i.ordem)
        from lig l join jn_indicadores i on i.codigo = l.indicador), '[]'::jsonb)) end
$$;
revoke all on function referencias_jn(uuid, uuid) from public, anon;
grant execute on function referencias_jn(uuid, uuid) to authenticated;
