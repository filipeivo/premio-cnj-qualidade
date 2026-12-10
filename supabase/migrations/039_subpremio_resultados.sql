-- =====================================================================
-- 039 · Resultados históricos dos sub-prêmios por tribunal
--
-- subpremios.sigla: chave estável do sub-prêmio entre as edições (IDS, IGOV, POPRUA, CONC, IPER, VERDE, TRANSP);
--   preenchida pelo nome e, nas próximas edições (copiar_certame/seeds), herdada do sub-prêmio de mesmo nome.
-- subpremio_edicoes: cada edição publicada de um sub-prêmio (ano, indicador, unidade, máximo, fonte, códigos dos
--   critérios daquela edição).
-- subpremio_resultados: resultado de cada tribunal na edição (resultado, classificação, posição, premiação e o
--   detalhamento por critério, quando a fonte publica). Leitura: admin e membros do próprio tribunal.
-- Os dados são carregados por 040_subpremio_resultados_dados.sql (scripts/gerar-historico-subpremios.py).
-- =====================================================================
alter table subpremios add column if not exists sigla text;
update subpremios set sigla = case
    when nome ilike 'Balanço%' then 'IDS'
    when nome ilike 'iGov%' then 'IGOV'
    when nome ilike 'IPopRuaJud%' then 'POPRUA'
    when nome ilike '%Conciliar%' then 'CONC'
    when nome ilike '%Equidade Racial%' then 'IPER'
    when nome ilike '%Juízo Verde%' then 'VERDE'
    when nome ilike 'Ranking da Transparência%' then 'TRANSP'
  end
 where sigla is null;
comment on column subpremios.sigla is 'Chave do sub-prêmio entre edições (liga subpremio_edicoes/subpremio_resultados).';

create or replace function subpremios_sigla_por_nome() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sigla is null then
    new.sigla := (select s.sigla from subpremios s where s.nome = new.nome and s.sigla is not null limit 1);
  end if;
  return new;
end $$;
revoke all on function subpremios_sigla_por_nome() from public, anon, authenticated;
drop trigger if exists trg_subpremios_sigla on subpremios;
create trigger trg_subpremios_sigla before insert on subpremios for each row execute function subpremios_sigla_por_nome();

create table if not exists subpremio_edicoes (
  id            uuid primary key default gen_random_uuid(),
  sigla         text not null,
  ano           int not null check (ano between 2000 and 2100),
  edicao        text not null,
  indicador     text,
  unidade       text not null default '%',
  maximo        numeric,
  fonte         text,
  publicado_em  date,
  observacao    text,
  codigos       jsonb not null default '{}'::jsonb,   -- código do critério na edição -> nome curto
  unique (sigla, ano)
);

create table if not exists subpremio_resultados (
  edicao_id       uuid not null references subpremio_edicoes(id) on delete cascade,
  tribunal_id     uuid not null references tribunais(id) on delete cascade,
  resultado       numeric,
  maximo          numeric,                           -- só quando o máximo do tribunal difere do da edição
  classificacao   text,
  posicao         int check (posicao > 0),
  posicao_escopo  text,
  premiado        text,
  detalhes        jsonb not null default '{}'::jsonb, -- código do critério na edição -> valor
  primary key (edicao_id, tribunal_id)
);
create index if not exists subpremio_resultados_trib_idx on subpremio_resultados (tribunal_id);

alter table subpremio_edicoes enable row level security;
alter table subpremio_resultados enable row level security;
drop policy if exists subpremio_edicoes_leitura on subpremio_edicoes;
create policy subpremio_edicoes_leitura on subpremio_edicoes for select to authenticated using (true);
drop policy if exists subpremio_edicoes_admin on subpremio_edicoes;
create policy subpremio_edicoes_admin on subpremio_edicoes for all to authenticated
  using ((select is_admin())) with check ((select is_admin()));
drop policy if exists subpremio_resultados_leitura on subpremio_resultados;
create policy subpremio_resultados_leitura on subpremio_resultados for select to authenticated
  using ((select is_admin())
         or tribunal_id in (select p.tribunal_id from perfis p where p.id = (select auth.uid()) and p.status = 'ativo'));
drop policy if exists subpremio_resultados_admin on subpremio_resultados;
create policy subpremio_resultados_admin on subpremio_resultados for all to authenticated
  using ((select is_admin())) with check ((select is_admin()));
revoke all on subpremio_edicoes, subpremio_resultados from anon;
grant select on subpremio_edicoes, subpremio_resultados to authenticated;
grant insert, update, delete on subpremio_edicoes, subpremio_resultados to authenticated;
