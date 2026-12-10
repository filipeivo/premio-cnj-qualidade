-- Penalidades e pontos extras no resultado oficial (planilhas de resultado a partir de 2024)
-- tipo = 'criterio' (linha de requisito/alínea), 'penalidade' (art. 13: pontos descontados, valor negativo)
-- ou 'bonus' (ponto extra concedido pela Comissão). Penalidade e bônus não têm máximo e entram só no total.
alter table resultados_oficiais add column if not exists tipo text not null default 'criterio';
alter table resultados_oficiais drop constraint if exists resultados_oficiais_tipo_check;
alter table resultados_oficiais add constraint resultados_oficiais_tipo_check check (tipo in ('criterio', 'penalidade', 'bonus'));
alter table resultados_oficiais drop constraint if exists resultados_oficiais_check;
alter table resultados_oficiais drop constraint if exists resultados_oficiais_pontuacao_check;
alter table resultados_oficiais drop constraint if exists resultados_oficiais_faixa_check;
-- critério: até o máximo; nota negativa só quando a portaria prevê desconto no próprio requisito (ex.: 2024, art. 10, XV – SEEU)
alter table resultados_oficiais add constraint resultados_oficiais_faixa_check check (
     (tipo = 'criterio'   and pontuacao <= pontuacao_maxima)
  or (tipo = 'penalidade' and pontuacao <= 0 and pontuacao_maxima = 0)
  or (tipo = 'bonus'      and pontuacao >= 0 and pontuacao_maxima = 0));
alter table resultados_oficiais_itens drop constraint if exists resultados_oficiais_itens_pontuacao_check;

-- painel: devolve o tipo de cada linha oficial
create or replace function painel(p_certame uuid, p_tribunal uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_membro(p_tribunal) then
    raise exception 'Acesso negado a este tribunal.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'acompanhamentos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', a.criterio_id, 'meta_pontuacao', a.meta_pontuacao, 'situacao', a.situacao,
        'unidade_criterio_id', a.unidade_criterio_id, 'unidade_informacao_id', a.unidade_informacao_id))
      from acompanhamentos a join criterios k on k.id = a.criterio_id
      where a.tribunal_id = p_tribunal and k.certame_id = p_certame), '[]'::jsonb),
    'medicoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'criterio_id', m.criterio_id, 'competencia', m.competencia,
        'pontuacao', m.pontuacao, 'expectativa_final', m.expectativa_final) order by m.competencia)
      from medicoes m join criterios k on k.id = m.criterio_id
      where m.tribunal_id = p_tribunal and k.certame_id = p_certame), '[]'::jsonb),
    'unidades', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'sigla', u.sigla, 'nome', u.nome) order by u.sigla)
      from unidades u where u.tribunal_id = p_tribunal), '[]'::jsonb),
    'oficiais', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'tipo', o.tipo, 'requisito_id', o.requisito_id, 'inciso', o.inciso, 'alinea', o.alinea, 'descricao', o.descricao,
        'maximo', o.pontuacao_maxima, 'pontuacao', o.pontuacao, 'comentario', o.comentario, 'criterios', to_jsonb(o.criterios),
        'itens', coalesce((select jsonb_agg(jsonb_build_object('criterio_id', i.criterio_id, 'pontuacao', i.pontuacao,
                                                                'maximo', i.pontuacao_maxima, 'origem', i.origem))
                           from resultados_oficiais_itens i where i.resultado_id = o.id), '[]'::jsonb)
      ) order by o.ordem, o.inciso, o.alinea)
      from resultados_oficiais o where o.tribunal_id = p_tribunal and o.certame_id = p_certame), '[]'::jsonb)
  );
end $$;
