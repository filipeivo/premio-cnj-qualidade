-- =====================================================================
-- Indicador de cada item e cálculo automático da pontuação pelas faixas
-- O item ganha um indicador (o que se mede, unidade, tipo e faixas de pontuação por ramo). Na medição, a unidade
-- informa o VALOR do indicador (ex.: 412 dias, 97,35%, atendido = 1) e o banco calcula a pontuação pela faixa.
-- A pontuação calculada pode ser substituída por ajuste manual, sempre com justificativa.
--   tipo faixas  : valor numérico enquadrado nas faixas
--   tipo sim_nao : valor 1 (atendido) ou 0 (não atendido)
--   tipo manual  : regra composta, sem faixas; a unidade informa a pontuação (o valor do indicador é só registro)
-- Faixa com pontos = null vale a pontuação máxima do item para o tribunal. Valor fora de todas as faixas = 0 pts.
-- Faixas do ramo do tribunal têm prioridade; sem elas, valem as faixas gerais (ramo null).
-- =====================================================================

create table if not exists criterio_indicadores (
  criterio_id     uuid primary key references criterios(id) on delete cascade,
  nome            text not null,
  unidade         text not null default '%',
  tipo            text not null default 'faixas' check (tipo in ('faixas', 'sim_nao', 'manual')),
  sentido         text check (sentido in ('maior_melhor', 'menor_melhor')),
  casas_decimais  smallint not null default 2 check (casas_decimais between 0 and 4),
  formula         text,
  fonte           text,
  observacao      text,
  revisado_em     timestamptz,
  revisado_por    uuid references auth.users(id) on delete set null,
  updated_at      timestamptz not null default now()
);

create table if not exists criterio_faixas (
  id              uuid primary key default gen_random_uuid(),
  criterio_id     uuid not null references criterios(id) on delete cascade,
  ramo            text references ramos(codigo) on update cascade on delete cascade,
  minimo          numeric,
  minimo_incluso  boolean not null default true,
  maximo          numeric,
  maximo_incluso  boolean not null default true,
  pontos          numeric(8,2) check (pontos >= 0),
  ordem           int not null default 0,
  check (minimo is not null or maximo is not null),
  check (minimo is null or maximo is null or minimo < maximo or (minimo = maximo and minimo_incluso and maximo_incluso))
);
create index if not exists criterio_faixas_crit_idx on criterio_faixas (criterio_id, ramo);

-- ---------- Valor do indicador nas medições mensais e quinzenais ----------
alter table medicoes add column if not exists valor_indicador      numeric;
alter table medicoes add column if not exists valor_esperado       numeric;
alter table medicoes add column if not exists pontuacao_calculada  numeric(8,2);
alter table medicoes add column if not exists ajuste_manual        boolean not null default false;
alter table medicoes add column if not exists justificativa_ajuste text;
alter table medicoes_quinzenais add column if not exists valor_indicador      numeric;
alter table medicoes_quinzenais add column if not exists valor_esperado       numeric;
alter table medicoes_quinzenais add column if not exists pontuacao_calculada  numeric(8,2);
alter table medicoes_quinzenais add column if not exists ajuste_manual        boolean not null default false;
alter table medicoes_quinzenais add column if not exists justificativa_ajuste text;

-- ---------- Pontuação de um valor do indicador para o tribunal ----------
-- null = sem indicador por faixas (tipo manual ou sem faixas), sem valor ou critério que não se aplica ao tribunal.
create or replace function pontuar_indicador(p_criterio uuid, p_tribunal uuid, p_valor numeric) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare v_ramo text; v_casas int; v_tipo text; v_max numeric; v_x numeric; v_pts numeric; v_do_ramo boolean;
begin
  if p_valor is null then return null; end if;
  select i.casas_decimais, i.tipo into v_casas, v_tipo from criterio_indicadores i where i.criterio_id = p_criterio;
  if v_tipo is null or v_tipo = 'manual' then return null; end if;
  v_max := max_criterio_tribunal(p_criterio, p_tribunal);
  if v_max is null then return null; end if;
  select t.ramo into v_ramo from tribunais t where t.id = p_tribunal;
  v_do_ramo := exists (select 1 from criterio_faixas f where f.criterio_id = p_criterio and f.ramo = v_ramo);
  if not v_do_ramo and not exists (select 1 from criterio_faixas f where f.criterio_id = p_criterio and f.ramo is null) then
    return null;
  end if;
  v_x := round(p_valor, v_casas);
  select coalesce(f.pontos, v_max) into v_pts
    from criterio_faixas f
   where f.criterio_id = p_criterio
     and (case when v_do_ramo then f.ramo = v_ramo else f.ramo is null end)
     and (f.minimo is null or v_x > f.minimo or (f.minimo_incluso and v_x = f.minimo))
     and (f.maximo is null or v_x < f.maximo or (f.maximo_incluso and v_x = f.maximo))
   order by coalesce(f.pontos, v_max) desc
   limit 1;
  return least(coalesce(v_pts, 0), v_max);
end $$;

-- ---------- Trigger: calcula pontuação e expectativa pelo valor do indicador ----------
-- Sem ajuste manual, a pontuação (valor_indicador) e a expectativa (valor_esperado) seguem as faixas.
-- Com ajuste manual, valem os pontos informados e a justificativa é obrigatória.
create or replace function medicoes_pontuar_indicador() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_calc numeric; v_exp numeric;
begin
  v_calc := pontuar_indicador(new.criterio_id, new.tribunal_id, new.valor_indicador);
  v_exp  := pontuar_indicador(new.criterio_id, new.tribunal_id, new.valor_esperado);
  new.pontuacao_calculada := v_calc;
  if new.ajuste_manual then
    if coalesce(trim(new.justificativa_ajuste), '') = '' then
      raise exception 'Ajuste manual da pontuação exige justificativa.' using errcode = 'P0001';
    end if;
  else
    new.justificativa_ajuste := null;
    if v_calc is not null then new.pontuacao := v_calc; end if;
    if v_exp is not null then new.expectativa_final := v_exp; end if;
  end if;
  return new;
end $$;
-- nome entre "bloqueio" e "validar": roda depois do bloqueio da validação e antes da checagem do máximo
drop trigger if exists trg_medicoes_indicador on medicoes;
create trigger trg_medicoes_indicador before insert or update on medicoes
  for each row execute function medicoes_pontuar_indicador();
drop trigger if exists trg_medicoes_quinzenais_indicador on medicoes_quinzenais;
create trigger trg_medicoes_quinzenais_indicador before insert or update on medicoes_quinzenais
  for each row execute function medicoes_pontuar_indicador();

create or replace function criterio_indicadores_touch() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists trg_criterio_indicadores_touch on criterio_indicadores;
create trigger trg_criterio_indicadores_touch before update on criterio_indicadores
  for each row execute function criterio_indicadores_touch();

-- ---------- Recalcular medições depois de alterar as faixas (admin) ----------
-- Refaz a pontuação das medições com valor do indicador e sem ajuste manual, em todos os tribunais.
create or replace function recalcular_indicador(p_criterio uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int; q int;
begin
  if not is_admin() then raise exception 'Apenas administradores.' using errcode = '42501'; end if;
  update medicoes set valor_indicador = valor_indicador
   where criterio_id = p_criterio and not ajuste_manual and (valor_indicador is not null or valor_esperado is not null);
  get diagnostics n = row_count;
  update medicoes_quinzenais set valor_indicador = valor_indicador
   where criterio_id = p_criterio and not ajuste_manual and (valor_indicador is not null or valor_esperado is not null);
  get diagnostics q = row_count;
  return n + q;
end $$;

-- ---------- Segurança: regras do prêmio são públicas (leitura); escrita só admin ----------
alter table criterio_indicadores enable row level security;
alter table criterio_faixas      enable row level security;
do $$
declare t text;
begin
  foreach t in array array['criterio_indicadores', 'criterio_faixas'] loop
    execute format('drop policy if exists %1$s_leitura on %1$s', t);
    execute format('create policy %1$s_leitura on %1$s for select to anon, authenticated using (true)', t);
    execute format('drop policy if exists %1$s_admin on %1$s', t);
    execute format('create policy %1$s_admin on %1$s for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;
grant select on criterio_indicadores, criterio_faixas to anon, authenticated;
grant insert, update, delete on criterio_indicadores, criterio_faixas to authenticated;
revoke execute on function pontuar_indicador(uuid, uuid, numeric), recalcular_indicador(uuid) from public, anon;
grant execute on function pontuar_indicador(uuid, uuid, numeric), recalcular_indicador(uuid) to authenticated;

-- ---------- copiar_certame: leva também o indicador e as faixas (a revisão fica para a nova edição) ----------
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
