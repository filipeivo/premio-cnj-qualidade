-- =====================================================================
-- Medição do período (ciclos quinzenais ou mensais) e fonte de cada critério
--
-- 1. Fonte da medição: o administrador define, por critério do certame, se a pontuação vem da unidade
--    (manual), do DataJud ou do sistema do próprio tribunal (criterios.fonte). O gestor do tribunal pode
--    trocar um critério para "sistema do tribunal" (acompanhamentos.fonte = 'tribunal'); vazio = padrão.
--    Critério automático: a unidade não digita a pontuação; registra só a expectativa e o feedback.
-- 2. Ciclos: o administrador gera os períodos do certame (dia 15 e último dia do mês, ou só o último dia),
--    cada um aberto por N dias (certames.medicao_prazo_dias). A unidade registra pontuação atual,
--    expectativa e feedback de todos os seus critérios numa só tela (/medicao/<ciclo>) e envia.
--    Fora do prazo a unidade não altera; o gestor pode reabrir para uma unidade.
-- 3. E-mails (Gmail do sistema): abertura do período, lembrete no último dia, reabertura e resumo aos
--    gestores depois do fechamento. A rotina diária (pg_cron) enfileira em emails_fila e chama a
--    Edge Function enviar-emails, que envia pelo SMTP do Gmail e marca cada e-mail como enviado.
-- A medição do período grava em medicoes_quinzenais (data = data de referência do ciclo); a última do
-- mês com pontuação alimenta medicoes (base do painel), como já faz o importador da planilha.
-- Depende de 025_indicadores.sql: item com indicador por faixas recebe o VALOR (atual e esperado) e o
-- banco calcula pontuação e expectativa; a cópia para medicoes leva o valor junto.
-- =====================================================================

-- ---------- Fonte da medição ----------
do $$ begin
  create type fonte_medicao_t as enum ('manual', 'datajud', 'tribunal');
exception when duplicate_object then null; end $$;

alter table criterios add column if not exists fonte fonte_medicao_t not null default 'manual';
alter table acompanhamentos add column if not exists fonte fonte_medicao_t;
do $$ begin
  alter table acompanhamentos add constraint acompanhamentos_fonte_chk check (fonte is null or fonte = 'tribunal');
exception when duplicate_object then null; end $$;
comment on column criterios.fonte is 'Fonte padrão da pontuação na medição do período: manual (unidade), datajud ou tribunal (sistema do tribunal).';
comment on column acompanhamentos.fonte is 'Escolha do gestor do tribunal: tribunal = coleta pelo sistema do tribunal; null = fonte padrão do critério.';

create or replace function fonte_efetiva(p_tribunal uuid, p_criterio uuid) returns fonte_medicao_t
language sql stable security definer set search_path = public as $$
  select coalesce((select a.fonte from acompanhamentos a where a.tribunal_id = p_tribunal and a.criterio_id = p_criterio),
                  (select k.fonte from criterios k where k.id = p_criterio))
$$;

-- só o gestor (ou admin) escolhe a fonte do critério no tribunal
create or replace function acompanhamentos_fonte_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or ve_tribunal(new.tribunal_id) then return new; end if;
  if (tg_op = 'INSERT' and new.fonte is not null) or (tg_op = 'UPDATE' and new.fonte is distinct from old.fonte) then
    raise exception 'Somente o gestor do Prêmio define a fonte da medição do critério.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists trg_acomp_fonte_guard on acompanhamentos;
create trigger trg_acomp_fonte_guard before insert or update on acompanhamentos
  for each row execute function acompanhamentos_fonte_guard();

-- ---------- Configuração do certame ----------
alter table certames add column if not exists medicao_periodicidade text not null default 'quinzenal';
alter table certames add column if not exists medicao_prazo_dias int not null default 3;
do $$ begin
  alter table certames add constraint certames_medicao_periodicidade_chk check (medicao_periodicidade in ('quinzenal', 'mensal'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table certames add constraint certames_medicao_prazo_chk check (medicao_prazo_dias between 1 and 15);
exception when duplicate_object then null; end $$;

-- "hoje" no horário de Brasília (prazos e rotina diária)
create or replace function hoje_br() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- ---------- Ciclos de medição ----------
create table if not exists ciclos_medicao (
  id                   uuid primary key default gen_random_uuid(),
  certame_id           uuid not null references certames(id) on delete cascade,
  data_referencia      date not null,
  abre_em              date not null,
  fecha_em             date not null,
  aviso_enviado_em     timestamptz,     -- e-mail de abertura enfileirado
  lembrete_enviado_em  timestamptz,     -- lembrete do último dia enfileirado
  resumo_enviado_em    timestamptz,     -- resumo aos gestores enfileirado (após o fechamento)
  created_at           timestamptz not null default now(),
  unique (certame_id, data_referencia),
  check (fecha_em >= abre_em)
);
create index if not exists ciclos_medicao_datas_idx on ciclos_medicao (abre_em, fecha_em);

create or replace function ciclos_medicao_validar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ini date; v_fim date;
begin
  select data_inicio, data_fim into v_ini, v_fim from certames where id = new.certame_id;
  if new.data_referencia < v_ini or new.data_referencia > v_fim then
    raise exception 'Data de referência fora do período do certame (% a %).', to_char(v_ini, 'DD/MM/YYYY'), to_char(v_fim, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and new.data_referencia <> old.data_referencia
     and exists (select 1 from medicoes_quinzenais where ciclo_id = new.id) then
    raise exception 'O período já tem medições: a data de referência não pode mudar.' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_ciclos_medicao_validar on ciclos_medicao;
create trigger trg_ciclos_medicao_validar before insert or update on ciclos_medicao
  for each row execute function ciclos_medicao_validar();

-- Reabertura do período pelo gestor, para uma unidade, até uma data
create table if not exists ciclo_reaberturas (
  ciclo_id      uuid not null references ciclos_medicao(id) on delete cascade,
  tribunal_id   uuid not null references tribunais(id) on delete cascade,
  unidade_id    uuid not null references unidades(id) on delete cascade,
  ate           date not null,
  reaberto_por  uuid references auth.users(id) on delete set null default auth.uid(),
  reaberto_em   timestamptz not null default now(),
  primary key (ciclo_id, tribunal_id, unidade_id)
);

-- Envio da medição pela unidade (a unidade pode corrigir enquanto o período estiver aberto)
create table if not exists ciclo_envios (
  ciclo_id     uuid not null references ciclos_medicao(id) on delete cascade,
  tribunal_id  uuid not null references tribunais(id) on delete cascade,
  unidade_id   uuid not null references unidades(id) on delete cascade,
  enviado_em   timestamptz not null default now(),
  enviado_por  uuid references auth.users(id) on delete set null default auth.uid(),
  primary key (ciclo_id, tribunal_id, unidade_id)
);

alter table medicoes_quinzenais add column if not exists ciclo_id uuid references ciclos_medicao(id) on delete set null;
create index if not exists medicoes_quinzenais_ciclo_idx on medicoes_quinzenais (ciclo_id);

-- Período aberto para a unidade hoje (prazo normal ou reabertura)
create or replace function ciclo_aberto(p_ciclo uuid, p_tribunal uuid, p_unidade uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ciclos_medicao c where c.id = p_ciclo and hoje_br() between c.abre_em and c.fecha_em)
      or exists (select 1 from ciclo_reaberturas r where r.ciclo_id = p_ciclo and r.tribunal_id = p_tribunal
                  and r.unidade_id = p_unidade and r.ate >= hoje_br())
$$;

-- ---------- Regras da medição do período (medicoes_quinzenais) ----------
-- Unidade: só pela tela do período, dentro do prazo, na data de referência; em critério automático
-- não digita a pontuação. Gestor/admin e rotinas (sem usuário) não têm essas restrições.
create or replace function medicoes_quinzenais_janela() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_uni uuid; v_fonte fonte_medicao_t;
begin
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
drop trigger if exists trg_medicoes_quinzenais_janela on medicoes_quinzenais;
create trigger trg_medicoes_quinzenais_janela before insert or update or delete on medicoes_quinzenais
  for each row execute function medicoes_quinzenais_janela();

-- A última medição do mês com pontuação vira a medição mensal (base do painel e do cálculo)
create or replace function medicoes_quinzenais_para_mensal() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_comp date := date_trunc('month', new.data)::date; r medicoes_quinzenais;
begin
  if new.ciclo_id is null then return null; end if;
  select q.* into r from medicoes_quinzenais q
   where q.tribunal_id = new.tribunal_id and q.criterio_id = new.criterio_id
     and q.data >= v_comp and q.data < (v_comp + interval '1 month') and q.pontuacao is not null
   order by q.data desc limit 1;
  if r.id is null then return null; end if;
  -- leva também o valor do indicador (025_indicadores): o trigger de medicoes recalcula os mesmos pontos pelas faixas
  insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final, feedback, origem, registrado_por,
                        valor_indicador, valor_esperado, ajuste_manual, justificativa_ajuste)
  values (r.tribunal_id, r.criterio_id, v_comp, r.pontuacao, r.expectativa_final, left(r.feedback, 200), r.origem, r.registrado_por,
          r.valor_indicador, r.valor_esperado, r.ajuste_manual, r.justificativa_ajuste)
  on conflict (tribunal_id, criterio_id, competencia) do update
    set pontuacao = excluded.pontuacao, expectativa_final = excluded.expectativa_final, feedback = excluded.feedback,
        origem = excluded.origem, registrado_por = excluded.registrado_por,
        valor_indicador = excluded.valor_indicador, valor_esperado = excluded.valor_esperado,
        ajuste_manual = excluded.ajuste_manual, justificativa_ajuste = excluded.justificativa_ajuste;
  return null;
end $$;
drop trigger if exists trg_medicoes_quinzenais_mensal on medicoes_quinzenais;
create trigger trg_medicoes_quinzenais_mensal after insert or update on medicoes_quinzenais
  for each row execute function medicoes_quinzenais_para_mensal();

-- ---------- RLS ----------
alter table ciclos_medicao enable row level security;
drop policy if exists ciclos_leitura on ciclos_medicao;
create policy ciclos_leitura on ciclos_medicao for select to authenticated using (true);
drop policy if exists ciclos_admin on ciclos_medicao;
create policy ciclos_admin on ciclos_medicao for all to authenticated using (is_admin()) with check (is_admin());

alter table ciclo_reaberturas enable row level security;
drop policy if exists reab_leitura on ciclo_reaberturas;
create policy reab_leitura on ciclo_reaberturas for select to authenticated
  using (ve_tribunal(tribunal_id) or unidade_id = minha_unidade(tribunal_id));

alter table ciclo_envios enable row level security;
drop policy if exists envios_leitura on ciclo_envios;
create policy envios_leitura on ciclo_envios for select to authenticated
  using (ve_tribunal(tribunal_id) or unidade_id = minha_unidade(tribunal_id));

revoke all on ciclos_medicao, ciclo_reaberturas, ciclo_envios from anon;
grant select, insert, update, delete on ciclos_medicao to authenticated;
grant select on ciclo_reaberturas, ciclo_envios to authenticated;

-- ---------- Fila de e-mails (só rotinas e a Edge Function; o admin consulta) ----------
create table if not exists emails_fila (
  id            uuid primary key default gen_random_uuid(),
  chave         text not null unique,          -- evita duplicidade (tipo:ciclo:destinatário[:dia])
  tipo          text not null check (tipo in ('abertura', 'lembrete', 'reabertura', 'resumo')),
  para          text not null,
  nome          text,
  ciclo_id      uuid references ciclos_medicao(id) on delete cascade,
  tribunal_id   uuid references tribunais(id) on delete cascade,
  dados         jsonb not null default '{}'::jsonb,
  criado_em     timestamptz not null default now(),
  reservado_em  timestamptz,
  enviado_em    timestamptz,
  tentativas    int not null default 0,
  erro          text
);
create index if not exists emails_fila_pendentes_idx on emails_fila (criado_em) where enviado_em is null;
alter table emails_fila enable row level security;
drop policy if exists emails_admin on emails_fila;
create policy emails_admin on emails_fila for select to authenticated using (is_admin());
revoke all on emails_fila from anon;
grant select on emails_fila to authenticated;

-- Configuração das rotinas (URL e chave pública da Edge Function); preenchida na implantação
create table if not exists config_sistema (chave text primary key, valor text not null);
alter table config_sistema enable row level security;
revoke all on config_sistema from anon, authenticated;

create or replace function enfileirar_email(p_chave text, p_tipo text, p_para text, p_nome text, p_ciclo uuid, p_tribunal uuid, p_dados jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if coalesce(trim(p_para), '') = '' then return 0; end if;
  insert into emails_fila (chave, tipo, para, nome, ciclo_id, tribunal_id, dados)
  values (p_chave, p_tipo, lower(trim(p_para)), p_nome, p_ciclo, p_tribunal, coalesce(p_dados, '{}'::jsonb))
  on conflict (chave) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Chama a Edge Function se houver e-mail pendente (pg_net é assíncrono: roda após o commit)
create or replace function disparar_emails() returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_chave text;
begin
  if not exists (select 1 from emails_fila where enviado_em is null and tentativas < 5) then return; end if;
  select valor into v_url from config_sistema where chave = 'emails_url';
  select valor into v_chave from config_sistema where chave = 'emails_chave';
  if v_url is null or to_regnamespace('net') is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using v_url, jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(v_chave, '')), '{}'::jsonb;
end $$;

-- Reserva um lote para envio (a Edge Function chama com a chave de serviço); evita envio em dobro
create or replace function reservar_emails(p_limite int default 40) returns setof emails_fila
language sql security definer set search_path = public as $$
  update emails_fila e set reservado_em = now(), tentativas = e.tentativas + 1
   where e.id in (select id from emails_fila
                   where enviado_em is null and tentativas < 5
                     and (reservado_em is null or reservado_em < now() - interval '10 minutes')
                   order by criado_em limit p_limite for update skip locked)
  returning e.*
$$;
revoke all on function reservar_emails(int) from public, anon, authenticated;

-- Destinatários: usuários ativos da unidade (inclui o admin vinculado a ela) e gestores do tribunal
create or replace function destinatarios_unidade(p_tribunal uuid, p_unidade uuid)
returns table (perfil_id uuid, nome text, email text) language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.email from perfis p
   where p.status = 'ativo' and p.tribunal_id = p_tribunal and p.unidade_id = p_unidade and p.papel in ('usuario', 'admin')
$$;
create or replace function destinatarios_gestores(p_tribunal uuid)
returns table (perfil_id uuid, nome text, email text) language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.email from perfis p
   where p.status = 'ativo' and p.tribunal_id = p_tribunal and p.papel in ('gestor', 'admin')
$$;
revoke all on function destinatarios_unidade(uuid, uuid), destinatarios_gestores(uuid) from public, anon, authenticated;

-- Unidades com critérios no período (e quantos itens cada uma registra)
create or replace function unidades_do_ciclo(p_ciclo uuid)
returns table (tribunal_id uuid, unidade_id uuid, sigla text, nome text, itens int, manuais int)
language sql stable security definer set search_path = public as $$
  select a.tribunal_id, u.id, u.sigla, u.nome, count(*)::int,
         count(*) filter (where coalesce(a.fonte, k.fonte) = 'manual')::int
    from ciclos_medicao c
    join criterios k on k.certame_id = c.certame_id and k.ativo
    join acompanhamentos a on a.criterio_id = k.id and a.situacao <> 'nao_se_aplica'
    join unidades u on u.id = a.unidade_criterio_id
   where c.id = p_ciclo
   group by a.tribunal_id, u.id, u.sigla, u.nome
$$;
revoke all on function unidades_do_ciclo(uuid) from public, anon, authenticated;

-- ---------- Administração dos ciclos ----------
-- Gera os períodos a partir de hoje até o fim do certame (dia 15 e último dia do mês, ou só o último dia).
-- p_substituir: apaga antes os períodos futuros ainda sem medição (útil ao mudar periodicidade ou prazo).
create or replace function gerar_ciclos_medicao(p_certame uuid, p_substituir boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare c certames; d date; v_fim_mes date; n int := 0; k int;
begin
  if not is_admin() then raise exception 'Apenas o administrador gera os períodos de medição.' using errcode = '42501'; end if;
  select * into c from certames where id = p_certame;
  if c.id is null then raise exception 'Certame não encontrado.' using errcode = 'P0001'; end if;
  if p_substituir then
    delete from ciclos_medicao x where x.certame_id = p_certame and x.abre_em > hoje_br()
       and not exists (select 1 from medicoes_quinzenais q where q.ciclo_id = x.id)
       and not exists (select 1 from ciclo_envios e where e.ciclo_id = x.id);
  end if;
  d := date_trunc('month', greatest(c.data_inicio, hoje_br()))::date;
  while d <= c.data_fim loop
    v_fim_mes := (d + interval '1 month - 1 day')::date;
    for k in 1..2 loop
      continue when k = 1 and c.medicao_periodicidade <> 'quinzenal';
      declare r date := case when k = 1 then d + 14 else v_fim_mes end;
      begin
        if r >= greatest(c.data_inicio, hoje_br()) and r <= c.data_fim then
          insert into ciclos_medicao (certame_id, data_referencia, abre_em, fecha_em)
          values (p_certame, r, r, r + (c.medicao_prazo_dias - 1))
          on conflict (certame_id, data_referencia) do nothing;
          if found then n := n + 1; end if;
        end if;
      end;
    end loop;
    d := (d + interval '1 month')::date;
  end loop;
  return n;
end $$;

-- ---------- Medição do período: dados da tela ----------
-- Itens da unidade (ou de todas, para o gestor), fonte, máximo, validação, as últimas medições de cada
-- item até a data de referência (inclui a do período) e os envios/reaberturas das unidades.
create or replace function medicao_ciclo(p_ciclo uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_ve boolean := ve_tribunal(p_tribunal); v_uni uuid := minha_unidade(p_tribunal); v jsonb;
begin
  if not (v_ve or v_uni is not null) then raise exception 'Sem acesso a este tribunal.' using errcode = '42501'; end if;
  select * into v_ciclo from ciclos_medicao where id = p_ciclo;
  if v_ciclo.id is null then raise exception 'Período de medição não encontrado.' using errcode = 'P0001'; end if;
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

-- Lista dos períodos do certame com a situação no tribunal (para o gestor: unidades que enviaram;
-- para a unidade: se ela enviou e se o período foi reaberto para ela)
create or replace function ciclos_tribunal(p_certame uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ve boolean := ve_tribunal(p_tribunal); v_uni uuid := minha_unidade(p_tribunal);
begin
  if not (v_ve or v_uni is not null) then raise exception 'Sem acesso a este tribunal.' using errcode = '42501'; end if;
  return jsonb_build_object('hoje', hoje_br(), 'ciclos', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'data_referencia', c.data_referencia, 'abre_em', c.abre_em, 'fecha_em', c.fecha_em,
      'unidades', (select count(*) from unidades_do_ciclo(c.id) u where u.tribunal_id = p_tribunal and (v_ve or u.unidade_id = v_uni)),
      'enviados', (select count(*) from ciclo_envios e where e.ciclo_id = c.id and e.tribunal_id = p_tribunal and (v_ve or e.unidade_id = v_uni)),
      'reaberto_ate', (select max(r.ate) from ciclo_reaberturas r where r.ciclo_id = c.id and r.tribunal_id = p_tribunal
                        and (v_ve or r.unidade_id = v_uni) and r.ate >= hoje_br())
    ) order by c.data_referencia), '[]'::jsonb)
    from ciclos_medicao c where c.certame_id = p_certame));
end $$;

-- Envio da medição da unidade: exige pontuação, expectativa e feedback nos critérios manuais
-- (critérios validados, automáticos e "não se aplica" não entram)
create or replace function enviar_medicao_ciclo(p_ciclo uuid, p_tribunal uuid, p_unidade uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_ve boolean := ve_tribunal(p_tribunal); v_falta text[]; v_em timestamptz := now();
begin
  if not (v_ve or minha_unidade(p_tribunal) = p_unidade) then
    raise exception 'Você não pode enviar a medição desta unidade.' using errcode = '42501';
  end if;
  select * into v_ciclo from ciclos_medicao where id = p_ciclo;
  if v_ciclo.id is null then raise exception 'Período de medição não encontrado.' using errcode = 'P0001'; end if;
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

-- Gestor reabre o período para uma unidade até uma data (null = cancela a reabertura) e avisa a unidade
create or replace function reabrir_ciclo(p_ciclo uuid, p_tribunal uuid, p_unidade uuid, p_ate date) returns void
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; v_u unidades; d record;
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio reabre o período.' using errcode = '42501'; end if;
  select * into v_ciclo from ciclos_medicao where id = p_ciclo;
  select * into v_u from unidades where id = p_unidade and tribunal_id = p_tribunal;
  if v_ciclo.id is null or v_u.id is null then raise exception 'Período ou unidade não encontrados.' using errcode = 'P0001'; end if;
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

-- Gestor lembra agora as unidades que ainda não enviaram (uma vez por dia por pessoa)
create or replace function lembrar_pendentes(p_ciclo uuid, p_tribunal uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_ciclo ciclos_medicao; u record; d record; n int := 0; v_sigla text;
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio envia lembretes.' using errcode = '42501'; end if;
  select * into v_ciclo from ciclos_medicao where id = p_ciclo;
  if v_ciclo.id is null then raise exception 'Período de medição não encontrado.' using errcode = 'P0001'; end if;
  select sigla into v_sigla from tribunais where id = p_tribunal;
  for u in select * from unidades_do_ciclo(p_ciclo) x where x.tribunal_id = p_tribunal
             and not exists (select 1 from ciclo_envios e where e.ciclo_id = p_ciclo and e.tribunal_id = p_tribunal and e.unidade_id = x.unidade_id) loop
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

-- ---------- Rotina diária (pg_cron, 6h de Brasília) ----------
-- Abertura: e-mail às unidades no 1º dia; lembrete no último dia a quem não enviou;
-- resumo aos gestores no dia seguinte ao fechamento (só períodos fechados há até 7 dias).
create or replace function processar_ciclos_medicao() returns jsonb
language plpgsql security definer set search_path = public as $$
declare c record; u record; d record; g record; v_hoje date := hoje_br(); n_ab int := 0; n_lb int := 0; n_rs int := 0;
        v_pend jsonb; v_total int; v_env int; v_sigla text;
begin
  for c in select x.* from ciclos_medicao x join certames ce on ce.id = x.certame_id and ce.ativo
            where x.abre_em <= v_hoje and x.fecha_em >= v_hoje and x.aviso_enviado_em is null loop
    for u in select * from unidades_do_ciclo(c.id) loop
      for d in select * from destinatarios_unidade(u.tribunal_id, u.unidade_id) loop
        n_ab := n_ab + enfileirar_email('abertura:' || c.id || ':' || d.perfil_id, 'abertura', d.email, d.nome, c.id, u.tribunal_id,
          jsonb_build_object('data_referencia', c.data_referencia, 'abre_em', c.abre_em, 'fecha_em', c.fecha_em,
            'unidade', u.sigla, 'unidade_nome', u.nome, 'itens', u.itens, 'manuais', u.manuais,
            'tribunal', (select sigla from tribunais where id = u.tribunal_id)));
      end loop;
    end loop;
    update ciclos_medicao set aviso_enviado_em = now() where id = c.id;
  end loop;

  for c in select x.* from ciclos_medicao x join certames ce on ce.id = x.certame_id and ce.ativo
            where x.fecha_em = v_hoje and x.lembrete_enviado_em is null loop
    for u in select * from unidades_do_ciclo(c.id) x
              where not exists (select 1 from ciclo_envios e where e.ciclo_id = c.id and e.tribunal_id = x.tribunal_id and e.unidade_id = x.unidade_id) loop
      for d in select * from destinatarios_unidade(u.tribunal_id, u.unidade_id) loop
        n_lb := n_lb + enfileirar_email('lembrete:' || c.id || ':' || d.perfil_id || ':' || v_hoje, 'lembrete', d.email, d.nome, c.id, u.tribunal_id,
          jsonb_build_object('data_referencia', c.data_referencia, 'abre_em', c.abre_em, 'fecha_em', c.fecha_em,
            'unidade', u.sigla, 'unidade_nome', u.nome, 'itens', u.itens, 'manuais', u.manuais,
            'tribunal', (select sigla from tribunais where id = u.tribunal_id)));
      end loop;
    end loop;
    update ciclos_medicao set lembrete_enviado_em = now() where id = c.id;
  end loop;

  for c in select x.* from ciclos_medicao x join certames ce on ce.id = x.certame_id and ce.ativo
            where x.fecha_em < v_hoje and x.fecha_em >= v_hoje - 7 and x.resumo_enviado_em is null loop
    for g in select distinct x.tribunal_id from unidades_do_ciclo(c.id) x loop
      select sigla into v_sigla from tribunais where id = g.tribunal_id;
      select count(*), count(e.unidade_id),
             coalesce(jsonb_agg(jsonb_build_object('sigla', x.sigla, 'nome', x.nome) order by x.sigla) filter (where e.unidade_id is null), '[]'::jsonb)
        into v_total, v_env, v_pend
        from unidades_do_ciclo(c.id) x
        left join ciclo_envios e on e.ciclo_id = c.id and e.tribunal_id = x.tribunal_id and e.unidade_id = x.unidade_id
       where x.tribunal_id = g.tribunal_id;
      for d in select * from destinatarios_gestores(g.tribunal_id) loop
        n_rs := n_rs + enfileirar_email('resumo:' || c.id || ':' || d.perfil_id, 'resumo', d.email, d.nome, c.id, g.tribunal_id,
          jsonb_build_object('data_referencia', c.data_referencia, 'abre_em', c.abre_em, 'fecha_em', c.fecha_em,
            'tribunal', v_sigla, 'unidades', v_total, 'enviados', v_env, 'pendentes', v_pend));
      end loop;
    end loop;
    update ciclos_medicao set resumo_enviado_em = now() where id = c.id;
  end loop;

  perform disparar_emails();
  return jsonb_build_object('abertura', n_ab, 'lembrete', n_lb, 'resumo', n_rs);
end $$;
revoke all on function processar_ciclos_medicao() from public, anon, authenticated;

grant execute on function medicao_ciclo(uuid, uuid), ciclos_tribunal(uuid, uuid), enviar_medicao_ciclo(uuid, uuid, uuid),
  reabrir_ciclo(uuid, uuid, uuid, date), lembrar_pendentes(uuid, uuid), gerar_ciclos_medicao(uuid, boolean),
  fonte_efetiva(uuid, uuid), ciclo_aberto(uuid, uuid, uuid), hoje_br() to authenticated;
revoke execute on function enfileirar_email(text, text, text, text, uuid, uuid, jsonb), disparar_emails() from public, anon, authenticated;

-- ---------- Agendamento (Supabase: pg_cron + pg_net) ----------
-- 6h05 de Brasília (09h05 UTC): abre/lembra/resume e dispara os e-mails;
-- de hora em hora: reenvia o que ficou pendente (falha temporária do Gmail ou lote maior que 40).
do $$ begin
  create extension if not exists pg_net;
  create extension if not exists pg_cron;
  perform cron.schedule('medicao-ciclos', '5 9 * * *', 'select public.processar_ciclos_medicao()');
  perform cron.schedule('medicao-emails', '35 * * * *', 'select public.disparar_emails()');
exception when others then
  raise notice 'Agendamento não criado (%): rode processar_ciclos_medicao() diariamente por outro meio.', sqlerrm;
end $$;
