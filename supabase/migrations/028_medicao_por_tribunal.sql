-- =====================================================================
-- Medição do período configurada pelo gestor de cada tribunal
-- 1. Periodicidade, prazo e data da primeira medição são escolha do gestor do Prêmio do tribunal
--    (medicao_config), não do administrador: os períodos (ciclos_medicao) passam a ser de cada tribunal.
--    Quinzenal = dia 15 e último dia de cada mês; mensal = todo mês no mesmo dia da primeira medição
--    (dia 31 vira o último dia do mês). Nenhum período antes da data de início nem antes de hoje.
-- 2. Fonte da medição: o administrador define o padrão do critério e o gestor pode trocar para
--    qualquer fonte no seu tribunal (manual, DataJud ou sistema do tribunal).
-- Substitui a configuração por certame da 027 (certames.medicao_*), que não chegou a ser usada.
-- =====================================================================

-- ---------- Fonte: o gestor escolhe qualquer fonte ----------
alter table acompanhamentos drop constraint if exists acompanhamentos_fonte_chk;
comment on column acompanhamentos.fonte is 'Fonte da medição escolhida pelo gestor no tribunal; null = fonte padrão do critério (definida pelo administrador).';

-- ---------- Configuração por tribunal ----------
create table if not exists medicao_config (
  certame_id     uuid not null references certames(id) on delete cascade,
  tribunal_id    uuid not null references tribunais(id) on delete cascade,
  periodicidade  text not null default 'quinzenal' check (periodicidade in ('quinzenal', 'mensal')),
  prazo_dias     int  not null default 3 check (prazo_dias between 1 and 15),
  inicio         date not null,
  atualizado_por uuid references auth.users(id) on delete set null default auth.uid(),
  atualizado_em  timestamptz not null default now(),
  primary key (certame_id, tribunal_id)
);
alter table medicao_config enable row level security;
drop policy if exists medcfg_leitura on medicao_config;
create policy medcfg_leitura on medicao_config for select to authenticated using (is_membro(tribunal_id));
revoke all on medicao_config from anon;
grant select on medicao_config to authenticated;

alter table certames drop column if exists medicao_periodicidade;
alter table certames drop column if exists medicao_prazo_dias;

-- ---------- Períodos de cada tribunal ----------
alter table ciclos_medicao add column if not exists tribunal_id uuid references tribunais(id) on delete cascade;
delete from ciclos_medicao where tribunal_id is null;  -- períodos por certame (027) nunca chegaram a ser gerados
alter table ciclos_medicao alter column tribunal_id set not null;
alter table ciclos_medicao drop constraint if exists ciclos_medicao_certame_id_data_referencia_key;
do $$ begin
  alter table ciclos_medicao add constraint ciclos_medicao_trib_data_key unique (certame_id, tribunal_id, data_referencia);
exception when duplicate_object or duplicate_table then null; end $$;
create index if not exists ciclos_medicao_trib_idx on ciclos_medicao (tribunal_id, certame_id, data_referencia);

-- leitura: membros do tribunal; alteração de prazo e exclusão: gestor (e admin)
drop policy if exists ciclos_leitura on ciclos_medicao;
create policy ciclos_leitura on ciclos_medicao for select to authenticated using (is_membro(tribunal_id));
drop policy if exists ciclos_admin on ciclos_medicao;
drop policy if exists ciclos_gestor on ciclos_medicao;
create policy ciclos_gestor on ciclos_medicao for all to authenticated using (ve_tribunal(tribunal_id)) with check (ve_tribunal(tribunal_id));

-- Período do tribunal (erro se o período for de outro tribunal)
create or replace function ciclo_do_tribunal(p_ciclo uuid, p_tribunal uuid) returns ciclos_medicao
language plpgsql stable security definer set search_path = public as $$
declare c ciclos_medicao;
begin
  select * into c from ciclos_medicao where id = p_ciclo and tribunal_id = p_tribunal;
  if c.id is null then raise exception 'Período de medição não encontrado neste tribunal.' using errcode = 'P0001'; end if;
  return c;
end $$;

-- ---------- Geração dos períodos (interna) e configuração pelo gestor ----------
create or replace function gerar_ciclos_tribunal(p_certame uuid, p_tribunal uuid) returns int
language plpgsql security definer set search_path = public as $$
declare cfg medicao_config; c certames; d date; v_fim_mes date; r date; n int := 0; k int; v_desde date;
begin
  select * into cfg from medicao_config where certame_id = p_certame and tribunal_id = p_tribunal;
  select * into c from certames where id = p_certame;
  if cfg.inicio is null or c.id is null then return 0; end if;
  -- refaz os períodos futuros ainda sem medição nem envio (mudança de periodicidade, prazo ou início)
  delete from ciclos_medicao x where x.certame_id = p_certame and x.tribunal_id = p_tribunal and x.abre_em > hoje_br()
     and not exists (select 1 from medicoes_quinzenais q where q.ciclo_id = x.id)
     and not exists (select 1 from ciclo_envios e where e.ciclo_id = x.id);
  v_desde := greatest(cfg.inicio, c.data_inicio, hoje_br());
  d := date_trunc('month', v_desde)::date;
  while d <= c.data_fim loop
    v_fim_mes := (d + interval '1 month - 1 day')::date;
    for k in 1..2 loop
      if cfg.periodicidade = 'quinzenal' then
        r := case when k = 1 then d + 14 else v_fim_mes end;
      else
        continue when k = 2;
        r := least(d + (extract(day from cfg.inicio)::int - 1), v_fim_mes);
      end if;
      if r >= v_desde and r <= c.data_fim then
        insert into ciclos_medicao (certame_id, tribunal_id, data_referencia, abre_em, fecha_em)
        values (p_certame, p_tribunal, r, r, r + (cfg.prazo_dias - 1))
        on conflict (certame_id, tribunal_id, data_referencia) do nothing;
        if found then n := n + 1; end if;
      end if;
    end loop;
    d := (d + interval '1 month')::date;
  end loop;
  return n;
end $$;
revoke all on function gerar_ciclos_tribunal(uuid, uuid) from public, anon, authenticated;

-- Gestor define periodicidade, prazo e primeira medição; os períodos futuros são gerados de novo
create or replace function configurar_medicao(p_certame uuid, p_tribunal uuid, p_periodicidade text, p_prazo int, p_inicio date)
returns int language plpgsql security definer set search_path = public as $$
declare c certames;
begin
  if not ve_tribunal(p_tribunal) then
    raise exception 'Apenas o gestor do Prêmio do tribunal define a medição do período.' using errcode = '42501';
  end if;
  select * into c from certames where id = p_certame;
  if c.id is null then raise exception 'Certame não encontrado.' using errcode = 'P0001'; end if;
  if p_inicio is null or p_inicio < c.data_inicio or p_inicio > c.data_fim then
    raise exception 'A primeira medição deve estar dentro do certame (% a %).', to_char(c.data_inicio, 'DD/MM/YYYY'), to_char(c.data_fim, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  insert into medicao_config (certame_id, tribunal_id, periodicidade, prazo_dias, inicio, atualizado_por, atualizado_em)
  values (p_certame, p_tribunal, p_periodicidade, p_prazo, p_inicio, auth.uid(), now())
  on conflict (certame_id, tribunal_id) do update
    set periodicidade = excluded.periodicidade, prazo_dias = excluded.prazo_dias, inicio = excluded.inicio,
        atualizado_por = excluded.atualizado_por, atualizado_em = excluded.atualizado_em;
  return gerar_ciclos_tribunal(p_certame, p_tribunal);
end $$;

drop function if exists gerar_ciclos_medicao(uuid, boolean);

-- ---------- Regras e telas: o período tem de ser do tribunal ----------
create or replace function medicoes_quinzenais_janela() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_uni uuid; v_fonte fonte_medicao_t;
begin
  if tg_op <> 'DELETE' and new.ciclo_id is not null
     and not exists (select 1 from ciclos_medicao c where c.id = new.ciclo_id and c.tribunal_id = new.tribunal_id) then
    raise exception 'O período de medição é de outro tribunal.' using errcode = 'P0001';
  end if;
  if auth.uid() is null then return coalesce(new, old); end if;
  if ve_tribunal(coalesce(new.tribunal_id, old.tribunal_id)) then
    if tg_op <> 'DELETE' then new.registrado_por := auth.uid(); end if;
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Somente o gestor do Prêmio exclui medições.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.ciclo_id is distinct from old.ciclo_id or new.data <> old.data
                           or new.tribunal_id <> old.tribunal_id or new.criterio_id <> old.criterio_id) then
    raise exception 'Medição de outro período: não pode ser alterada pela unidade.' using errcode = 'P0001';
  end if;
  select * into v_ciclo from ciclos_medicao where id = new.ciclo_id;
  if v_ciclo.id is null then
    raise exception 'A unidade registra a medição pela tela “Medição do período”, enquanto o período estiver aberto.' using errcode = 'P0001';
  end if;
  if new.data <> v_ciclo.data_referencia then
    raise exception 'A data da medição deve ser a data de referência do período (%).', to_char(v_ciclo.data_referencia, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  v_uni := minha_unidade(new.tribunal_id);
  if not ciclo_aberto(v_ciclo.id, new.tribunal_id, v_uni) then
    raise exception 'O período de medição de % está fechado (prazo: % a %). Peça ao gestor do Prêmio para reabrir.',
      to_char(v_ciclo.data_referencia, 'DD/MM/YYYY'), to_char(v_ciclo.abre_em, 'DD/MM/YYYY'), to_char(v_ciclo.fecha_em, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  v_fonte := fonte_efetiva(new.tribunal_id, new.criterio_id);
  if v_fonte <> 'manual' and new.pontuacao is distinct from (case when tg_op = 'UPDATE' then old.pontuacao end) then
    raise exception 'Critério com coleta automática (%): a pontuação não é digitada pela unidade.',
      case v_fonte when 'datajud' then 'DataJud' else 'sistema do tribunal' end using errcode = 'P0001';
  end if;
  new.registrado_por := auth.uid();
  return new;
end $$;

create or replace function unidades_do_ciclo(p_ciclo uuid)
returns table (tribunal_id uuid, unidade_id uuid, sigla text, nome text, itens int, manuais int)
language sql stable security definer set search_path = public as $$
  select a.tribunal_id, u.id, u.sigla, u.nome, count(*)::int,
         count(*) filter (where coalesce(a.fonte, k.fonte) = 'manual')::int
    from ciclos_medicao c
    join criterios k on k.certame_id = c.certame_id and k.ativo
    join acompanhamentos a on a.criterio_id = k.id and a.tribunal_id = c.tribunal_id and a.situacao <> 'nao_se_aplica'
    join unidades u on u.id = a.unidade_criterio_id
   where c.id = p_ciclo
   group by a.tribunal_id, u.id, u.sigla, u.nome
$$;
revoke all on function unidades_do_ciclo(uuid) from public, anon, authenticated;

create or replace function medicao_ciclo(p_ciclo uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_ve boolean := ve_tribunal(p_tribunal); v_uni uuid := minha_unidade(p_tribunal); v jsonb;
begin
  if not (v_ve or v_uni is not null) then raise exception 'Sem acesso a este tribunal.' using errcode = '42501'; end if;
  v_ciclo := ciclo_do_tribunal(p_ciclo, p_tribunal);
  with itens as (
    select a.criterio_id, a.unidade_criterio_id as unidade_id, coalesce(a.fonte, k.fonte) as fonte, k.fonte as fonte_padrao,
           a.situacao, a.validado_em, max_criterio_tribunal(k.id, p_tribunal) as maximo
      from acompanhamentos a join criterios k on k.id = a.criterio_id
     where a.tribunal_id = p_tribunal and k.certame_id = v_ciclo.certame_id and k.ativo
       and a.unidade_criterio_id is not null and a.situacao <> 'nao_se_aplica'
       and (v_ve or a.unidade_criterio_id = v_uni)
  ), meds as (
    select q.*, row_number() over (partition by q.criterio_id order by q.data desc) as rn
      from medicoes_quinzenais q join itens i on i.criterio_id = q.criterio_id
     where q.tribunal_id = p_tribunal and q.data <= v_ciclo.data_referencia
  )
  select jsonb_build_object(
    'ciclo', to_jsonb(v_ciclo) || jsonb_build_object('hoje', hoje_br()),
    'itens', (select coalesce(jsonb_agg(to_jsonb(i)), '[]'::jsonb) from itens i where i.maximo is not null),
    'medicoes', (select coalesce(jsonb_agg(to_jsonb(m) - 'rn' order by m.data desc), '[]'::jsonb) from meds m where m.rn <= 6),
    'envios', (select coalesce(jsonb_agg(jsonb_build_object('unidade_id', e.unidade_id, 'enviado_em', e.enviado_em, 'por', p.nome)), '[]'::jsonb)
                 from ciclo_envios e left join perfis p on p.id = e.enviado_por
                where e.ciclo_id = p_ciclo and e.tribunal_id = p_tribunal and (v_ve or e.unidade_id = v_uni)),
    'reaberturas', (select coalesce(jsonb_agg(jsonb_build_object('unidade_id', r.unidade_id, 'ate', r.ate)), '[]'::jsonb)
                      from ciclo_reaberturas r
                     where r.ciclo_id = p_ciclo and r.tribunal_id = p_tribunal and (v_ve or r.unidade_id = v_uni))
  ) into v;
  return v;
end $$;

-- Períodos do tribunal no certame + a configuração do gestor
create or replace function ciclos_tribunal(p_certame uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ve boolean := ve_tribunal(p_tribunal); v_uni uuid := minha_unidade(p_tribunal);
begin
  if not (v_ve or v_uni is not null) then raise exception 'Sem acesso a este tribunal.' using errcode = '42501'; end if;
  return jsonb_build_object('hoje', hoje_br(),
    'config', (select to_jsonb(m) - 'atualizado_por' || jsonb_build_object('atualizado_por_nome', p.nome)
                 from medicao_config m left join perfis p on p.id = m.atualizado_por
                where m.certame_id = p_certame and m.tribunal_id = p_tribunal),
    'ciclos', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'data_referencia', c.data_referencia, 'abre_em', c.abre_em, 'fecha_em', c.fecha_em,
      'unidades', (select count(*) from unidades_do_ciclo(c.id) u where (v_ve or u.unidade_id = v_uni)),
      'enviados', (select count(*) from ciclo_envios e where e.ciclo_id = c.id and e.tribunal_id = p_tribunal and (v_ve or e.unidade_id = v_uni)),
      'medicoes', (select count(*) from medicoes_quinzenais q where q.ciclo_id = c.id),
      'reaberto_ate', (select max(r.ate) from ciclo_reaberturas r where r.ciclo_id = c.id and r.tribunal_id = p_tribunal
                        and (v_ve or r.unidade_id = v_uni) and r.ate >= hoje_br())
    ) order by c.data_referencia), '[]'::jsonb)
    from ciclos_medicao c where c.certame_id = p_certame and c.tribunal_id = p_tribunal));
end $$;

create or replace function enviar_medicao_ciclo(p_ciclo uuid, p_tribunal uuid, p_unidade uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_ve boolean := ve_tribunal(p_tribunal); v_falta text[]; v_em timestamptz := now();
begin
  if not (v_ve or minha_unidade(p_tribunal) = p_unidade) then
    raise exception 'Você não pode enviar a medição desta unidade.' using errcode = '42501';
  end if;
  v_ciclo := ciclo_do_tribunal(p_ciclo, p_tribunal);
  if not v_ve and not ciclo_aberto(p_ciclo, p_tribunal, p_unidade) then
    raise exception 'O período de medição está fechado. Peça ao gestor do Prêmio para reabrir.' using errcode = 'P0001';
  end if;
  select array_agg(coalesce(nullif(trim(k.apelido), ''), k.codigo) order by k.ordem, k.codigo) into v_falta
    from acompanhamentos a join criterios k on k.id = a.criterio_id
    left join medicoes_quinzenais q on q.tribunal_id = a.tribunal_id and q.criterio_id = a.criterio_id and q.data = v_ciclo.data_referencia
   where a.tribunal_id = p_tribunal and a.unidade_criterio_id = p_unidade and k.certame_id = v_ciclo.certame_id and k.ativo
     and a.situacao <> 'nao_se_aplica' and a.validado_em is null and coalesce(a.fonte, k.fonte) = 'manual'
     and max_criterio_tribunal(k.id, p_tribunal) is not null
     and (q.id is null or q.pontuacao is null or q.expectativa_final is null or coalesce(trim(q.feedback), '') = '');
  if v_falta is not null then
    raise exception 'Preencha pontuação, expectativa e feedback de: %.', array_to_string(v_falta, ', ') using errcode = 'P0001';
  end if;
  insert into ciclo_envios (ciclo_id, tribunal_id, unidade_id, enviado_em, enviado_por)
  values (p_ciclo, p_tribunal, p_unidade, v_em, auth.uid())
  on conflict (ciclo_id, tribunal_id, unidade_id) do update set enviado_em = excluded.enviado_em, enviado_por = excluded.enviado_por;
  return v_em;
end $$;

create or replace function reabrir_ciclo(p_ciclo uuid, p_tribunal uuid, p_unidade uuid, p_ate date) returns void
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_u unidades; d record;
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio reabre o período.' using errcode = '42501'; end if;
  v_ciclo := ciclo_do_tribunal(p_ciclo, p_tribunal);
  select * into v_u from unidades where id = p_unidade and tribunal_id = p_tribunal;
  if v_u.id is null then raise exception 'Unidade não encontrada.' using errcode = 'P0001'; end if;
  if p_ate is null then
    delete from ciclo_reaberturas where ciclo_id = p_ciclo and tribunal_id = p_tribunal and unidade_id = p_unidade;
    return;
  end if;
  if p_ate < hoje_br() then raise exception 'A nova data limite não pode ser anterior a hoje.' using errcode = 'P0001'; end if;
  insert into ciclo_reaberturas (ciclo_id, tribunal_id, unidade_id, ate) values (p_ciclo, p_tribunal, p_unidade, p_ate)
  on conflict (ciclo_id, tribunal_id, unidade_id) do update set ate = excluded.ate, reaberto_por = auth.uid(), reaberto_em = now();
  for d in select * from destinatarios_unidade(p_tribunal, p_unidade) loop
    perform enfileirar_email('reabertura:' || p_ciclo || ':' || d.perfil_id || ':' || p_ate, 'reabertura', d.email, d.nome, p_ciclo, p_tribunal,
      jsonb_build_object('data_referencia', v_ciclo.data_referencia, 'ate', p_ate, 'unidade', v_u.sigla, 'unidade_nome', v_u.nome,
                         'tribunal', (select sigla from tribunais where id = p_tribunal)));
  end loop;
  perform disparar_emails();
end $$;

create or replace function lembrar_pendentes(p_ciclo uuid, p_tribunal uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; u record; d record; n int := 0; v_sigla text;
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio envia lembretes.' using errcode = '42501'; end if;
  v_ciclo := ciclo_do_tribunal(p_ciclo, p_tribunal);
  select sigla into v_sigla from tribunais where id = p_tribunal;
  for u in select * from unidades_do_ciclo(p_ciclo) x
            where not exists (select 1 from ciclo_envios e where e.ciclo_id = p_ciclo and e.tribunal_id = p_tribunal and e.unidade_id = x.unidade_id) loop
    for d in select * from destinatarios_unidade(p_tribunal, u.unidade_id) loop
      n := n + enfileirar_email('lembrete:' || p_ciclo || ':' || d.perfil_id || ':' || hoje_br(), 'lembrete', d.email, d.nome, p_ciclo, p_tribunal,
        jsonb_build_object('data_referencia', v_ciclo.data_referencia, 'abre_em', v_ciclo.abre_em,
          'fecha_em', greatest(v_ciclo.fecha_em, coalesce((select r.ate from ciclo_reaberturas r where r.ciclo_id = p_ciclo and r.tribunal_id = p_tribunal and r.unidade_id = u.unidade_id), v_ciclo.fecha_em)),
          'unidade', u.sigla, 'unidade_nome', u.nome, 'itens', u.itens, 'manuais', u.manuais, 'tribunal', v_sigla));
    end loop;
  end loop;
  perform disparar_emails();
  return n;
end $$;

grant execute on function configurar_medicao(uuid, uuid, text, int, date), ciclo_do_tribunal(uuid, uuid) to authenticated;
