-- =====================================================================
-- Coleta automática pela API Pública do DataJud (scripts/coletar-datajud.py)
-- Cada execução do coletor (verificação da chave ou coleta) fica registrada aqui, com o resultado de cada
-- indicador. O coletor roda fora do banco (GitHub Actions ou servidor do tribunal) com a chave de serviço;
-- a tela só lê. Nos critérios com fonte "DataJud" no tribunal, o coletor grava o valor do indicador na
-- medição do período aberto (medicoes_quinzenais) e a pontuação sai das faixas do item (025).
-- A chave pública da API pode ser trocada sem mudar o código: config_sistema.datajud_api_key.
-- =====================================================================
create table if not exists datajud_coletas (
  id                 uuid primary key default gen_random_uuid(),
  tribunal_id        uuid not null references tribunais(id) on delete cascade,
  certame_id         uuid references certames(id) on delete cascade,
  executada_em       timestamptz not null default now(),
  modo               text not null check (modo in ('verificacao', 'amostra', 'completo')),
  status             text not null check (status in ('ok', 'chave_invalida', 'indisponivel', 'erro')),
  mensagem           text,
  documentos_indice  bigint,          -- processos do tribunal no índice da API Pública
  processos          int,             -- processos lidos na coleta
  data_referencia    date,            -- período de medição em que os valores foram gravados
  itens              jsonb not null default '[]'::jsonb  -- [{item, nome, valor, numerador, denominador, base, regra, gravado, motivo}]
);
create index if not exists datajud_coletas_trib_idx on datajud_coletas (tribunal_id, executada_em desc);

alter table datajud_coletas enable row level security;
drop policy if exists datajud_coletas_leitura on datajud_coletas;
create policy datajud_coletas_leitura on datajud_coletas for select to authenticated
  using (is_admin() or is_membro(tribunal_id));
-- escrita só pela chave de serviço (o coletor); nenhuma política de insert/update para usuários
revoke all on datajud_coletas from anon, authenticated;
grant select on datajud_coletas to authenticated;
