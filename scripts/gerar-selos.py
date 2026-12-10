#!/usr/bin/env python3
"""Gera supabase/migrations/029_portes_selos_oficiais.sql a partir de
   supabase/data/portes_tribunais.json (porte de cada tribunal por edição, Justiça em Números) e
   supabase/data/selos_oficiais.json (listas oficiais de premiados do CNJ, versão final).

   A migração grava os portes, a lista oficial de cada edição e recalcula selos_concedidos de todos os certames
   com resultado oficial (gravar_selos_concedidos). Uso: python3 scripts/gerar-selos.py
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / 'supabase' / 'data'
SAIDA = RAIZ / 'supabase' / 'migrations' / '029_portes_selos_oficiais.sql'
SELOS = ('Excelência', 'Diamante', 'Ouro', 'Prata')


def q(v):
    return 'null' if v is None else "'" + str(v).replace("'", "''") + "'"


def main():
    portes = json.loads((DADOS / 'portes_tribunais.json').read_text(encoding='utf-8'))
    oficiais = json.loads((DADOS / 'selos_oficiais.json').read_text(encoding='utf-8'))
    L = ['-- 029 · Porte dos tribunais por edição e listas oficiais de premiados do CNJ',
         '-- Gerado por scripts/gerar-selos.py a partir de supabase/data/portes_tribunais.json e selos_oficiais.json.',
         '-- Não edite à mão: altere os JSONs e gere de novo.', '']

    L.append('-- ---------- Porte por edição (Justiça em Números indicado no art. 14) ----------')
    ultimo = None
    for ano, e in sorted(portes['edicoes'].items()):
        fonte = f"{e['relatorio']} – {e['paginas']} – {e['url']} ({e['regra']})"
        vals = [f"({q(s)}, {q(p)})" for p in ('grande', 'medio', 'pequeno') for s in e[p]]
        L += [f'delete from tribunal_portes where certame_id = (select id from certames where ano = {ano});',
              'insert into tribunal_portes (certame_id, tribunal_id, porte, fonte)',
              f'  select c.id, t.id, v.porte, {q(fonte)}',
              f'  from (values {", ".join(vals)}) as v(sigla, porte)',
              f'  join tribunais t on t.sigla = v.sigla join certames c on c.ano = {ano}',
              '  on conflict (certame_id, tribunal_id) do update set porte = excluded.porte, fonte = excluded.fonte;', '']
        if not e['relatorio'].startswith('Provisório'):
            ultimo = (ano, e)
    if ultimo:
        ano, e = ultimo
        vals = [f"({q(s)}, {q(p)})" for p in ('grande', 'medio', 'pequeno') for s in e[p]]
        L += [f'-- porte atual do tribunal = {e["relatorio"]}',
              f'update tribunais t set porte = v.porte from (values {", ".join(vals)}) as v(sigla, porte) where t.sigla = v.sigla;', '']

    L.append('-- ---------- Listas oficiais de premiados (completas: ausente = sem selo) ----------')
    for ano, e in sorted(oficiais['edicoes'].items()):
        vals = []
        for selo in SELOS:
            for s in e.get(selo, []):
                obs = (e.get('excecoes') or {}).get(s)
                vals.append(f"({q(s)}, {q(selo)}, {q(obs)})")
        L += [f"update certames set selos_lista_fonte = {q(' | '.join(e['fontes']))}, selos_lista_nota = {q(e['nota'])} where ano = {ano};",
              f'delete from selos_lista_cnj where certame_id = (select id from certames where ano = {ano});',
              'insert into selos_lista_cnj (certame_id, tribunal_id, selo_id, observacao)',
              '  select c.id, t.id, s.id, v.obs',
              f'  from (values {", ".join(vals)}) as v(sigla, selo, obs)',
              f'  join certames c on c.ano = {ano} join tribunais t on t.sigla = v.sigla',
              '  join selos s on s.certame_id = c.id and s.nome = v.selo;', '']

    L += ['-- ---------- Selos concedidos de todos os certames com resultado oficial ----------',
          'select gravar_selos_concedidos(c.id) from certames c',
          ' where exists (select 1 from resultados_oficiais o where o.certame_id = c.id) order by c.ano;', '']
    SAIDA.write_text('\n'.join(L), encoding='utf-8')
    print(f'{SAIDA.relative_to(RAIZ)}: {len(L)} linhas')


if __name__ == '__main__':
    main()
