-- =====================================================================
-- Medições quinzenais (histórico detalhado do acompanhamento)
-- O tribunal acompanha os critérios a cada quinzena (pontos, expectativa e report). As medições mensais
-- (tabela medicoes) continuam sendo a base do gráfico e do cálculo; aqui fica o registro de cada quinzena,
-- com o report completo, exibido na tabela "Medições quinzenais e feedbacks" da página do critério.
-- Mesmas regras de acesso das medições: só quem pode editar o critério lê e grava; critério validado
-- pelo gestor fica bloqueado para a unidade.
-- =====================================================================
create table if not exists medicoes_quinzenais (
  id                 uuid primary key default gen_random_uuid(),
  tribunal_id        uuid not null references tribunais(id) on delete cascade,
  criterio_id        uuid not null references criterios(id) on delete cascade,
  data               date not null,
  pontuacao          numeric(8,2) check (pontuacao >= 0),
  expectativa_final  numeric(8,2) check (expectativa_final >= 0),
  feedback           text,
  origem             preenchimento_t not null default 'importacao',
  registrado_por     uuid references auth.users(id) on delete set null default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tribunal_id, criterio_id, data)
);
create index if not exists medicoes_quinzenais_crit_idx on medicoes_quinzenais (tribunal_id, criterio_id, data desc);

-- Pontuação/expectativa dentro da máxima do critério no ramo e data dentro do certame
create or replace function medicoes_quinzenais_validar() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_max numeric; v_ini date; v_fim date;
begin
  select cr.pontuacao_maxima into v_max from criterio_ramos cr join tribunais t on t.ramo = cr.ramo
   where cr.criterio_id = new.criterio_id and t.id = new.tribunal_id;
  if v_max is null then
    raise exception 'Critério não se aplica ao ramo de justiça deste tribunal.' using errcode = 'P0001';
  end if;
  if new.pontuacao > v_max or new.expectativa_final > v_max then
    raise exception 'Pontuação ou expectativa acima da máxima do critério (%).', v_max using errcode = 'P0001';
  end if;
  select c.data_inicio, c.data_fim into v_ini, v_fim from criterios k join certames c on c.id = k.certame_id where k.id = new.criterio_id;
  if new.data < v_ini or new.data > v_fim then
    raise exception 'Data fora do período do certame (% a %).', to_char(v_ini, 'DD/MM/YYYY'), to_char(v_fim, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_medicoes_quinzenais_validar on medicoes_quinzenais;
create trigger trg_medicoes_quinzenais_validar before insert or update on medicoes_quinzenais
  for each row execute function medicoes_quinzenais_validar();

-- Bloqueio após a validação do gestor (mesma função das medições mensais, 020)
drop trigger if exists trg_medicoes_quinzenais_bloqueio on medicoes_quinzenais;
create trigger trg_medicoes_quinzenais_bloqueio before insert or update or delete on medicoes_quinzenais
  for each row execute function medicoes_bloqueio_validacao();

alter table medicoes_quinzenais enable row level security;
drop policy if exists medq_leitura on medicoes_quinzenais;
create policy medq_leitura on medicoes_quinzenais for select to authenticated using (pode_editar(tribunal_id, criterio_id));
drop policy if exists medq_insert on medicoes_quinzenais;
create policy medq_insert on medicoes_quinzenais for insert to authenticated with check (pode_editar(tribunal_id, criterio_id));
drop policy if exists medq_update on medicoes_quinzenais;
create policy medq_update on medicoes_quinzenais for update to authenticated
  using (pode_editar(tribunal_id, criterio_id)) with check (pode_editar(tribunal_id, criterio_id));
drop policy if exists medq_delete on medicoes_quinzenais;
create policy medq_delete on medicoes_quinzenais for delete to authenticated using (is_admin() or is_gestor(tribunal_id));
revoke all on medicoes_quinzenais from anon;
grant select, insert, update, delete on medicoes_quinzenais to authenticated;
