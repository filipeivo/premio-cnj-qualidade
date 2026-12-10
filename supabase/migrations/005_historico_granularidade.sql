-- =====================================================================
-- 005 · Registro granular, vínculo histórico entre edições e todos os ramos
--
-- Padrão de ID (coluna "codigo" de requisitos e critérios):
--   requisito: AAAA.EIXO.AA.INCISO        ex.: 2026.GOV.09.I
--   item:      AAAA.EIXO.AA.INCISO.ITEM   ex.: 2026.GOV.09.I.a · 2026.DAT.12.I.c7 · 2026.PRO.10.IV.m3
--   EIXO = GOV (art. 9º) · PRO (art. 10) · TRA (art. 11) · DAT (art. 12)
-- Vínculo histórico: codigo_anterior = ID equivalente na edição anterior (coluna "ID2025"
-- da planilha). O banco resolve a FK (requisito_anterior_id / criterio_anterior_id) e
-- calcula "serie" = ID mais antigo da cadeia, chave estável para análise histórica.
-- =====================================================================

-- ---------- Certames: regras gerais da edição ----------
alter table certames add column if not exists observacoes text;

-- ---------- Requisitos (incisos/alíneas da portaria) ----------
create table if not exists requisitos (
  id                     uuid primary key default gen_random_uuid(),
  certame_id             uuid not null references certames(id) on delete cascade,
  eixo_id                uuid references eixos(id) on delete set null,
  codigo                 text not null,
  referencia             text,
  artigo                 text,
  inciso                 text,
  titulo                 text not null,
  normas                 text,
  tribunais_texto        text,
  fonte_apuracao         text,
  anexo                  text,
  pagina                 int,
  teto                   numeric(8,2) check (teto >= 0),   -- limite da soma dos itens (ex.: art. 12, VIII)
  codigo_anterior        text,
  requisito_anterior_id  uuid references requisitos(id) on delete set null,
  serie                  text,
  ordem                  int not null default 0,
  created_at             timestamptz not null default now(),
  unique (certame_id, codigo)
);
create index if not exists requisitos_serie_idx on requisitos (serie);

-- ---------- Critérios = itens pontuáveis (menor granularidade) ----------
alter table criterios add column if not exists requisito_id         uuid references requisitos(id) on delete set null;
alter table criterios add column if not exists referencia           text;   -- "Art. 9º, I, a"
alter table criterios add column if not exists item                 text;   -- "a", "a1", "m3"...
alter table criterios add column if not exists apelido              text;
alter table criterios add column if not exists comprovacao          text;
alter table criterios add column if not exists periodo_inicio       date;
alter table criterios add column if not exists periodo_fim          date;
alter table criterios add column if not exists periodo_texto        text;
alter table criterios add column if not exists nota                 text;
alter table criterios add column if not exists codigo_anterior      text;
alter table criterios add column if not exists criterio_anterior_id uuid references criterios(id) on delete set null;
alter table criterios add column if not exists serie                text;
create index if not exists criterios_serie_idx on criterios (serie);
create index if not exists criterios_requisito_idx on criterios (requisito_id);

-- Parâmetro do ramo (faixas/limiares próprios de cada segmento)
alter table criterio_ramos add column if not exists parametros text;

-- Exceções por tribunal (ex.: Tribunais Superiores com máximos diferentes; null = não se aplica)
create table if not exists criterio_tribunais (
  criterio_id       uuid not null references criterios(id) on delete cascade,
  tribunal_sigla    text not null references tribunais(sigla) on update cascade on delete cascade,
  pontuacao_maxima  numeric(8,2) check (pontuacao_maxima >= 0),
  motivo            text,
  primary key (criterio_id, tribunal_sigla)
);

-- Faixas de selo por categoria (Art. 14): ramo + porte
create table if not exists selo_faixas (
  id           uuid primary key default gen_random_uuid(),
  selo_id      uuid not null references selos(id) on delete cascade,
  ramo         text not null references ramos(codigo),
  porte        text check (porte in ('pequeno', 'medio', 'grande')),
  acima_de     numeric(5,2) not null check (acima_de between 0 and 100),
  colocacao    int check (colocacao > 0),
  piso         numeric(5,2) check (piso between 0 and 100),
  dispositivo  text,
  unique nulls not distinct (selo_id, ramo, porte)
);

-- ---------- Pontuação máxima de um critério para um tribunal ----------
create or replace function max_criterio_tribunal(p_criterio uuid, p_tribunal uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case
    when ct.criterio_id is not null then ct.pontuacao_maxima
    else cr.pontuacao_maxima end
  from tribunais t
  left join criterio_tribunais ct on ct.criterio_id = p_criterio and ct.tribunal_sigla = t.sigla
  left join criterio_ramos cr on cr.criterio_id = p_criterio and cr.ramo = t.ramo
  where t.id = p_tribunal
$$;

create or replace function medicoes_validar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_max numeric; v_ini date; v_fim date;
begin
  v_max := max_criterio_tribunal(new.criterio_id, new.tribunal_id);
  if v_max is null then
    raise exception 'Critério não se aplica a este tribunal.' using errcode = 'P0001';
  end if;
  if new.pontuacao > v_max then
    raise exception 'Pontuação (%) acima da máxima do critério (%).', new.pontuacao, v_max using errcode = 'P0001';
  end if;
  if new.expectativa_final is not null and new.expectativa_final > v_max then
    raise exception 'Expectativa (%) acima da máxima do critério (%).', new.expectativa_final, v_max using errcode = 'P0001';
  end if;
  select c.data_inicio, c.data_fim into v_ini, v_fim
    from criterios k join certames c on c.id = k.certame_id where k.id = new.criterio_id;
  if new.competencia < date_trunc('month', v_ini)::date or new.competencia > v_fim then
    raise exception 'Competência fora do período do certame (% a %).', to_char(v_ini, 'MM/YYYY'), to_char(v_fim, 'MM/YYYY') using errcode = 'P0001';
  end if;
  new.updated_at := now();
  if tg_op = 'INSERT' then new.registrado_por := coalesce(new.registrado_por, auth.uid()); end if;
  return new;
end $$;

-- ---------- Vínculo histórico (resolve FKs e calcula a série) ----------
create or replace function vincular_historico() returns void
language plpgsql security definer set search_path = public as $$
begin
  update requisitos r set requisito_anterior_id = x.ant
    from (select r2.id, (select a.id from requisitos a join certames ca on ca.id = a.certame_id
                          where a.codigo = r2.codigo_anterior and ca.ano < cr.ano
                          order by ca.ano desc limit 1) as ant
            from requisitos r2 join certames cr on cr.id = r2.certame_id) x
   where x.id = r.id and r.requisito_anterior_id is distinct from x.ant;

  with recursive cadeia as (
    select r.id, coalesce(r.codigo_anterior, r.codigo) as serie from requisitos r where r.requisito_anterior_id is null
    union all
    select r.id, c.serie from requisitos r join cadeia c on r.requisito_anterior_id = c.id)
  update requisitos r set serie = c.serie from cadeia c where c.id = r.id and r.serie is distinct from c.serie;

  update criterios k set criterio_anterior_id = x.ant
    from (select k2.id, (select a.id from criterios a join certames ca on ca.id = a.certame_id
                          where a.codigo = k2.codigo_anterior and ca.ano < cr.ano
                          order by ca.ano desc, (a.subpremio_id is null) desc limit 1) as ant
            from criterios k2 join certames cr on cr.id = k2.certame_id) x
   where x.id = k.id and k.criterio_anterior_id is distinct from x.ant;

  with recursive cadeia as (
    select k.id, coalesce(k.codigo_anterior, k.codigo) as serie from criterios k where k.criterio_anterior_id is null
    union all
    select k.id, c.serie from criterios k join cadeia c on k.criterio_anterior_id = c.id)
  update criterios k set serie = c.serie from cadeia c where c.id = k.id and k.serie is distinct from c.serie;
end $$;

create or replace function trg_vincular_historico() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform vincular_historico();
  return null;
end $$;
drop trigger if exists trg_requisitos_historico on requisitos;
create trigger trg_requisitos_historico after insert or delete or update of codigo, codigo_anterior on requisitos
  for each statement execute function trg_vincular_historico();
drop trigger if exists trg_criterios_historico on criterios;
create trigger trg_criterios_historico after insert or delete or update of codigo, codigo_anterior on criterios
  for each statement execute function trg_vincular_historico();

-- ---------- RLS das novas tabelas (leitura pública, escrita do admin) ----------
alter table requisitos         enable row level security;
alter table criterio_tribunais enable row level security;
alter table selo_faixas        enable row level security;
do $$
declare t text;
begin
  foreach t in array array['requisitos','criterio_tribunais','selo_faixas'] loop
    execute format('drop policy if exists %1$s_leitura on %1$s', t);
    execute format('create policy %1$s_leitura on %1$s for select to anon, authenticated using (true)', t);
    execute format('drop policy if exists %1$s_admin on %1$s', t);
    execute format('create policy %1$s_admin on %1$s for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

-- ---------- Resultados públicos: exceções por tribunal, "não se aplica" e teto ----------
create or replace function resultados_publicos(p_certame uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with cert as (select * from certames where id = p_certame),
  trib as (select * from tribunais where pagina_publica and ativo),
  crit as (
    select t.id as tribunal_id, k.id, k.eixo_id, coalesce(k.requisito_id, k.id) as grupo, r.teto,
           max_criterio_tribunal(k.id, t.id) as maximo
    from trib t cross join criterios k
    left join requisitos r on r.id = k.requisito_id
    where k.certame_id = p_certame and k.subpremio_id is null and k.ativo),
  aplic as (
    select c.* from crit c
    where c.maximo is not null
      and not exists (select 1 from acompanhamentos a where a.tribunal_id = c.tribunal_id
                      and a.criterio_id = c.id and a.situacao = 'nao_se_aplica')),
  ult as (
    select distinct on (m.tribunal_id, m.criterio_id) m.tribunal_id, m.criterio_id, m.pontuacao, m.expectativa_final
    from medicoes m join aplic c on c.id = m.criterio_id and c.tribunal_id = m.tribunal_id
    order by m.tribunal_id, m.criterio_id, m.competencia desc),
  grupos as (
    select c.tribunal_id, c.eixo_id, c.grupo,
           least(sum(c.maximo), coalesce(max(c.teto), sum(c.maximo))) as maximo,
           least(sum(coalesce(u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as atual,
           least(sum(coalesce(u.expectativa_final, u.pontuacao, 0)), coalesce(max(c.teto), sum(c.maximo))) as expectativa
    from aplic c left join ult u on u.tribunal_id = c.tribunal_id and u.criterio_id = c.id
    group by c.tribunal_id, c.eixo_id, c.grupo),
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
    group by x.tribunal_id, x.mes)
  select coalesce(jsonb_agg(x order by x->>'sigla'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', t.id, 'sigla', t.sigla, 'nome', t.nome, 'ramo', t.ramo, 'uf', t.uf, 'porte', t.porte,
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

-- ---------- Histórico de um critério para o tribunal (por série do item e do requisito) ----------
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
        'maximo', max_criterio_tribunal(a.id, p_tribunal),
        'pontuacao', (select m.pontuacao from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = a.id order by m.competencia desc limit 1),
        'expectativa', (select coalesce(m.expectativa_final, m.pontuacao) from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = a.id order by m.competencia desc limit 1)
      ) order by c.ano desc)
      from criterios a join certames c on c.id = a.certame_id
      where k.serie is not null and a.serie = k.serie and a.id <> k.id), '[]'::jsonb),
    'requisitos', coalesce((
      select jsonb_agg(x order by (x->>'ano')::int desc) from (
        select jsonb_build_object(
          'ano', g.ano, 'codigo', g.codigo, 'referencia', g.referencia, 'titulo', g.titulo, 'itens', g.itens,
          'maximo', least(g.maximo, coalesce(g.teto, g.maximo)),
          'pontuacao', case when g.medidos > 0 then least(g.pontos, coalesce(g.teto, g.maximo)) end
        ) as x
        from (
          select c.ano, r.codigo, r.referencia, r.titulo, r.teto, count(a.id) as itens,
                 sum(v.maximo) as maximo, sum(coalesce(v.pontos, 0)) as pontos, count(v.pontos) as medidos
          from requisitos r join certames c on c.id = r.certame_id
          join criterios a on a.requisito_id = r.id and a.subpremio_id is null and a.ativo
          cross join lateral (select max_criterio_tribunal(a.id, p_tribunal) as maximo,
                                     (select m.pontuacao from medicoes m where m.tribunal_id = p_tribunal and m.criterio_id = a.id
                                      order by m.competencia desc limit 1) as pontos) v
          where v_req.serie is not null and r.serie = v_req.serie and v.maximo is not null
          group by c.ano, r.id, r.codigo, r.referencia, r.titulo, r.teto) g) q), '[]'::jsonb)
  );
end $$;

-- ---------- Visão da estrutura histórica (para BI/análises) ----------
create or replace view vw_estrutura_historica with (security_invoker = true) as
  select c.ano, r.codigo as requisito_codigo, r.serie as requisito_serie, r.referencia as requisito_referencia,
         r.titulo as requisito_titulo, e.nome as eixo, k.codigo as item_codigo, k.serie as item_serie,
         k.codigo_anterior as item_codigo_anterior, k.referencia as item_referencia, k.item, k.apelido, k.titulo as item_titulo,
         k.subpremio_id is not null as interno_subpremio, cr.ramo, cr.pontuacao_maxima, cr.parametros
  from criterios k
  join certames c on c.id = k.certame_id
  left join requisitos r on r.id = k.requisito_id
  left join eixos e on e.id = k.eixo_id
  left join criterio_ramos cr on cr.criterio_id = k.id;

-- ---------- Copiar certame: leva requisitos, novos campos e cria o vínculo histórico ----------
create or replace function copiar_certame(p_origem uuid, p_destino uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int; v_ano int;
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  if exists (select 1 from criterios where certame_id = p_destino) then
    raise exception 'O certame de destino já possui critérios.' using errcode = 'P0001';
  end if;
  select ano into v_ano from certames where id = p_destino;
  insert into eixos (certame_id, nome, descricao, ordem)
    select p_destino, nome, descricao, ordem from eixos where certame_id = p_origem on conflict do nothing;
  insert into selos (certame_id, nome, percentual_minimo, ordem)
    select p_destino, nome, percentual_minimo, ordem from selos where certame_id = p_origem on conflict do nothing;
  insert into selo_faixas (selo_id, ramo, porte, acima_de, colocacao, piso, dispositivo)
    select sd.id, f.ramo, f.porte, f.acima_de, f.colocacao, f.piso, f.dispositivo
    from selo_faixas f join selos so on so.id = f.selo_id and so.certame_id = p_origem
    join selos sd on sd.certame_id = p_destino and sd.nome = so.nome on conflict do nothing;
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

revoke execute on function historico_criterio(uuid, uuid), vincular_historico() from public, anon;
grant execute on function historico_criterio(uuid, uuid) to authenticated;
grant execute on function max_criterio_tribunal(uuid, uuid) to anon, authenticated;
grant select on vw_estrutura_historica to anon, authenticated;

-- ---------- Tribunais dos demais ramos (porte a definir pelo admin, conforme Justiça em Números) ----------
insert into tribunais (sigla, nome, ramo, uf) values
  ('TRF1', 'Tribunal Regional Federal da 1ª Região', 'federal', 'DF'),
  ('TRF2', 'Tribunal Regional Federal da 2ª Região', 'federal', 'RJ'),
  ('TRF3', 'Tribunal Regional Federal da 3ª Região', 'federal', 'SP'),
  ('TRF4', 'Tribunal Regional Federal da 4ª Região', 'federal', 'RS'),
  ('TRF5', 'Tribunal Regional Federal da 5ª Região', 'federal', 'PE'),
  ('TRF6', 'Tribunal Regional Federal da 6ª Região', 'federal', 'MG'),
  ('TRT1',  'Tribunal Regional do Trabalho da 1ª Região',  'trabalho', 'RJ'),
  ('TRT2',  'Tribunal Regional do Trabalho da 2ª Região',  'trabalho', 'SP'),
  ('TRT3',  'Tribunal Regional do Trabalho da 3ª Região',  'trabalho', 'MG'),
  ('TRT4',  'Tribunal Regional do Trabalho da 4ª Região',  'trabalho', 'RS'),
  ('TRT5',  'Tribunal Regional do Trabalho da 5ª Região',  'trabalho', 'BA'),
  ('TRT6',  'Tribunal Regional do Trabalho da 6ª Região',  'trabalho', 'PE'),
  ('TRT7',  'Tribunal Regional do Trabalho da 7ª Região',  'trabalho', 'CE'),
  ('TRT8',  'Tribunal Regional do Trabalho da 8ª Região',  'trabalho', 'PA'),
  ('TRT9',  'Tribunal Regional do Trabalho da 9ª Região',  'trabalho', 'PR'),
  ('TRT10', 'Tribunal Regional do Trabalho da 10ª Região', 'trabalho', 'DF'),
  ('TRT11', 'Tribunal Regional do Trabalho da 11ª Região', 'trabalho', 'AM'),
  ('TRT12', 'Tribunal Regional do Trabalho da 12ª Região', 'trabalho', 'SC'),
  ('TRT13', 'Tribunal Regional do Trabalho da 13ª Região', 'trabalho', 'PB'),
  ('TRT14', 'Tribunal Regional do Trabalho da 14ª Região', 'trabalho', 'RO'),
  ('TRT15', 'Tribunal Regional do Trabalho da 15ª Região', 'trabalho', 'SP'),
  ('TRT16', 'Tribunal Regional do Trabalho da 16ª Região', 'trabalho', 'MA'),
  ('TRT17', 'Tribunal Regional do Trabalho da 17ª Região', 'trabalho', 'ES'),
  ('TRT18', 'Tribunal Regional do Trabalho da 18ª Região', 'trabalho', 'GO'),
  ('TRT19', 'Tribunal Regional do Trabalho da 19ª Região', 'trabalho', 'AL'),
  ('TRT20', 'Tribunal Regional do Trabalho da 20ª Região', 'trabalho', 'SE'),
  ('TRT21', 'Tribunal Regional do Trabalho da 21ª Região', 'trabalho', 'RN'),
  ('TRT22', 'Tribunal Regional do Trabalho da 22ª Região', 'trabalho', 'PI'),
  ('TRT23', 'Tribunal Regional do Trabalho da 23ª Região', 'trabalho', 'MT'),
  ('TRT24', 'Tribunal Regional do Trabalho da 24ª Região', 'trabalho', 'MS'),
  ('TRE-AC', 'Tribunal Regional Eleitoral do Acre', 'eleitoral', 'AC'),
  ('TRE-AL', 'Tribunal Regional Eleitoral de Alagoas', 'eleitoral', 'AL'),
  ('TRE-AP', 'Tribunal Regional Eleitoral do Amapá', 'eleitoral', 'AP'),
  ('TRE-AM', 'Tribunal Regional Eleitoral do Amazonas', 'eleitoral', 'AM'),
  ('TRE-BA', 'Tribunal Regional Eleitoral da Bahia', 'eleitoral', 'BA'),
  ('TRE-CE', 'Tribunal Regional Eleitoral do Ceará', 'eleitoral', 'CE'),
  ('TRE-DF', 'Tribunal Regional Eleitoral do Distrito Federal', 'eleitoral', 'DF'),
  ('TRE-ES', 'Tribunal Regional Eleitoral do Espírito Santo', 'eleitoral', 'ES'),
  ('TRE-GO', 'Tribunal Regional Eleitoral de Goiás', 'eleitoral', 'GO'),
  ('TRE-MA', 'Tribunal Regional Eleitoral do Maranhão', 'eleitoral', 'MA'),
  ('TRE-MT', 'Tribunal Regional Eleitoral de Mato Grosso', 'eleitoral', 'MT'),
  ('TRE-MS', 'Tribunal Regional Eleitoral de Mato Grosso do Sul', 'eleitoral', 'MS'),
  ('TRE-MG', 'Tribunal Regional Eleitoral de Minas Gerais', 'eleitoral', 'MG'),
  ('TRE-PA', 'Tribunal Regional Eleitoral do Pará', 'eleitoral', 'PA'),
  ('TRE-PB', 'Tribunal Regional Eleitoral da Paraíba', 'eleitoral', 'PB'),
  ('TRE-PR', 'Tribunal Regional Eleitoral do Paraná', 'eleitoral', 'PR'),
  ('TRE-PE', 'Tribunal Regional Eleitoral de Pernambuco', 'eleitoral', 'PE'),
  ('TRE-PI', 'Tribunal Regional Eleitoral do Piauí', 'eleitoral', 'PI'),
  ('TRE-RJ', 'Tribunal Regional Eleitoral do Rio de Janeiro', 'eleitoral', 'RJ'),
  ('TRE-RN', 'Tribunal Regional Eleitoral do Rio Grande do Norte', 'eleitoral', 'RN'),
  ('TRE-RS', 'Tribunal Regional Eleitoral do Rio Grande do Sul', 'eleitoral', 'RS'),
  ('TRE-RO', 'Tribunal Regional Eleitoral de Rondônia', 'eleitoral', 'RO'),
  ('TRE-RR', 'Tribunal Regional Eleitoral de Roraima', 'eleitoral', 'RR'),
  ('TRE-SC', 'Tribunal Regional Eleitoral de Santa Catarina', 'eleitoral', 'SC'),
  ('TRE-SP', 'Tribunal Regional Eleitoral de São Paulo', 'eleitoral', 'SP'),
  ('TRE-SE', 'Tribunal Regional Eleitoral de Sergipe', 'eleitoral', 'SE'),
  ('TRE-TO', 'Tribunal Regional Eleitoral do Tocantins', 'eleitoral', 'TO'),
  ('TJMMG', 'Tribunal de Justiça Militar do Estado de Minas Gerais', 'militar', 'MG'),
  ('TJMRS', 'Tribunal de Justiça Militar do Estado do Rio Grande do Sul', 'militar', 'RS'),
  ('TJMSP', 'Tribunal de Justiça Militar do Estado de São Paulo', 'militar', 'SP'),
  ('STJ', 'Superior Tribunal de Justiça', 'superiores', 'DF'),
  ('TST', 'Tribunal Superior do Trabalho', 'superiores', 'DF'),
  ('STM', 'Superior Tribunal Militar', 'superiores', 'DF'),
  ('TSE', 'Tribunal Superior Eleitoral', 'superiores', 'DF')
on conflict (sigla) do nothing;
update ramos set nome = 'Justiça Militar Estadual' where codigo = 'militar';

-- ---------- Edição 2027: adota o padrão de ID e cria os requisitos ----------
-- Os códigos antigos ("Art. 9º, I") viram a referência legal; o ID passa a "2027.GOV.09.I".
-- O vínculo 2027 → 2026 é gravado em 006_seed_2026.sql, depois que 2026 existir.
do $$
declare v_c uuid;
begin
  select id into v_c from certames where ano = 2027;
  if v_c is null or exists (select 1 from requisitos where certame_id = v_c) then return; end if;

  create temp table _p27 on commit drop as
  select k.id, k.codigo as antigo, k.titulo, k.eixo_id, k.ordem, m[1] as art, m[2] as inciso, m[3] as alinea,
         case m[1] when '9' then 'GOV' when '10' then 'PRO' when '11' then 'TRA' else 'DAT' end as eixo
  from criterios k, regexp_match(k.codigo, '^Art\. (\d+)º?, ([IVXL]+)(?:, ([a-z]))?$') m
  where k.certame_id = v_c and k.subpremio_id is null;

  insert into requisitos (certame_id, eixo_id, codigo, referencia, artigo, inciso, titulo, ordem)
  select v_c, min(p.eixo_id::text)::uuid, '2027.' || p.eixo || '.' || lpad(p.art, 2, '0') || '.' || p.inciso,
         'Art. ' || p.art || case when p.art = '9' then 'º' else '' end || ', ' || p.inciso,
         lpad(p.art, 2, '0'), p.inciso,
         case when count(*) > 1 then 'Plano Pena Justa (ADPF 347)' else min(p.titulo) end, min(p.ordem)
  from _p27 p group by p.eixo, p.art, p.inciso;

  update criterios k set
    referencia   = p.antigo,
    item         = p.alinea,
    codigo       = '2027.' || p.eixo || '.' || lpad(p.art, 2, '0') || '.' || p.inciso || coalesce('.' || p.alinea, ''),
    requisito_id = (select r.id from requisitos r where r.certame_id = v_c
                    and r.codigo = '2027.' || p.eixo || '.' || lpad(p.art, 2, '0') || '.' || p.inciso)
  from _p27 p where p.id = k.id;

  -- indicadores internos do Prêmio Conciliar é Legal (art. 10, III)
  update criterios k set
    referencia   = 'Art. 10, III, ' || x.item || ' (' || replace(k.codigo, 'Ind.', 'Indicador') || ')',
    item         = x.item,
    codigo       = '2027.PRO.10.III.' || x.item,
    requisito_id = (select r.id from requisitos r where r.certame_id = v_c and r.codigo = '2027.PRO.10.III')
  from (values ('Ind. I', 'a'), ('Ind. II', 'b'), ('Ind. IV', 'c'), ('Ind. V', 'd'), ('Ind. VI', 'e')) as x(antigo, item)
  where k.certame_id = v_c and k.subpremio_id is not null and k.codigo = x.antigo;
end $$;

select vincular_historico();
