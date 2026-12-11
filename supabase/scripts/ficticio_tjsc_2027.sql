-- =====================================================================
-- Dados fictícios de demonstração · TJSC · certame ativo (2027)
--
-- Para cada critério ativo do certame que se aplica ao TJSC (itens do Prêmio e critérios próprios dos sub-prêmios):
--   * 3 medições mensais (set, out e nov/2026) com valor do indicador (o banco pontua pelas faixas), pontuação,
--     expectativa e feedback começando por "[FICTÍCIO]";
--   * acompanhamento com a unidade responsável proposta, só onde ainda não há acompanhamento (critérios dos
--     sub-prêmios): a unidade que já responde pelo item do Prêmio aferido pelo sub-prêmio.
-- Nada que já existe é alterado. Os ids criados ficam em config_sistema('ficticio_tjsc_2027'), usados por
-- ficticio_tjsc_2027_remover.sql. Recusa rodar duas vezes.
-- =====================================================================
do $$
declare
  v_trib uuid := (select id from tribunais where sigla = 'TJSC');
  v_cert uuid := (select id from certames where ativo);
  v_meds jsonb := '[]'; v_acomps jsonb := '[]';
  k record; v_max numeric; v_tipo text; v_n int; v_f record; v_id uuid; v_uni uuid;
  v_base numeric; v_p numeric; v_val numeric; v_esp numeric; v_pts numeric; v_exp numeric; m int;
  v_meses date[] := array['2026-09-01', '2026-10-01', '2026-11-01']::date[];
begin
  if v_trib is null or v_cert is null then raise exception 'TJSC ou certame ativo não encontrado'; end if;
  if exists (select 1 from config_sistema where chave = 'ficticio_tjsc_2027') then
    raise exception 'Os dados fictícios já foram lançados (config_sistema.ficticio_tjsc_2027). Remova antes de lançar de novo.';
  end if;

  for k in
    select c.id, c.subpremio_id, c.requisito_id from criterios c
     where c.certame_id = v_cert and c.ativo and max_criterio_tribunal(c.id, v_trib) > 0
     order by c.codigo
  loop
    v_max := max_criterio_tribunal(k.id, v_trib);

    -- unidade proposta para critério de sub-prêmio sem acompanhamento: a do item do Prêmio aferido pelo sub-prêmio
    if not exists (select 1 from acompanhamentos a where a.tribunal_id = v_trib and a.criterio_id = k.id) then
      select a.unidade_criterio_id into v_uni
        from subpremios sp
        join criterios it on it.certame_id = v_cert and (it.id = sp.criterio_id or (sp.requisito_id is not null and it.requisito_id = sp.requisito_id))
        join acompanhamentos a on a.tribunal_id = v_trib and a.criterio_id = it.id and a.unidade_criterio_id is not null
       where sp.id = k.subpremio_id
       group by a.unidade_criterio_id order by count(*) desc limit 1;
      insert into acompanhamentos (tribunal_id, criterio_id, unidade_criterio_id)
      values (v_trib, k.id, v_uni) returning id into v_id;
      v_acomps := v_acomps || to_jsonb(v_id);
    end if;

    -- nível de partida e evolução determinísticos por critério (0,25 a 0,85 do máximo, subindo até 0,15)
    v_base := 0.25 + (abs(hashtext(k.id::text)) % 61) / 100.0;
    select i.tipo into v_tipo from criterio_indicadores i where i.criterio_id = k.id;
    select count(*) into v_n from criterio_faixas f where f.criterio_id = k.id
       and (f.ramo = 'estadual' or (f.ramo is null and not exists (select 1 from criterio_faixas g where g.criterio_id = k.id and g.ramo = 'estadual')));

    for m in 1..3 loop
      v_p := least(1, v_base + (m - 1) * 0.075);
      v_val := null; v_esp := null; v_pts := null; v_exp := null;
      if v_tipo in ('faixas', 'sim_nao') and v_n > 0 then
        -- valor dentro da faixa de ordem proporcional a v_p (faixas do ramo, da que pontua menos para a que pontua mais)
        select * into v_f from (
          select f.*, row_number() over (order by coalesce(f.pontos, v_max), f.ordem desc) as pos
            from criterio_faixas f where f.criterio_id = k.id
             and (f.ramo = 'estadual' or (f.ramo is null and not exists (select 1 from criterio_faixas g where g.criterio_id = k.id and g.ramo = 'estadual')))
        ) x where x.pos = greatest(1, ceil(v_p * v_n)::int);
        v_val := round(case when v_f.minimo is not null and v_f.maximo is not null then (v_f.minimo + v_f.maximo) / 2
                      when v_f.minimo is not null then v_f.minimo + case when v_f.minimo_incluso then 0 else 1 end
                      else v_f.maximo - case when v_f.maximo_incluso then 0 else 1 end end, 2);
        -- esperado ao final: a faixa seguinte (ou a mesma, se já é a melhor)
        select round(case when y.minimo is not null and y.maximo is not null then (y.minimo + y.maximo) / 2
                    when y.minimo is not null then y.minimo + case when y.minimo_incluso then 0 else 1 end
                    else y.maximo - case when y.maximo_incluso then 0 else 1 end end, 2) into v_esp
          from (select f.*, row_number() over (order by coalesce(f.pontos, v_max), f.ordem desc) as pos
                  from criterio_faixas f where f.criterio_id = k.id
                   and (f.ramo = 'estadual' or (f.ramo is null and not exists (select 1 from criterio_faixas g where g.criterio_id = k.id and g.ramo = 'estadual')))) y
         where y.pos = least(v_n, greatest(1, ceil(v_p * v_n)::int) + 1);
      else
        v_pts := least(v_max, round(v_max * v_p, 2));
        v_exp := least(v_max, round(v_max * least(1, v_p + 0.15), 2));
      end if;
      insert into medicoes (tribunal_id, criterio_id, competencia, valor_indicador, valor_esperado, pontuacao, expectativa_final, feedback)
      values (v_trib, k.id, v_meses[m], v_val, v_esp, coalesce(v_pts, 0), v_exp,
              '[FICTÍCIO] Medição de demonstração lançada em 11/12/2026 — pode ser apagada.')
      returning id into v_id;
      v_meds := v_meds || to_jsonb(v_id);
    end loop;
  end loop;

  insert into config_sistema (chave, valor)
  values ('ficticio_tjsc_2027', jsonb_build_object('criado_em', now(), 'tribunal', 'TJSC', 'certame', v_cert,
                                                   'medicoes', v_meds, 'acompanhamentos', v_acomps)::text);
  raise notice 'Lançadas % medições e % acompanhamentos novos', jsonb_array_length(v_meds), jsonb_array_length(v_acomps);
end $$;
