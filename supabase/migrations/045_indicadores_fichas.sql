-- 045 · Valor do indicador de cada item nas fichas avaliativas do CNJ, por tribunal e edição.
--
-- O comentário de cada linha da ficha (resultados_oficiais.comentario) traz, na maioria dos itens quantitativos, o valor
-- apurado pelo CNJ ("O IPC-Jus do tribunal é ... (85,46%)", "foi de 511 dias", "Meta 1: Cumprimento de 103,67%").
-- scripts/extrair-indicadores-fichas.py extrai esse valor para os itens da cadeia histórica (criterio_anterior_id) de um
-- item atual com indicador por faixas e grava aqui; a carga fica fora do controle de versão, como os resultados oficiais.
--
-- resultados_indicadores: uma linha por linha da ficha × item. coerente = o valor acompanha a ordem dos pontos do item
-- entre os tribunais do mesmo ramo (null quando a ficha não dá a pontuação do item); fase = 'preliminar' quando o valor
-- veio da parte preliminar de uma ficha que teve recurso; metodo = 'calculado' quando o valor foi calculado das contagens
-- publicadas na própria ficha (ex.: inspeções ÷ estabelecimentos × 12).
--
-- RPC indicador_fichas(p_tribunal, p_criterio): valores do tribunal em todas as edições anteriores do item (pela cadeia
-- criterio_anterior_id), com a pontuação do item na ficha e, para contexto, a mediana e os quartis do ramo naquela edição
-- (só agregados: nenhum valor de outro tribunal sai da função). Mesmo controle de acesso do historico_criterio.

create table if not exists resultados_indicadores (
  id uuid primary key default gen_random_uuid(),
  resultado_id uuid not null references resultados_oficiais(id) on delete cascade,
  criterio_id uuid not null references criterios(id) on delete cascade,
  tribunal_id uuid not null references tribunais(id) on delete cascade,
  certame_id uuid not null references certames(id) on delete cascade,
  valor numeric not null,
  unidade text not null,
  trecho text not null,
  metodo text not null default 'texto' check (metodo in ('texto', 'calculado')),
  fase text not null default 'final' check (fase in ('final', 'preliminar')),
  coerente boolean,
  extraido_em timestamptz not null default now(),
  unique (resultado_id, criterio_id)
);
comment on table resultados_indicadores is 'Valor do indicador de cada item extraído das fichas avaliativas do CNJ (scripts/extrair-indicadores-fichas.py).';
comment on column resultados_indicadores.trecho is 'Trecho do comentário da ficha de onde saiu o valor (para conferência).';
comment on column resultados_indicadores.coerente is 'Valor coerente com a pontuação do item entre os tribunais do ramo; null = sem pontuação do item para comparar.';
create index if not exists resultados_indicadores_trib_crit on resultados_indicadores (tribunal_id, criterio_id);
create index if not exists resultados_indicadores_crit on resultados_indicadores (criterio_id);
create index if not exists resultados_indicadores_certame on resultados_indicadores (certame_id);

alter table resultados_indicadores enable row level security;
drop policy if exists resultados_indicadores_admin on resultados_indicadores;
create policy resultados_indicadores_admin on resultados_indicadores for all to authenticated
  using ((select is_admin())) with check ((select is_admin()));
-- leitura como a das linhas da ficha: gestor do tribunal; usuário de unidade só nos itens da sua unidade
drop policy if exists resultados_indicadores_leitura on resultados_indicadores;
create policy resultados_indicadores_leitura on resultados_indicadores for select to authenticated
  using ((select is_admin())
         or tribunal_id = (select tribunal_gerido())
         or (tribunal_id, criterio_id) in (select i.tribunal_id, i.criterio_id from itens_da_minha_unidade() i));
revoke all on resultados_indicadores from anon;
grant select on resultados_indicadores to authenticated;

create or replace function indicador_fichas(p_tribunal uuid, p_criterio uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_ramo text; v jsonb;
begin
  if not is_membro(p_tribunal) or not (ve_tribunal(p_tribunal) or is_responsavel(p_tribunal, p_criterio)) then
    raise exception 'Acesso negado a este critério.' using errcode = '42501';
  end if;
  select ramo into v_ramo from tribunais where id = p_tribunal;
  with recursive cadeia as (
    select k.id, k.criterio_anterior_id, 0 as passo from criterios k where k.id = p_criterio
    union all
    select k.id, k.criterio_anterior_id, c.passo + 1 from criterios k join cadeia c on k.id = c.criterio_anterior_id where c.passo < 20
  ), linhas as (
    select ri.*, c.ano, k.codigo, k.apelido, k.referencia, ro.pontuacao, ro.pontuacao_maxima,
           (select count(*) from resultados_oficiais_cobertura x where x.resultado_id = ro.id) as itens_na_linha,
           (select oi.pontuacao from resultados_oficiais_itens oi where oi.resultado_id = ro.id and oi.criterio_id = ri.criterio_id) as pontos_item,
           (select oi.pontuacao_maxima from resultados_oficiais_itens oi where oi.resultado_id = ro.id and oi.criterio_id = ri.criterio_id) as maximo_item
      from cadeia cd
      join resultados_indicadores ri on ri.criterio_id = cd.id and ri.tribunal_id = p_tribunal
      join resultados_oficiais ro on ro.id = ri.resultado_id
      join certames c on c.id = ri.certame_id
      join criterios k on k.id = ri.criterio_id
  ), ramo as (
    select ri.criterio_id, ri.unidade,
           percentile_cont(0.5) within group (order by ri.valor) as mediana,
           percentile_cont(0.25) within group (order by ri.valor) as q1,
           percentile_cont(0.75) within group (order by ri.valor) as q3,
           count(*) as n
      from resultados_indicadores ri join tribunais t on t.id = ri.tribunal_id
     where ri.criterio_id in (select id from cadeia) and t.ramo = v_ramo and ri.coerente is not false
     group by ri.criterio_id, ri.unidade
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'ano', l.ano, 'codigo', l.codigo, 'apelido', l.apelido, 'referencia', l.referencia,
           'valor', l.valor, 'unidade', l.unidade, 'trecho', l.trecho, 'metodo', l.metodo, 'fase', l.fase, 'coerente', l.coerente,
           'pontos', case when l.itens_na_linha <= 1 then l.pontuacao else l.pontos_item end,
           'maximo', case when l.itens_na_linha <= 1 then l.pontuacao_maxima else l.maximo_item end,
           'ramo', (select jsonb_build_object('mediana', r.mediana, 'q1', r.q1, 'q3', r.q3, 'n', r.n)
                      from ramo r where r.criterio_id = l.criterio_id and r.unidade = l.unidade))
           order by l.ano), '[]'::jsonb)
    into v from linhas l;
  return v;
end $$;
revoke all on function indicador_fichas(uuid, uuid) from public, anon;
grant execute on function indicador_fichas(uuid, uuid) to authenticated;
