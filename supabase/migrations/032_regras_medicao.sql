-- =====================================================================
-- Regras de data da medição do período (escolha do gestor do Prêmio do tribunal)
-- Mensal (1 medição por mês) ou quinzenal (2 por mês), cada uma por:
--   • dia fixo do mês     (ex.: todo dia 10; dias 15 e último) — dia 31 = último dia; dias que o mês não tem viram o último dia;
--   • dia da semana fixo  (ex.: 1ª quarta-feira; 1ª e 3ª quarta-feira; última sexta-feira).
-- A data de início (medicao_config.inicio) passa a ser "a partir de": a primeira medição é a primeira data da regra
-- a partir dela. As configurações existentes viram "dia fixo" com os mesmos dias de antes
-- (quinzenal: 15 e último dia; mensal: o dia da primeira medição).
-- =====================================================================

alter table medicao_config add column if not exists regra text not null default 'dia_fixo';
alter table medicao_config add column if not exists dias int[];        -- dia_fixo: 1 a 31 (31 = último dia do mês)
alter table medicao_config add column if not exists semanas int[];     -- dia_semana: 1ª a 4ª ocorrência; 5 = última do mês
alter table medicao_config add column if not exists dia_semana int;    -- dia_semana: 0 = domingo … 6 = sábado

update medicao_config
   set dias = case when periodicidade = 'quinzenal' then array[15, 31] else array[extract(day from inicio)::int] end
 where regra = 'dia_fixo' and dias is null;

comment on column medicao_config.regra is 'dia_fixo (dias do mês em "dias") ou dia_semana (ocorrências em "semanas" do dia "dia_semana").';
comment on column medicao_config.dias is 'Dias do mês (1 a 31) da regra dia_fixo, em ordem; 31 = último dia; dia que o mês não tem vira o último dia.';
comment on column medicao_config.semanas is 'Ocorrências do dia da semana no mês (1 a 4; 5 = última), em ordem, na regra dia_semana.';
comment on column medicao_config.dia_semana is 'Dia da semana da regra dia_semana: 0 = domingo, 1 = segunda … 6 = sábado.';
comment on column medicao_config.inicio is 'Medições a partir desta data: a primeira é a primeira data da regra a partir dela.';

-- Validação da regra (mensagem legível; a tabela também tem a restrição como garantia)
create or replace function validar_regra_medicao(p_periodicidade text, p_regra text, p_dias int[], p_semanas int[], p_dia_semana int)
returns text language plpgsql immutable set search_path = public as $$
declare n int;
begin
  if p_periodicidade not in ('quinzenal', 'mensal') then return 'Periodicidade inválida (quinzenal ou mensal).'; end if;
  n := case p_periodicidade when 'quinzenal' then 2 else 1 end;
  if p_regra = 'dia_fixo' then
    if p_semanas is not null or p_dia_semana is not null then return 'Regra por dia fixo não usa dia da semana.'; end if;
    if coalesce(cardinality(p_dias), 0) <> n then
      return case n when 2 then 'Informe os dois dias do mês da medição quinzenal.' else 'Informe o dia do mês da medição mensal.' end;
    end if;
    if exists (select 1 from unnest(p_dias) d where d is null or d not between 1 and 31) then return 'O dia do mês vai de 1 a 31 (último dia).'; end if;
    if n = 2 and p_dias[2] - p_dias[1] < 7 then
      return 'Na medição quinzenal, os dois dias do mês precisam ter pelo menos 7 dias de distância.';
    end if;
  elsif p_regra = 'dia_semana' then
    if p_dias is not null then return 'Regra por dia da semana não usa dia do mês.'; end if;
    if p_dia_semana is null or p_dia_semana not between 0 and 6 then return 'Escolha o dia da semana.'; end if;
    if coalesce(cardinality(p_semanas), 0) <> n then
      return case n when 2 then 'Escolha as duas semanas do mês da medição quinzenal.' else 'Escolha a semana do mês da medição mensal.' end;
    end if;
    if exists (select 1 from unnest(p_semanas) s where s is null or s not between 1 and 5) then return 'A semana do mês vai da 1ª à 4ª, ou a última.'; end if;
    if n = 2 and p_semanas[1] >= p_semanas[2] then return 'Escolha duas semanas diferentes do mês.'; end if;
    if n = 2 and p_semanas[1] = 4 and p_semanas[2] = 5 then
      return 'A 4ª e a última ocorrência caem no mesmo dia nos meses com só 4 ocorrências: escolha outra combinação.';
    end if;
  else
    return 'Regra inválida (dia fixo do mês ou dia da semana).';
  end if;
  return null;
end $$;

alter table medicao_config drop constraint if exists medicao_config_regra_chk;
alter table medicao_config add constraint medicao_config_regra_chk
  check (validar_regra_medicao(periodicidade, regra, dias, semanas, dia_semana) is null);

-- Data da medição num mês (p_mes = 1º dia do mês). p_valor: dia do mês (dia_fixo) ou ocorrência 1–5 (dia_semana; 5 = última).
create or replace function data_medicao_no_mes(p_mes date, p_regra text, p_valor int, p_dia_semana int) returns date
language sql immutable set search_path = public as $$
  select case
    when p_regra = 'dia_fixo' then least(p_mes + (p_valor - 1), (p_mes + interval '1 month - 1 day')::date)
    when p_valor = 5 then (p_mes + interval '1 month - 1 day')::date
                          - ((extract(dow from p_mes + interval '1 month - 1 day')::int - p_dia_semana + 7) % 7)
    else p_mes + ((p_dia_semana - extract(dow from p_mes)::int + 7) % 7) + 7 * (p_valor - 1)
  end
$$;

-- Datas de medição de uma regra entre duas datas (inclusive), em ordem
create or replace function datas_medicao(p_regra text, p_valores int[], p_dia_semana int, p_de date, p_ate date) returns setof date
language sql immutable set search_path = public as $$
  select distinct r
    from (select data_medicao_no_mes(m::date, p_regra, v, p_dia_semana) as r
            from generate_series(date_trunc('month', p_de::timestamp), p_ate::timestamp, interval '1 month') m,
                 unnest(p_valores) v) x
   where r between p_de and p_ate
   order by r
$$;

-- ---------- Geração dos períodos pela regra ----------
create or replace function gerar_ciclos_tribunal(p_certame uuid, p_tribunal uuid) returns int
language plpgsql security definer set search_path = public as $$
declare cfg medicao_config; c certames; r date; n int := 0; v_desde date;
begin
  select * into cfg from medicao_config where certame_id = p_certame and tribunal_id = p_tribunal;
  select * into c from certames where id = p_certame;
  if cfg.inicio is null or c.id is null then return 0; end if;
  -- refaz os períodos futuros ainda sem medição nem envio (mudança de regra, prazo ou início)
  delete from ciclos_medicao x where x.certame_id = p_certame and x.tribunal_id = p_tribunal and x.abre_em > hoje_br()
     and not exists (select 1 from medicoes_quinzenais q where q.ciclo_id = x.id)
     and not exists (select 1 from ciclo_envios e where e.ciclo_id = x.id);
  v_desde := greatest(cfg.inicio, c.data_inicio, hoje_br());
  for r in select * from datas_medicao(cfg.regra, case cfg.regra when 'dia_fixo' then cfg.dias else cfg.semanas end,
                                       cfg.dia_semana, v_desde, c.data_fim) loop
    insert into ciclos_medicao (certame_id, tribunal_id, data_referencia, abre_em, fecha_em)
    values (p_certame, p_tribunal, r, r, r + (cfg.prazo_dias - 1))
    on conflict (certame_id, tribunal_id, data_referencia) do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function gerar_ciclos_tribunal(uuid, uuid) from public, anon, authenticated;

-- ---------- Gestor define periodicidade, regra, prazo e início ----------
-- Sem p_dias/p_semanas (chamada antiga), vale a regra de antes: quinzenal = 15 e último dia; mensal = dia do início.
drop function if exists configurar_medicao(uuid, uuid, text, int, date);
create or replace function configurar_medicao(p_certame uuid, p_tribunal uuid, p_periodicidade text, p_prazo int, p_inicio date,
                                              p_regra text default 'dia_fixo', p_dias int[] default null,
                                              p_semanas int[] default null, p_dia_semana int default null)
returns int language plpgsql security definer set search_path = public as $$
declare c certames; v_erro text; v_dias int[]; v_semanas int[]; v_dia_semana int;
begin
  if not ve_tribunal(p_tribunal) then
    raise exception 'Apenas o gestor do Prêmio do tribunal define a medição do período.' using errcode = '42501';
  end if;
  select * into c from certames where id = p_certame;
  if c.id is null then raise exception 'Certame não encontrado.' using errcode = 'P0001'; end if;
  if p_inicio is null or p_inicio < c.data_inicio or p_inicio > c.data_fim then
    raise exception 'O início das medições deve estar dentro do certame (% a %).', to_char(c.data_inicio, 'DD/MM/YYYY'), to_char(c.data_fim, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  if p_prazo is null or p_prazo not between 1 and 15 then
    raise exception 'O prazo para registrar vai de 1 a 15 dias.' using errcode = 'P0001';
  end if;
  if coalesce(p_regra, 'dia_fixo') = 'dia_fixo' then
    v_dias := coalesce((select array_agg(d order by d) from unnest(p_dias) d),
                       case when p_periodicidade = 'quinzenal' then array[15, 31] else array[extract(day from p_inicio)::int] end);
  else
    v_semanas := (select array_agg(s order by s) from unnest(p_semanas) s);
    v_dia_semana := p_dia_semana;
  end if;
  v_erro := validar_regra_medicao(p_periodicidade, coalesce(p_regra, 'dia_fixo'), v_dias, v_semanas, v_dia_semana);
  if v_erro is not null then raise exception '%', v_erro using errcode = 'P0001'; end if;
  insert into medicao_config (certame_id, tribunal_id, periodicidade, prazo_dias, inicio, regra, dias, semanas, dia_semana, atualizado_por, atualizado_em)
  values (p_certame, p_tribunal, p_periodicidade, p_prazo, p_inicio, coalesce(p_regra, 'dia_fixo'), v_dias, v_semanas, v_dia_semana, auth.uid(), now())
  on conflict (certame_id, tribunal_id) do update
    set periodicidade = excluded.periodicidade, prazo_dias = excluded.prazo_dias, inicio = excluded.inicio,
        regra = excluded.regra, dias = excluded.dias, semanas = excluded.semanas, dia_semana = excluded.dia_semana,
        atualizado_por = excluded.atualizado_por, atualizado_em = excluded.atualizado_em;
  return gerar_ciclos_tribunal(p_certame, p_tribunal);
end $$;
revoke all on function configurar_medicao(uuid, uuid, text, int, date, text, int[], int[], int) from public, anon;
grant execute on function configurar_medicao(uuid, uuid, text, int, date, text, int[], int[], int) to authenticated;
