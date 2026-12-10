"""Gera supabase/migrations/008_metas_por_segmento.sql: sincroniza, em bancos que já têm 2025/2026, os itens de
Metas Nacionais com a composição por segmento confirmada nas fichas avaliativas (elimina o item provisório 'mx').
Uso: python3 scripts/gerar-sync-metas.py
"""
import json, pathlib

raiz = pathlib.Path(__file__).resolve().parent.parent
q = lambda s: 'null' if s is None else "'" + str(s).replace("'", "''") + "'"
n = lambda v: 'null' if v is None else (str(int(v)) if float(v).is_integer() else str(v))
L = ['-- Gerado por scripts/gerar-sync-metas.py a partir de supabase/data/premio_<ano>.json — NÃO EDITAR À MÃO',
     '-- Metas Nacionais por segmento (art. 10, IV de 2026 e art. 10, V de 2025), conforme as fichas avaliativas do CNJ.']
for ano, inc in ((2026, 'IV'), (2025, 'V')):
    d = json.loads((raiz / f'supabase/data/premio_{ano}.json').read_text(encoding='utf-8'))
    r = next(x for x in d['requisitos'] if x['codigo'] == f'{ano}.PRO.10.{inc}')
    L += ['do $$', 'declare v_cert uuid; v_req uuid; v_eixo uuid; v_k uuid;', 'begin',
          f'select id into v_cert from certames where ano = {ano};',
          'if v_cert is null then return; end if;',
          f"select id, eixo_id into v_req, v_eixo from requisitos where certame_id = v_cert and codigo = {q(r['codigo'])};",
          'if v_req is null then return; end if;',
          f"update requisitos set tribunais_texto = {q(r['tribunais_texto'])} where id = v_req;",
          '-- item provisório: removido (ou inativado, se já tiver medições)',
          f"update criterios k set ativo = false where k.certame_id = v_cert and k.codigo = '{r['codigo']}.mx' and exists (select 1 from medicoes m where m.criterio_id = k.id);",
          f"delete from criterios k where k.certame_id = v_cert and k.codigo = '{r['codigo']}.mx' and not exists (select 1 from medicoes m where m.criterio_id = k.id);"]
    for i in r['itens']:
        L.append("insert into criterios (certame_id, eixo_id, requisito_id, codigo, codigo_anterior, referencia, item, apelido, titulo, descricao, regras, comprovacao, "
                 "periodo_inicio, periodo_fim, periodo_texto, nota, temporalidade, unidade_medida, preenchimento, ordem) "
                 f"select v_cert, v_eixo, v_req, {q(i['codigo'])}, {q(i['codigo_anterior'])}, {q(i['referencia'])}, {q(i['item'])}, {q(i['apelido'])}, {q(i['titulo'])}, "
                 f"{q(i['descricao'])}, {q(i['regras'])}, {q(i['comprovacao'])}, {q(i['periodo_inicio'])}, {q(i['periodo_fim'])}, {q(i['periodo_texto'])}, {q(i['nota'])}, "
                 f"{q(i['temporalidade'])}, {q(i['unidade_medida'])}, {q(i['preenchimento'])}, {i['ordem']} "
                 f"where not exists (select 1 from criterios where certame_id = v_cert and codigo = {q(i['codigo'])} and subpremio_id is null);")
        L.append(f"update criterios set titulo = {q(i['titulo'])}, regras = {q(i['regras'])}, nota = {q(i['nota'])}, ordem = {i['ordem']}, ativo = true "
                 f"where certame_id = v_cert and codigo = {q(i['codigo'])} and subpremio_id is null returning id into v_k;")
        L.append('delete from criterio_ramos where criterio_id = v_k;')
        for ramo, pts in i['pontos'].items():
            L.append(f"insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, {q(ramo)}, {n(pts)}, {q(i['parametros'].get(ramo))});")
        L.append('delete from criterio_tribunais where criterio_id = v_k;')
        for sig, v in i['excecoes'].items():
            L.append(f"insert into criterio_tribunais (criterio_id, tribunal_id, pontuacao_maxima, motivo) values (v_k, (select id from tribunais where sigla = {q(sig)}), {n(v)}, "
                     f"{q('Meta não aplicável a este tribunal (fichas avaliativas do CNJ).' if v is None else 'Pontuação máxima específica do tribunal.')});")
    L.append('end $$;')
(raiz / 'supabase/migrations/008_metas_por_segmento.sql').write_text('\n'.join(L) + '\n', encoding='utf-8')
print('008_metas_por_segmento.sql:', len(L), 'linhas')
