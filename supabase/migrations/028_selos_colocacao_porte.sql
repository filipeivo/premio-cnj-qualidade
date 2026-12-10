-- 028 · Selos pela regra completa de cada edição: colocação, limiar, piso e porte da edição
--
-- Revisão dos percentuais de selo 2020–2027 contra o texto das portarias (art. 13 até 2023; art. 14 de 2024 em diante):
-- os limiares, colocações e pisos gravados em selo_faixas conferem com o texto, salvo os dois ajustes abaixo.
-- O erro estava no uso: o painel olhava só o limiar ("acima de X%"), sem a colocação no ramo (exigida até 2023)
-- e sem o porte (todos os tribunais estavam sem porte). Ex.: TJSC 2023, 76,74% e 9º lugar na Justiça Estadual,
-- aparecia como Diamante (> 70%), mas o Diamante era só para os 5 primeiros: o CNJ lhe concedeu Ouro.
--
-- 1. selo_faixas.escopo: onde a colocação é contada (categoria = ramo + porte; ramo; geral = todos os tribunais).
-- 2. Ajustes de faixa comprovados pelo resultado oficial:
--    • 2023, Excelência: era “a maior pontuação relativa do grupo”; o art. 13, I fala em “o Tribunal que obtiver a maior
--      pontuação relativa” e o CNJ concedeu uma só, ao TRE-MS (98,8%) — TST (85,5%), TJMMG (87,4%) e TJRO (90,5%) ficaram com Diamante.
--    • 2020, Prata da Justiça Militar: o art. 13, IV, d diz “desde que supere 60%”, mas o CNJ deu Prata ao TJMMG com 56,48%
--      (3º colocado): vale o mínimo geral de 50% do § 5º.
-- 3. tribunal_portes: porte de cada tribunal em cada edição (Justiça em Números indicado no art. 14), dados na 029.
-- 4. selos_concedidos: selo do resultado final de cada tribunal — apurado pelo regulamento e conferido com a lista do CNJ
--    (selos_lista_cnj + certames.selos_lista_fonte, dados na 029), que prevalece quando cadastrada.
-- 5. apurar_selos / gravar_selos_concedidos / atualizar_selos_concedidos; resultados_publicos e copiar_certame atualizados.

-- ---------- 1. Escopo da colocação ----------
alter table selo_faixas add column if not exists escopo text not null default 'categoria';
do $$ begin
  alter table selo_faixas add constraint selo_faixas_escopo_check check (escopo in ('categoria', 'ramo', 'geral'));
exception when duplicate_object then null; end $$;
comment on column selo_faixas.escopo is
  'Onde a colocação é contada: categoria (ramo + porte da faixa), ramo (todo o ramo, sem porte) ou geral (todos os tribunais do prêmio).';
comment on column selo_faixas.colocacao is
  'Sem piso: última colocação premiada, exigida junto com acima_de (até 2023 e Excelência). Com piso: alternativa a quem não supera acima_de (2024+).';

-- Excelência de 2020 a 2023: um único tribunal no prêmio (maior pontuação relativa entre todos)
update selo_faixas f set escopo = 'geral'
  from selos s join certames c on c.id = s.certame_id
 where f.selo_id = s.id and s.nome = 'Excelência' and c.ano between 2020 and 2023;
-- Excelência de 2024 e 2025: o 1º do ramo, independentemente do porte
update selo_faixas f set escopo = 'ramo'
  from selos s join certames c on c.id = s.certame_id
 where f.selo_id = s.id and s.nome = 'Excelência' and c.ano between 2024 and 2025;
-- 2019: Melhor do Ano por segmento; Diamante, Ouro e Prata pelo ranking geral único dos tribunais
update selo_faixas f set escopo = case when s.nome = 'Melhor do Ano' then 'ramo' else 'geral' end
  from selos s join certames c on c.id = s.certame_id
 where f.selo_id = s.id and c.ano = 2019 and s.nome in ('Melhor do Ano', 'Diamante', 'Ouro', 'Prata');

-- ---------- 2. Ajustes comprovados ----------
update selo_faixas f set dispositivo =
  'Art. 13, I – um único tribunal no prêmio: a maior pontuação relativa entre todos os tribunais avaliados, desde que supere 85% '
  || '(o CNJ concedeu só ao TRE-MS, 98,8%; repetido em cada ramo porque a faixa exige ramo)'
  from selos s join certames c on c.id = s.certame_id
 where f.selo_id = s.id and s.nome = 'Excelência' and c.ano = 2023;

update selo_faixas f set acima_de = 50, dispositivo =
  'Art. 13, IV, d – a 3ª maior pontuação relativa. O texto diz “desde que supere 60%”, mas o CNJ concedeu Prata ao TJMMG com 56,48% '
  || '(3º colocado, outorga de 27/11/2020): vale o mínimo geral de 50% do § 5º'
  from selos s join certames c on c.id = s.certame_id
 where f.selo_id = s.id and s.nome = 'Prata' and f.ramo = 'militar' and c.ano = 2020;

-- ---------- 3. Porte por edição ----------
create table if not exists tribunal_portes (
  certame_id  uuid not null references certames(id) on delete cascade,
  tribunal_id uuid not null references tribunais(id) on delete cascade,
  porte       text not null check (porte in ('pequeno', 'medio', 'grande')),
  fonte       text,
  primary key (certame_id, tribunal_id)
);
comment on table tribunal_portes is
  'Porte do tribunal em cada edição, segundo o Justiça em Números indicado no regulamento (art. 14). tribunais.porte guarda o porte mais recente.';
alter table tribunal_portes enable row level security;
drop policy if exists tribunal_portes_leitura on tribunal_portes;
create policy tribunal_portes_leitura on tribunal_portes for select to anon, authenticated using (true);
drop policy if exists tribunal_portes_admin on tribunal_portes;
create policy tribunal_portes_admin on tribunal_portes for all to authenticated using (is_admin()) with check (is_admin());

-- ---------- 4. Selos concedidos ----------
create table if not exists selos_concedidos (
  certame_id      uuid not null references certames(id) on delete cascade,
  tribunal_id     uuid not null references tribunais(id) on delete cascade,
  selo_id         uuid references selos(id) on delete set null,   -- selo concedido (null = sem selo)
  selo_apurado_id uuid references selos(id) on delete set null,   -- selo pela regra do regulamento sobre o resultado oficial
  percentual      numeric(6,2) not null,                          -- (pontos − penalidades + pontos extras) ÷ máximo
  colocacao       int not null,                                   -- na categoria (ramo + porte, quando a edição divide por porte)
  concorrentes    int not null,
  categoria       text not null,
  regra           text,                                           -- condição atendida (colocação / limiar / piso) e dispositivo
  origem          text not null default 'apuracao' check (origem in ('apuracao', 'cnj')),
  fonte           text,                                           -- lista oficial do CNJ, quando conferido
  observacao      text,
  atualizado_em   timestamptz not null default now(),
  primary key (certame_id, tribunal_id)
);
comment on table selos_concedidos is
  'Selo de cada tribunal no resultado final: apurado pelo regulamento da edição (origem apuracao) ou conferido na lista oficial do CNJ (origem cnj, prevalece).';
alter table selos_concedidos enable row level security;
drop policy if exists selos_concedidos_leitura on selos_concedidos;
create policy selos_concedidos_leitura on selos_concedidos for select to authenticated using (is_membro(tribunal_id) or is_admin());
drop policy if exists selos_concedidos_admin on selos_concedidos;
create policy selos_concedidos_admin on selos_concedidos for all to authenticated using (is_admin()) with check (is_admin());
revoke all on selos_concedidos from anon;

-- Lista oficial de premiados publicada pelo CNJ (versão final). certames.selos_lista_fonte preenchido = lista completa:
-- tribunal ausente da lista = sem selo.
alter table certames add column if not exists selos_lista_fonte text;
alter table certames add column if not exists selos_lista_nota text;
comment on column certames.selos_lista_fonte is 'Fonte da lista oficial de premiados do CNJ (completa). Preenchida, prevalece sobre a apuração.';
create table if not exists selos_lista_cnj (
  certame_id  uuid not null references certames(id) on delete cascade,
  tribunal_id uuid not null references tribunais(id) on delete cascade,
  selo_id     uuid not null references selos(id) on delete cascade,
  observacao  text,     -- motivo, quando o CNJ concedeu fora da regra escrita
  primary key (certame_id, tribunal_id)
);
alter table selos_lista_cnj enable row level security;
drop policy if exists selos_lista_cnj_leitura on selos_lista_cnj;
create policy selos_lista_cnj_leitura on selos_lista_cnj for select to anon, authenticated using (true);
drop policy if exists selos_lista_cnj_admin on selos_lista_cnj;
create policy selos_lista_cnj_admin on selos_lista_cnj for all to authenticated using (is_admin()) with check (is_admin());

-- ---------- 5. Apuração ----------
-- Regras (selo de maior ordem cuja condição o tribunal atende):
--   faixa sem piso (até 2023 e Excelência): colocação <= colocacao (se houver) E percentual > acima_de;
--   faixa com piso (2024+): percentual > acima_de OU (colocação <= colocacao E percentual >= piso).
-- A colocação é contada no escopo da faixa, entre todos os tribunais (também os de selo superior), com desempate pelos
-- eixos na ordem do regulamento (governança, produtividade… até 2022; produtividade, governança… de 2023 em diante).
-- Conferida com as listas oficiais: 2023, 2025 e 2026 idênticas; 2020–2022 idênticas à outorga (as notas revistas em
-- recurso não estão nas fichas); 2024 difere só no TRF4 e no TRT4 (Ouro concedido fora da regra escrita).
create or replace function apurar_selos(p_certame uuid)
returns table (tribunal_id uuid, sigla text, ramo text, porte text, percentual numeric, colocacao int, concorrentes int,
               categoria text, selo_id uuid, regra text)
language sql stable security definer set search_path = public as $$
  with cert as (select id, ano from certames where id = p_certame),
  linhas as (
    select o.tribunal_id, o.pontuacao, o.pontuacao_maxima, coalesce(o.tipo, 'criterio') as tipo, e.nome as eixo
    from resultados_oficiais o
    left join requisitos r on r.id = o.requisito_id
    left join eixos e on e.id = r.eixo_id
    where o.certame_id = p_certame),
  ramo_porte as (   -- ramos que a edição divide por porte
    select distinct f.ramo from selo_faixas f join selos s on s.id = f.selo_id
    where s.certame_id = p_certame and f.porte is not null),
  base as (
    select l.tribunal_id, t.sigla, t.ramo,
           case when t.ramo in (select ramo from ramo_porte) then tp.porte end as porte,
           round(100 * sum(l.pontuacao) / nullif(sum(l.pontuacao_maxima) filter (where l.tipo = 'criterio'), 0), 2) as p,
           coalesce(sum(l.pontuacao) filter (where l.eixo ilike 'gov%')    / nullif(sum(l.pontuacao_maxima) filter (where l.eixo ilike 'gov%'), 0), 0) as e_gov,
           coalesce(sum(l.pontuacao) filter (where l.eixo ilike 'prod%')   / nullif(sum(l.pontuacao_maxima) filter (where l.eixo ilike 'prod%'), 0), 0) as e_pro,
           coalesce(sum(l.pontuacao) filter (where l.eixo ilike 'transp%') / nullif(sum(l.pontuacao_maxima) filter (where l.eixo ilike 'transp%'), 0), 0) as e_tra,
           coalesce(sum(l.pontuacao) filter (where l.eixo ilike 'dados%')  / nullif(sum(l.pontuacao_maxima) filter (where l.eixo ilike 'dados%'), 0), 0) as e_dat
    from linhas l join tribunais t on t.id = l.tribunal_id
    left join tribunal_portes tp on tp.certame_id = p_certame and tp.tribunal_id = l.tribunal_id
    group by l.tribunal_id, t.sigla, t.ramo, tp.porte
    having sum(l.pontuacao_maxima) filter (where l.tipo = 'criterio') > 0),
  ord as (
    select b.*,
           case when (select ano from cert) <= 2022 then b.e_gov else b.e_pro end as d1,
           case when (select ano from cert) <= 2022 then b.e_pro else b.e_gov end as d2
    from base b),
  rk as (
    select o.*,
           row_number() over (order by p desc, d1 desc, d2 desc, e_tra desc, e_dat desc)::int as rk_geral,
           row_number() over (partition by o.ramo order by p desc, d1 desc, d2 desc, e_tra desc, e_dat desc)::int as rk_ramo,
           row_number() over (partition by o.ramo, o.porte order by p desc, d1 desc, d2 desc, e_tra desc, e_dat desc)::int as rk_cat,
           (count(*) over ())::int as n_geral,
           (count(*) over (partition by o.ramo))::int as n_ramo,
           (count(*) over (partition by o.ramo, o.porte))::int as n_cat
    from ord o),
  fx as (
    select s.id as selo_id, s.nome as selo, s.ordem, f.ramo, f.porte, f.acima_de, f.colocacao, f.piso, f.escopo,
           nullif(regexp_replace(coalesce(f.dispositivo, ''), '\s*[–(].*$', ''), '') as disp
    from selos s join selo_faixas f on f.selo_id = s.id
    where s.certame_id = p_certame),
  cand as (
    select r.*, x.selo_id, x.ordem, x.acima_de, x.colocacao, x.piso, x.escopo, x.disp,
           case x.escopo when 'geral' then r.rk_geral when 'ramo' then r.rk_ramo
                else case when x.porte is null then r.rk_ramo else r.rk_cat end end as pos,
           case x.escopo when 'geral' then 'entre todos os tribunais' when 'ramo' then 'no ramo'
                else case when x.porte is null then 'no ramo' else 'na categoria' end end as onde
    from rk r
    join lateral (
      select distinct on (f.selo_id) f.* from fx f
      where f.ramo = r.ramo and (f.porte = r.porte or f.porte is null)
      order by f.selo_id, (f.porte is null)) x on true),
  av as (
    select c.*,
           case when c.piso is null then (c.colocacao is null or c.pos <= c.colocacao) and c.p > c.acima_de
                else c.p > c.acima_de or (c.pos <= c.colocacao and c.p >= c.piso) end as atende,
           case
             when c.piso is null and c.colocacao is null then 'acima de ' || replace(rtrim(rtrim(c.acima_de::text, '0'), '.'), '.', ',') || '%'
             when c.piso is null then 'até a ' || c.colocacao || 'ª colocação ' || c.onde || ' e acima de '
                                      || replace(rtrim(rtrim(c.acima_de::text, '0'), '.'), '.', ',') || '%'
             when c.p > c.acima_de then 'acima de ' || replace(rtrim(rtrim(c.acima_de::text, '0'), '.'), '.', ',') || '%'
             else 'até a ' || c.colocacao || 'ª colocação ' || c.onde || ', com '
                  || replace(rtrim(rtrim(c.piso::text, '0'), '.'), '.', ',') || '% ou mais'
           end || coalesce(' (' || c.disp || ')', '') as regra
    from cand c),
  escolha as (
    select distinct on (a.tribunal_id) a.tribunal_id, a.selo_id, a.regra
    from av a where a.atende
    order by a.tribunal_id, a.ordem)
  select r.tribunal_id, r.sigla, r.ramo, r.porte, r.p,
         case when r.porte is null then r.rk_ramo else r.rk_cat end,
         case when r.porte is null then r.n_ramo else r.n_cat end,
         rm.nome || case r.porte when 'grande' then ' – Grande Porte' when 'medio' then ' – Médio Porte'
                                 when 'pequeno' then ' – Pequeno Porte' else '' end,
         e.selo_id, e.regra
  from rk r
  join ramos rm on rm.codigo = r.ramo
  left join escolha e on e.tribunal_id = r.tribunal_id
$$;

-- Grava o selo de cada tribunal: com lista oficial do CNJ cadastrada para o certame, vale a lista (origem cnj) e a
-- divergência com a apuração fica em observacao; sem lista, vale a apuração (origem apuracao).
create or replace function gravar_selos_concedidos(p_certame uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int; v_fonte text; v_ano int;
begin
  select selos_lista_fonte, ano into v_fonte, v_ano from certames where id = p_certame;
  delete from selos_concedidos where certame_id = p_certame;
  insert into selos_concedidos (certame_id, tribunal_id, selo_id, selo_apurado_id, percentual, colocacao, concorrentes,
                                categoria, regra, origem, fonte, observacao)
  select p_certame, a.tribunal_id,
         case when v_fonte is null then a.selo_id else l.selo_id end,
         a.selo_id, a.percentual, a.colocacao, a.concorrentes, a.categoria, a.regra,
         case when v_fonte is null then 'apuracao' else 'cnj' end,
         v_fonte,
         case when v_fonte is not null and l.selo_id is distinct from a.selo_id then
           coalesce(l.observacao,
             'Lista oficial do CNJ: ' || coalesce(so.nome, 'sem selo') || '. Pela regra do regulamento sobre a ficha registrada: '
             || coalesce(sa.nome, 'sem selo') || '.'
             || case when v_ano <= 2022 then ' A lista final foi revista pelo CNJ após recursos (notas revistas não constam das fichas).' else '' end)
         end
  from apurar_selos(p_certame) a
  left join selos_lista_cnj l on l.certame_id = p_certame and l.tribunal_id = a.tribunal_id
  left join selos so on so.id = l.selo_id
  left join selos sa on sa.id = a.selo_id;
  get diagnostics n = row_count;
  return n;
end $$;

-- Para o administrador, depois de importar ou corrigir resultados oficiais de um certame
create or replace function atualizar_selos_concedidos(p_certame uuid) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  return gravar_selos_concedidos(p_certame);
end $$;

revoke execute on function apurar_selos(uuid), gravar_selos_concedidos(uuid), atualizar_selos_concedidos(uuid) from public, anon;
revoke execute on function apurar_selos(uuid), gravar_selos_concedidos(uuid) from authenticated;
grant execute on function atualizar_selos_concedidos(uuid) to authenticated;

-- ---------- Resultados públicos: selo concedido e porte da edição ----------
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
      'id', t.id, 'sigla', t.sigla, 'nome', t.nome, 'ramo', t.ramo, 'uf', t.uf,
      'porte', coalesce((select tp.porte from tribunal_portes tp where tp.certame_id = p_certame and tp.tribunal_id = t.id), t.porte),
      'final', t.id in (select tribunal_id from com_ofic),
      'selo_id', (select sc.selo_id from selos_concedidos sc where sc.certame_id = p_certame and sc.tribunal_id = t.id),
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

-- ---------- copiar_certame: copia também o escopo das faixas e, como provisório, o porte da edição de origem ----------
create or replace function copiar_certame(p_origem uuid, p_destino uuid) returns integer
language plpgsql security definer set search_path = public as $$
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
  insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo)
    select m.new_id, ct.tribunal_sigla, ct.pontuacao_maxima, ct.motivo from criterio_tribunais ct join _map m on m.old_id = ct.criterio_id;

  update subpremios sd set criterio_id = m.new_id
    from subpremios so join _map m on m.old_id = so.criterio_id
   where so.certame_id = p_origem and sd.certame_id = p_destino and sd.nome = so.nome;
  return n;
end $$;
