-- =====================================================================
-- Integração com a view do tribunal (fonte "Sistema do tribunal")
-- O tribunal publica, a partir do seu sistema (EPROC, PJe, SAGE, data warehouse), uma tabela padronizada
-- com uma linha por critério e data:
--   tribunal (sigla) · criterio (ID do item, ex.: 2027.GOV.09.III, ou a referência "Art. 9º, III")
--   · data_referencia · valor_indicador (itens com faixas) ou pontuacao (itens sem faixas)
--   · opcionais: valor_esperado, expectativa_final, feedback, atualizado_em
-- Dois caminhos, com as mesmas conferências (Edge Function integracao-tribunal):
--   link  – o gestor cadastra a URL (CSV, JSON ou XLSX; com ou sem autenticação) e o sistema lê todo dia;
--   envio – o sistema do tribunal envia (POST) para o endereço da função com um token do tribunal.
-- Cada linha vai para o período de medição do tribunal em que a data cai (depois da data do período
-- anterior e até a data de referência; vale a mais recente). Grava só critérios com fonte "Sistema do
-- tribunal", não mexe em critério validado pelo gestor e não apaga a expectativa nem o feedback da unidade.
-- =====================================================================

-- origem das medições: coleta automática
alter type preenchimento_t add value if not exists 'tribunal';
alter type preenchimento_t add value if not exists 'datajud';

create table if not exists integracoes_tribunal (
  id                     uuid primary key default gen_random_uuid(),
  tribunal_id            uuid not null unique references tribunais(id) on delete cascade,
  url                    text check (url is null or url ~* '^https?://'),
  formato                text not null default 'auto' check (formato in ('auto', 'csv', 'json', 'xlsx')),
  auth_tipo              text not null default 'nenhuma' check (auth_tipo in ('nenhuma', 'cabecalho', 'basica')),
  auth_nome              text,        -- nome do cabeçalho (ex.: Authorization, X-Api-Key) ou usuário (autenticação básica)
  mapeamento             jsonb not null default '{}'::jsonb,   -- campo padrão -> coluna da view (nome normalizado)
  coleta_ativa           boolean not null default false,       -- leitura diária do link
  envio_token_hash       text unique, -- sha256 do token de envio (o token só é mostrado ao gerar)
  envio_token_dica       text,
  envio_token_criado_em  timestamptz,
  ultima_execucao_em     timestamptz,
  ultima_execucao_status text,
  atualizado_por         uuid references auth.users(id) on delete set null default auth.uid(),
  atualizado_em          timestamptz not null default now()
);
-- senha/token do link (nunca volta para o navegador)
create table if not exists integracao_segredos (
  integracao_id uuid primary key references integracoes_tribunal(id) on delete cascade,
  valor         text not null
);
create table if not exists integracao_execucoes (
  id            uuid primary key default gen_random_uuid(),
  integracao_id uuid not null references integracoes_tribunal(id) on delete cascade,
  tribunal_id   uuid not null references tribunais(id) on delete cascade,
  origem        text not null check (origem in ('link', 'envio', 'teste')),
  status        text not null check (status in ('ok', 'parcial', 'erro')),
  criado_em     timestamptz not null default now(),
  lidas         int not null default 0,
  gravadas      int not null default 0,
  sem_mudanca   int not null default 0,
  substituidas  int not null default 0,   -- havia linha mais recente do mesmo critério no mesmo período
  ignoradas     int not null default 0,   -- fora dos períodos, outra fonte, critério validado
  rejeitadas    int not null default 0,   -- erro no dado: critério desconhecido, valor inválido, acima do máximo…
  erro          text,
  detalhes      jsonb not null default '{}'::jsonb
);
create index if not exists integracao_execucoes_idx on integracao_execucoes (integracao_id, criado_em desc);

alter table integracoes_tribunal enable row level security;
alter table integracao_segredos enable row level security;
alter table integracao_execucoes enable row level security;
drop policy if exists integ_leitura on integracoes_tribunal;
create policy integ_leitura on integracoes_tribunal for select to authenticated using (ve_tribunal(tribunal_id));
drop policy if exists integ_exec_leitura on integracao_execucoes;
create policy integ_exec_leitura on integracao_execucoes for select to authenticated using (ve_tribunal(tribunal_id));
revoke all on integracoes_tribunal, integracao_segredos, integracao_execucoes from anon;
revoke all on integracao_segredos from authenticated;
grant select on integracoes_tribunal, integracao_execucoes to authenticated;

-- segredo das chamadas da rotina diária à Edge Function
insert into config_sistema (chave, valor) values ('coleta_segredo', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (chave) do nothing;

-- e-mail ao gestor quando o link falha dois dias seguidos
alter table emails_fila drop constraint if exists emails_fila_tipo_check;
alter table emails_fila add constraint emails_fila_tipo_check check (tipo in ('abertura', 'lembrete', 'reabertura', 'resumo', 'integracao'));

-- ---------- Gestor: configuração ----------
create or replace function salvar_integracao(p_tribunal uuid, p_url text, p_formato text, p_auth_tipo text, p_auth_nome text,
  p_auth_valor text, p_mapeamento jsonb, p_coleta_ativa boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio configura a integração.' using errcode = '42501'; end if;
  if p_coleta_ativa and coalesce(trim(p_url), '') = '' then
    raise exception 'Informe o link da view para ativar a leitura diária.' using errcode = 'P0001';
  end if;
  insert into integracoes_tribunal (tribunal_id, url, formato, auth_tipo, auth_nome, mapeamento, coleta_ativa, atualizado_por, atualizado_em)
  values (p_tribunal, nullif(trim(p_url), ''), coalesce(p_formato, 'auto'), coalesce(p_auth_tipo, 'nenhuma'), nullif(trim(p_auth_nome), ''),
          coalesce(p_mapeamento, '{}'::jsonb), coalesce(p_coleta_ativa, false), auth.uid(), now())
  on conflict (tribunal_id) do update set url = excluded.url, formato = excluded.formato, auth_tipo = excluded.auth_tipo,
    auth_nome = excluded.auth_nome, mapeamento = excluded.mapeamento, coleta_ativa = excluded.coleta_ativa,
    atualizado_por = excluded.atualizado_por, atualizado_em = excluded.atualizado_em
  returning id into v_id;
  -- p_auth_valor null = mantém o segredo gravado; '' = apaga
  if p_auth_valor is not null then
    if p_auth_valor = '' or coalesce(p_auth_tipo, 'nenhuma') = 'nenhuma' then
      delete from integracao_segredos where integracao_id = v_id;
    else
      insert into integracao_segredos (integracao_id, valor) values (v_id, p_auth_valor)
      on conflict (integracao_id) do update set valor = excluded.valor;
    end if;
  elsif coalesce(p_auth_tipo, 'nenhuma') = 'nenhuma' then
    delete from integracao_segredos where integracao_id = v_id;
  end if;
  return v_id;
end $$;

-- Há senha/token gravado? (o valor nunca é devolvido)
create or replace function integracao_tem_segredo(p_tribunal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select ve_tribunal(p_tribunal) and exists (select 1 from integracao_segredos s join integracoes_tribunal i on i.id = s.integracao_id
                                             where i.tribunal_id = p_tribunal)
$$;

-- Token para o tribunal enviar os dados (mostrado uma única vez)
create or replace function gerar_token_envio(p_tribunal uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text := 'pcq_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio gera o token.' using errcode = '42501'; end if;
  insert into integracoes_tribunal (tribunal_id, atualizado_por) values (p_tribunal, auth.uid()) on conflict (tribunal_id) do nothing;
  update integracoes_tribunal set envio_token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), envio_token_dica = right(v_token, 4),
         envio_token_criado_em = now(), atualizado_por = auth.uid(), atualizado_em = now()
   where tribunal_id = p_tribunal;
  return v_token;
end $$;

create or replace function revogar_token_envio(p_tribunal uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ve_tribunal(p_tribunal) then raise exception 'Apenas o gestor do Prêmio revoga o token.' using errcode = '42501'; end if;
  update integracoes_tribunal set envio_token_hash = null, envio_token_dica = null, envio_token_criado_em = null where tribunal_id = p_tribunal;
end $$;

-- ---------- Edge Function (chave de serviço) ----------
create or replace function integracao_para_coleta(p_integracao uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', i.id, 'tribunal_id', i.tribunal_id, 'tribunal', t.sigla, 'url', i.url, 'formato', i.formato,
           'auth_tipo', i.auth_tipo, 'auth_nome', i.auth_nome, 'auth_valor', s.valor, 'mapeamento', i.mapeamento, 'coleta_ativa', i.coleta_ativa)
    from integracoes_tribunal i join tribunais t on t.id = i.tribunal_id left join integracao_segredos s on s.integracao_id = i.id
   where i.id = p_integracao
$$;
create or replace function integracao_por_token(p_token text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from integracoes_tribunal where envio_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;

-- Normaliza referência legal para comparar ("Art. 9º, III" = "art9iii")
create or replace function norm_ref(p text) returns text
language sql immutable as $$ select lower(regexp_replace(translate(coalesce(p, ''), 'ºª°', ''), '[^a-zA-Z0-9]', '', 'g')) $$;

-- Confere e grava as linhas recebidas (já lidas e normalizadas pela Edge Function).
-- p_linhas: [{linha, tribunal, criterio, data_referencia, valor_indicador, pontuacao, valor_esperado,
--             expectativa_final, feedback, atualizado_em, erro}]
-- p_gravar = false: só confere (teste). Registra a execução e devolve o resumo.
create or replace function integracao_ingerir(p_integracao uuid, p_origem text, p_linhas jsonb, p_gravar boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_int integracoes_tribunal; v_sigla text; v_ramo text; r record; x jsonb;
  v_linha int; v_critxt text; v_valor numeric; v_pont numeric; v_vesp numeric; v_exp numeric; v_fb text; v_atu timestamptz; v_motivo text; v_crit criterios; v_data date; v_ciclo ciclos_medicao; v_ant date;
  v_fonte fonte_medicao_t; v_porvalor boolean; v_max numeric; v_valid timestamptz; q medicoes_quinzenais;
  n_lidas int := 0; n_grav int := 0; n_igual int := 0; n_subst int := 0; n_ign int := 0; n_rej int := 0;
  v_rej jsonb := '[]'::jsonb; v_status text; v_res jsonb; v_amostra jsonb := '[]'::jsonb;
begin
  select * into v_int from integracoes_tribunal where id = p_integracao;
  if v_int.id is null then raise exception 'Integração não encontrada.' using errcode = 'P0001'; end if;
  select sigla, ramo into v_sigla, v_ramo from tribunais where id = v_int.tribunal_id;

  drop table if exists _ing;
  create temp table _ing (linha int, criterio text, criterio_id uuid, rotulo text, data date, ciclo_id uuid, ciclo_ref date,
    valor numeric, pontuacao numeric, valor_esperado numeric, expectativa numeric, feedback text, atualizado_em timestamptz,
    porvalor boolean, status text, motivo text) on commit drop;

  for x in select e from jsonb_array_elements(coalesce(p_linhas, '[]'::jsonb)) e loop
    n_lidas := n_lidas + 1;
    v_crit := null; v_ciclo := null; v_data := null; v_valid := null;
    v_linha := case when x->>'linha' ~ '^[0-9]+$' then (x->>'linha')::int else n_lidas end;
    v_critxt := nullif(trim(x->>'criterio'), '');
    begin
      if x->>'erro' is not null then raise exception '%', x->>'erro'; end if;
      v_valor := (nullif(x->>'valor_indicador', ''))::numeric;
      v_pont := (nullif(x->>'pontuacao', ''))::numeric;
      v_vesp := (nullif(x->>'valor_esperado', ''))::numeric;
      v_exp := (nullif(x->>'expectativa_final', ''))::numeric;
      v_fb := nullif(trim(x->>'feedback'), '');
      v_atu := (nullif(x->>'atualizado_em', ''))::timestamptz;
      if coalesce(trim(x->>'tribunal'), '') <> '' and upper(trim(x->>'tribunal')) <> upper(v_sigla) then
        raise exception 'linha de outro tribunal (%)', x->>'tribunal';
      end if;
      if v_critxt is null then raise exception 'critério não informado'; end if;
      v_data := (nullif(x->>'data_referencia', ''))::date;
      if v_data is null then raise exception 'data de referência não informada'; end if;
      -- critério pelo ID do item; senão pela referência legal, no certame que contém a data
      select k.* into v_crit from criterios k where upper(k.codigo) = upper(v_critxt) and k.ativo order by k.subpremio_id nulls first limit 1;
      if v_crit.id is null then
        select k.* into v_crit from criterios k join certames c on c.id = k.certame_id
         where k.ativo and norm_ref(k.referencia) = norm_ref(v_critxt) and v_data between c.data_inicio and c.data_fim
         order by c.ativo desc, c.ano desc, k.subpremio_id nulls first limit 1;
      end if;
      if v_crit.id is null then raise exception 'critério % não encontrado', v_critxt; end if;
      v_max := max_criterio_tribunal(v_crit.id, v_int.tribunal_id);
      if v_max is null then raise exception 'critério % não se aplica ao tribunal', v_crit.codigo; end if;
      v_porvalor := pontuar_indicador(v_crit.id, v_int.tribunal_id, 0) is not null;
      if v_porvalor and v_valor is null then raise exception 'valor_indicador não informado (o item % é pontuado por faixas)', v_crit.codigo; end if;
      if not v_porvalor and v_pont is null then raise exception 'pontuacao não informada (o item % não tem faixas)', v_crit.codigo; end if;
      if not v_porvalor and (v_pont < 0 or v_pont > v_max) then
        raise exception 'pontuação % fora de 0 a % pts', v_pont, v_max;
      end if;
      v_fonte := fonte_efetiva(v_int.tribunal_id, v_crit.id);
      -- período: o primeiro com data de referência >= data da linha, se a linha é posterior ao período anterior
      select * into v_ciclo from ciclos_medicao c
       where c.tribunal_id = v_int.tribunal_id and c.certame_id = v_crit.certame_id and c.data_referencia >= v_data
       order by c.data_referencia limit 1;
      v_ant := (select max(c.data_referencia) from ciclos_medicao c where c.tribunal_id = v_int.tribunal_id
                 and c.certame_id = v_crit.certame_id and c.data_referencia < coalesce(v_ciclo.data_referencia, v_data));
      select a.validado_em into v_valid from acompanhamentos a where a.tribunal_id = v_int.tribunal_id and a.criterio_id = v_crit.id;
      v_motivo := case when v_fonte <> 'tribunal' then 'critério sem a fonte “Sistema do tribunal”'
                       when v_ciclo.id is null or v_data <= greatest(coalesce(v_ant, '-infinity'::date), v_ciclo.data_referencia - 31)
                         then 'data fora dos períodos de medição'
                       when v_valid is not null then 'critério validado pelo gestor' end;
      insert into _ing values (v_linha, v_critxt, v_crit.id, coalesce(nullif(trim(v_crit.apelido), ''), v_crit.codigo), v_data,
        v_ciclo.id, v_ciclo.data_referencia, v_valor, v_pont, v_vesp, v_exp, v_fb, v_atu, v_porvalor,
        case when v_motivo is null then 'ok' else 'ignorada' end, v_motivo);
    exception when others then
      insert into _ing (linha, criterio, criterio_id, data, status, motivo)
      values (v_linha, v_critxt, v_crit.id, v_data, 'rejeitada',
              case when sqlstate in ('22P02', '22008', '22007', '22003') then 'valor ou data inválidos' else sqlerrm end);
    end;
  end loop;

  -- no mesmo período vale a linha mais recente de cada critério
  update _ing i set status = 'substituida' from (
    select ctid, row_number() over (partition by criterio_id, ciclo_id order by data desc, atualizado_em desc nulls last, linha desc) as rn
      from _ing where status = 'ok') d
   where i.ctid = d.ctid and d.rn > 1;

  for r in select * from _ing where status = 'ok' order by linha loop
    select * into q from medicoes_quinzenais where tribunal_id = v_int.tribunal_id and criterio_id = r.criterio_id and data = r.ciclo_ref;
    if q.id is not null and q.origem = 'tribunal'
       and (case when r.porvalor then q.valor_indicador = r.valor else q.pontuacao = r.pontuacao end) then
      update _ing set status = 'sem_mudanca' where linha = r.linha and criterio_id = r.criterio_id;
      continue;
    end if;
    if not p_gravar then
      update _ing set status = 'gravaria' where linha = r.linha and criterio_id = r.criterio_id;
      continue;
    end if;
    begin
      insert into medicoes_quinzenais (tribunal_id, criterio_id, data, ciclo_id, origem, valor_indicador, pontuacao,
                                       valor_esperado, expectativa_final, feedback)
      values (v_int.tribunal_id, r.criterio_id, r.ciclo_ref, r.ciclo_id, 'tribunal',
              case when r.porvalor then r.valor end, case when r.porvalor then null else r.pontuacao end,
              case when r.porvalor then r.valor_esperado end, case when r.porvalor then null else r.expectativa end, r.feedback)
      on conflict (tribunal_id, criterio_id, data) do update set
        ciclo_id = excluded.ciclo_id, origem = 'tribunal',
        valor_indicador = case when r.porvalor then excluded.valor_indicador else medicoes_quinzenais.valor_indicador end,
        pontuacao = case when r.porvalor then medicoes_quinzenais.pontuacao else excluded.pontuacao end,
        -- expectativa e feedback da unidade prevalecem; a view só preenche o que estiver vazio
        valor_esperado = coalesce(medicoes_quinzenais.valor_esperado, excluded.valor_esperado),
        expectativa_final = coalesce(medicoes_quinzenais.expectativa_final, excluded.expectativa_final),
        feedback = coalesce(medicoes_quinzenais.feedback, excluded.feedback);
      update _ing set status = 'gravada' where linha = r.linha and criterio_id = r.criterio_id;
    exception when others then
      update _ing set status = 'rejeitada', motivo = sqlerrm where linha = r.linha and criterio_id = r.criterio_id;
    end;
  end loop;

  select count(*) filter (where status in ('gravada', 'gravaria')), count(*) filter (where status = 'sem_mudanca'),
         count(*) filter (where status = 'substituida'), count(*) filter (where status = 'ignorada'), count(*) filter (where status = 'rejeitada')
    into n_grav, n_igual, n_subst, n_ign, n_rej from _ing;
  select coalesce(jsonb_agg(jsonb_build_object('linha', linha, 'criterio', criterio, 'data', data, 'motivo', motivo) order by linha), '[]'::jsonb)
    into v_rej from (select * from _ing where status = 'rejeitada' order by linha limit 100) z;
  select coalesce(jsonb_agg(jsonb_build_object('linha', linha, 'criterio', rotulo, 'data', data, 'periodo', ciclo_ref,
           'valor', valor, 'pontuacao', pontuacao, 'situacao', status) order by linha), '[]'::jsonb)
    into v_amostra from (select * from _ing where status in ('gravada', 'gravaria', 'sem_mudanca') order by ciclo_ref desc, linha limit 30) z;
  v_status := case when n_rej > 0 then 'parcial' else 'ok' end;
  v_res := jsonb_build_object('lidas', n_lidas, 'gravadas', n_grav, 'sem_mudanca', n_igual, 'substituidas', n_subst,
    'ignoradas', n_ign, 'rejeitadas', n_rej, 'gravou', p_gravar,
    'rejeicoes', v_rej,
    'ignoradas_por_motivo', (select coalesce(jsonb_agg(jsonb_build_object('motivo', motivo, 'qtd', n) order by n desc), '[]'::jsonb)
                               from (select motivo, count(*) n from _ing where status = 'ignorada' group by motivo) z),
    'registros', v_amostra);
  insert into integracao_execucoes (integracao_id, tribunal_id, origem, status, lidas, gravadas, sem_mudanca, substituidas, ignoradas, rejeitadas, detalhes)
  values (p_integracao, v_int.tribunal_id, case when p_gravar then p_origem else 'teste' end, v_status,
          n_lidas, n_grav, n_igual, n_subst, n_ign, n_rej, v_res - 'registros');
  if p_gravar then
    update integracoes_tribunal set ultima_execucao_em = now(), ultima_execucao_status = v_status where id = p_integracao;
  end if;
  return v_res || jsonb_build_object('status', v_status);
end $$;

-- Falha antes de conferir as linhas (link fora do ar, formato ilegível…); no 2º dia seguido, avisa os gestores
create or replace function integracao_registrar_falha(p_integracao uuid, p_origem text, p_erro text) returns void
language plpgsql security definer set search_path = public as $$
declare v_int integracoes_tribunal; v_ant text; d record; v_sigla text;
begin
  select * into v_int from integracoes_tribunal where id = p_integracao;
  if v_int.id is null then return; end if;
  select status into v_ant from integracao_execucoes where integracao_id = p_integracao and origem = 'link'
   order by criado_em desc limit 1;
  insert into integracao_execucoes (integracao_id, tribunal_id, origem, status, erro)
  values (p_integracao, v_int.tribunal_id, p_origem, 'erro', left(p_erro, 1000));
  if p_origem <> 'teste' then
    update integracoes_tribunal set ultima_execucao_em = now(), ultima_execucao_status = 'erro' where id = p_integracao;
  end if;
  if p_origem = 'link' and v_ant = 'erro' then
    select sigla into v_sigla from tribunais where id = v_int.tribunal_id;
    for d in select * from destinatarios_gestores(v_int.tribunal_id) loop
      perform enfileirar_email('integracao:' || p_integracao || ':' || d.perfil_id || ':' || hoje_br(), 'integracao', d.email, d.nome, null,
        v_int.tribunal_id, jsonb_build_object('tribunal', v_sigla, 'url', v_int.url, 'erro', left(p_erro, 300)));
    end loop;
    perform disparar_emails();
  end if;
end $$;

revoke all on function integracao_para_coleta(uuid), integracao_por_token(text), integracao_ingerir(uuid, text, jsonb, boolean),
  integracao_registrar_falha(uuid, text, text) from public, anon, authenticated;
grant execute on function salvar_integracao(uuid, text, text, text, text, text, jsonb, boolean), integracao_tem_segredo(uuid),
  gerar_token_envio(uuid), revogar_token_envio(uuid) to authenticated;

-- ---------- Leitura diária (pg_cron, 5h30 de Brasília: antes da rotina dos períodos, às 6h05) ----------
create or replace function coletar_integracoes() returns int
language plpgsql security definer set search_path = public as $$
declare v_url text; v_chave text; v_seg text; i record; n int := 0;
begin
  select valor into v_url from config_sistema where chave = 'integracao_url';
  select valor into v_chave from config_sistema where chave = 'emails_chave';
  select valor into v_seg from config_sistema where chave = 'coleta_segredo';
  if v_url is null or to_regnamespace('net') is null then return 0; end if;
  for i in select id from integracoes_tribunal where coleta_ativa and url is not null loop
    execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 120000)'
      using v_url, jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(v_chave, ''), 'x-coleta', v_seg),
            jsonb_build_object('modo', 'cron', 'integracao_id', i.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function coletar_integracoes() from public, anon, authenticated;

do $$ begin
  perform cron.schedule('integracao-tribunal', '30 8 * * *', 'select public.coletar_integracoes()');
exception when others then
  raise notice 'Agendamento não criado (%): rode coletar_integracoes() diariamente por outro meio.', sqlerrm;
end $$;
