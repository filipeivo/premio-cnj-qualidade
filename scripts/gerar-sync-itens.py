"""Gera uma migração que sincroniza, em bancos já existentes, requisitos e itens corrigidos em supabase/data/premio_<ano>.json
(ativo, nota, título, pontos por ramo, exceções por tribunal; teto e texto de tribunais do requisito).
Uso: python3 scripts/gerar-sync-itens.py <arquivo_migracao.sql> <codigo> [<codigo> ...]
"""
import json, pathlib, sys

raiz = pathlib.Path(__file__).resolve().parent.parent
saida, codigos = sys.argv[1], sys.argv[2:]
q = lambda s: 'null' if s is None else "'" + str(s).replace("'", "''") + "'"
n = lambda v: 'null' if v is None else (str(int(v)) if float(v).is_integer() else str(v))
cache = {}


def edicao(ano):
    if ano not in cache:
        cache[ano] = json.loads((raiz / f'supabase/data/premio_{ano}.json').read_text(encoding='utf-8'))
    return cache[ano]


L = [f'-- Gerado por scripts/gerar-sync-itens.py a partir de supabase/data/premio_<ano>.json — NÃO EDITAR À MÃO',
     '-- Correções de estrutura comprovadas pelas planilhas de resultado oficial (critério efetivamente aplicado pela Comissão).',
     'do $$', 'declare v_k uuid;', 'begin']
for cod in codigos:
    d = edicao(int(cod[:4]))
    achou = False
    for r in d['requisitos']:
        for i in r['itens']:
            if i['codigo'] != cod:
                continue
            achou = True
            L.append(f"select k.id into v_k from criterios k join certames c on c.id = k.certame_id where c.ano = {cod[:4]} and k.codigo = {q(cod)} and k.subpremio_id is null;")
            L.append('if v_k is not null then')
            L.append(f"  update criterios set ativo = {'true' if i.get('ativo', True) else 'false'}, nota = {q(i['nota'])}, titulo = {q(i['titulo'])} where id = v_k;")
            L.append('  delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;')
            for ramo, pts in i['pontos'].items():
                L.append(f"  insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, {q(ramo)}, {n(pts)}, {q(i['parametros'].get(ramo))});")
            for sig, v in i['excecoes'].items():
                motivo = 'Não se aplica a este tribunal.' if v is None else 'Pontuação máxima específica do tribunal.'
                L.append(f"  insert into criterio_tribunais (criterio_id, tribunal_id, pontuacao_maxima, motivo) values (v_k, (select id from tribunais where sigla = {q(sig)}), {n(v)}, {q(motivo)});")
            L.append('end if;')
        if r['codigo'] == cod and not any(i['codigo'] == cod for i in r['itens']):
            achou = True
            L.append(f"update requisitos r set teto = {n(r['teto'])}, tribunais_texto = {q(r['tribunais_texto'])} from certames c "
                     f"where c.id = r.certame_id and c.ano = {cod[:4]} and r.codigo = {q(cod)};")
    if not achou:
        raise SystemExit(f'código não encontrado: {cod}')
L.append('end $$;')
(raiz / 'supabase/migrations' / saida).write_text('\n'.join(L) + '\n', encoding='utf-8')
print(saida, len(L), 'linhas')
