-- =====================================================================
-- Prêmio CNJ de Qualidade — esquema de dados
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- Tipos ----------
do $$ begin
  create type papel_t as enum ('admin', 'gestor', 'usuario');
exception when duplicate_object then null; end $$;
do $$ begin
  create type status_usuario_t as enum ('pendente', 'ativo', 'inativo');
exception when duplicate_object then null; end $$;
do $$ begin
  create type temporalidade_t as enum ('mensal', 'bimestral', 'trimestral', 'semestral', 'anual', 'unica');
exception when duplicate_object then null; end $$;
do $$ begin
  create type preenchimento_t as enum ('manual', 'importacao');
exception when duplicate_object then null; end $$;
do $$ begin
  create type situacao_t as enum ('nao_iniciado', 'em_andamento', 'em_risco', 'concluido', 'nao_se_aplica');
exception when duplicate_object then null; end $$;

-- ---------- Ramos da Justiça ----------
create table if not exists ramos (
  codigo text primary key,
  nome   text not null,
  ordem  int  not null default 0
);

-- ---------- Tribunais ----------
create table if not exists tribunais (
  id             uuid primary key default gen_random_uuid(),
  sigla          text not null unique,
  nome           text not null,
  ramo           text not null references ramos(codigo),
  uf             char(2),
  porte          text check (porte in ('pequeno', 'medio', 'grande')),
  pagina_publica boolean not null default false,
  ativo          boolean not null default true,
  created_at     timestamptz not null default now()
);

-- ---------- Certames (edições anuais) ----------
create table if not exists certames (
  id              uuid primary key default gen_random_uuid(),
  ano             int  not null unique check (ano between 2000 and 2100),
  nome            text not null,
  portaria        text,
  url_regulamento text,
  data_inicio     date not null,
  data_fim        date not null,
  ativo           boolean not null default false,
  created_at      timestamptz not null default now(),
  check (data_fim >= data_inicio)
);
-- apenas um certame ativo por vez
create unique index if not exists certames_um_ativo on certames ((true)) where ativo;

create table if not exists selos (
  id                 uuid primary key default gen_random_uuid(),
  certame_id         uuid not null references certames(id) on delete cascade,
  nome               text not null,
  percentual_minimo  numeric(5,2) not null check (percentual_minimo between 0 and 100),
  ordem              int not null default 0,
  unique (certame_id, nome)
);

create table if not exists eixos (
  id         uuid primary key default gen_random_uuid(),
  certame_id uuid not null references certames(id) on delete cascade,
  nome       text not null,
  descricao  text,
  ordem      int not null default 0,
  unique (certame_id, nome)
);

-- Sub-prêmios: prêmios/rankings externos que medem critérios do Prêmio
create table if not exists subpremios (
  id          uuid primary key default gen_random_uuid(),
  certame_id  uuid not null references certames(id) on delete cascade,
  nome        text not null,
  descricao   text,
  regras      text,
  url         text,
  created_at  timestamptz not null default now(),
  unique (certame_id, nome)
);

-- Critérios (tabela fato anual)
create table if not exists criterios (
  id             uuid primary key default gen_random_uuid(),
  certame_id     uuid not null references certames(id) on delete cascade,
  eixo_id        uuid references eixos(id) on delete set null,
  subpremio_id   uuid references subpremios(id) on delete cascade, -- preenchido = critério interno de um sub-prêmio
  codigo         text not null,
  titulo         text not null,
  descricao      text,
  regras         text,
  temporalidade  temporalidade_t not null default 'anual',
  unidade_medida text not null default 'pontos',
  preenchimento  preenchimento_t not null default 'manual',
  ordem          int not null default 0,
  ativo          boolean not null default true,
  created_at     timestamptz not null default now()
);
create unique index if not exists criterios_codigo_uk
  on criterios (certame_id, codigo, coalesce(subpremio_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- vínculo do sub-prêmio com o critério principal que ele mede
alter table subpremios add column if not exists criterio_id uuid references criterios(id) on delete set null;

-- Ramos sujeitos ao critério + pontuação máxima em cada ramo
create table if not exists criterio_ramos (
  criterio_id       uuid not null references criterios(id) on delete cascade,
  ramo              text not null references ramos(codigo),
  pontuacao_maxima  numeric(8,2) not null check (pontuacao_maxima >= 0),
  primary key (criterio_id, ramo)
);

-- ---------- Unidades responsáveis de cada tribunal ----------
create table if not exists unidades (
  id                 uuid primary key default gen_random_uuid(),
  tribunal_id        uuid not null references tribunais(id) on delete cascade,
  nome               text not null,
  sigla              text not null,
  responsavel        text,
  email_responsavel  text,
  created_at         timestamptz not null default now(),
  unique (tribunal_id, sigla)
);

-- ---------- Perfis de usuário ----------
create table if not exists perfis (
  id               uuid primary key references auth.users(id) on delete cascade,
  nome             text not null,
  email            text not null,
  papel            papel_t not null default 'usuario',
  status           status_usuario_t not null default 'pendente',
  tribunal_id      uuid references tribunais(id) on delete set null,
  unidade_id       uuid references unidades(id) on delete set null,
  aprovado_por     uuid references auth.users(id) on delete set null,
  aprovado_em      timestamptz,
  created_at       timestamptz not null default now(),
  check (papel = 'admin' or tribunal_id is not null)
);
create index if not exists perfis_tribunal_idx on perfis (tribunal_id);

-- Convites: gestor libera 1 usuário por unidade; admin libera gestores
create table if not exists convites (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  papel        papel_t not null default 'usuario' check (papel in ('gestor', 'usuario')),
  tribunal_id  uuid not null references tribunais(id) on delete cascade,
  unidade_id   uuid references unidades(id) on delete cascade,
  criado_por   uuid references auth.users(id) on delete set null,
  usado_em     timestamptz,
  created_at   timestamptz not null default now(),
  check (papel = 'gestor' or unidade_id is not null)
);
create unique index if not exists convites_email_aberto on convites (lower(email)) where usado_em is null;

-- ---------- Acompanhamento de cada critério por tribunal ----------
create table if not exists acompanhamentos (
  id                      uuid primary key default gen_random_uuid(),
  tribunal_id             uuid not null references tribunais(id) on delete cascade,
  criterio_id             uuid not null references criterios(id) on delete cascade,
  unidade_criterio_id     uuid references unidades(id) on delete set null,  -- responsável pelo critério
  unidade_informacao_id   uuid references unidades(id) on delete set null,  -- responsável pela informação
  meta_pontuacao          numeric(8,2) check (meta_pontuacao >= 0),
  diagnostico             text,
  plano_acao              text,
  situacao                situacao_t not null default 'nao_iniciado',
  pontuacao_ano_anterior  numeric(8,2),
  updated_at              timestamptz not null default now(),
  updated_by              uuid references auth.users(id) on delete set null,
  unique (tribunal_id, criterio_id)
);

-- ---------- Medições mensais ----------
create table if not exists medicoes (
  id                 uuid primary key default gen_random_uuid(),
  tribunal_id        uuid not null references tribunais(id) on delete cascade,
  criterio_id        uuid not null references criterios(id) on delete cascade,
  competencia        date not null check (competencia = date_trunc('month', competencia)::date),
  pontuacao          numeric(8,2) not null check (pontuacao >= 0),
  expectativa_final  numeric(8,2) check (expectativa_final >= 0),
  feedback           varchar(200),
  origem             preenchimento_t not null default 'manual',
  registrado_por     uuid references auth.users(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tribunal_id, criterio_id, competencia)
);
create index if not exists medicoes_trib_idx on medicoes (tribunal_id, competencia);

-- ---------- Validação das medições ----------
create or replace function medicoes_validar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_ramo text; v_max numeric; v_ini date; v_fim date;
begin
  select t.ramo into v_ramo from tribunais t where t.id = new.tribunal_id;
  select cr.pontuacao_maxima into v_max
    from criterio_ramos cr where cr.criterio_id = new.criterio_id and cr.ramo = v_ramo;
  if v_max is null then
    raise exception 'Critério não se aplica ao ramo de justiça deste tribunal.' using errcode = 'P0001';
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
drop trigger if exists trg_medicoes_validar on medicoes;
create trigger trg_medicoes_validar before insert or update on medicoes
  for each row execute function medicoes_validar();

create or replace function acompanhamentos_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists trg_acomp_touch on acompanhamentos;
create trigger trg_acomp_touch before insert or update on acompanhamentos
  for each row execute function acompanhamentos_touch();

-- ---------- Limites de usuários ----------
-- até 2 gestores ativos por tribunal; 1 usuário ativo por unidade
create or replace function perfis_limites() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'ativo' and new.papel = 'gestor' then
    if (select count(*) from perfis p where p.tribunal_id = new.tribunal_id and p.papel = 'gestor'
          and p.status = 'ativo' and p.id <> new.id) >= 2 then
      raise exception 'Este tribunal já possui 2 gestores ativos.' using errcode = 'P0001';
    end if;
  end if;
  if new.status = 'ativo' and new.papel = 'usuario' then
    if new.unidade_id is null then
      raise exception 'Usuário de unidade precisa estar vinculado a uma unidade.' using errcode = 'P0001';
    end if;
    if (select count(*) from perfis p where p.unidade_id = new.unidade_id and p.papel = 'usuario'
          and p.status = 'ativo' and p.id <> new.id) >= 1 then
      raise exception 'Esta unidade já possui um usuário ativo.' using errcode = 'P0001';
    end if;
    if (select u.tribunal_id from unidades u where u.id = new.unidade_id) is distinct from new.tribunal_id then
      raise exception 'A unidade não pertence ao tribunal do usuário.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_perfis_limites on perfis;
create trigger trg_perfis_limites before insert or update on perfis
  for each row execute function perfis_limites();
