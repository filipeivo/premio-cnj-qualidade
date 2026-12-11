#!/usr/bin/env python3
"""Gera as referências do Justiça em Números (CNJ) por item do Prêmio.

Uso: python3 scripts/gerar-referencias-jn.py <caminho do JN_*.csv> [migração de saída]

Lê o CSV do painel do Justiça em Números (separador ";", vírgula decimal, uma linha por tribunal e ano-base) e o mapa
supabase/data/referencias_jn_mapa.json (itens do Prêmio -> indicadores do JN, com a ressalva de cada grupo). Para cada
item do mapa, resolve a série (cadeia codigo_anterior nos supabase/data/premio_<ano>.json, a mesma regra do banco), de
modo que a ligação vale em todas as edições. Grava:
  - supabase/data/referencias_jn.json  (retrato conferível: indicadores, séries e valores por tribunal e ano)
  - supabase/migrations/044_referencias_jn_dados.sql, ou a migração indicada (para uma base nova, use um número novo e
    não reescreva a 044 já aplicada); idempotente: regrava a base do arquivo
Confere o teste de aceitação do mapa (IPC-Jus do TJSC) e falha se algum valor não bater.
"""
import csv
import hashlib
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
MAPA = RAIZ / 'supabase/data/referencias_jn_mapa.json'
SAIDA_JSON = RAIZ / 'supabase/data/referencias_jn.json'
SAIDA_SQL = RAIZ / 'supabase/migrations/044_referencias_jn_dados.sql'


def q(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def num(s):
    s = (s or '').strip()
    if s in ('', 'nd', '-', 'NA'):
        return None
    try:
        return float(s.replace('.', '').replace(',', '.')) if ',' in s else float(s)
    except ValueError:
        return None


def siglas_do_repo():
    """Siglas dos tribunais cadastrados pelas migrações (003 e 005)."""
    import re
    s = set()
    for f in ('003_seed_base.sql', '005_historico_granularidade.sql'):
        txt = (RAIZ / 'supabase/migrations' / f).read_text()
        for bloco in re.findall(r'insert into tribunais \(sigla[^;]*;', txt, re.S):
            s.update(re.findall(r"\(\s*'([A-Z0-9-]+)'", bloco))
    return s


def series_dos_itens():
    """codigo do item (qualquer edição) -> série, pela cadeia codigo_anterior (regra da 005)."""
    ant = {}
    for f in sorted((RAIZ / 'supabase/data').glob('premio_20[0-9][0-9].json')):
        for r in json.loads(f.read_text())['requisitos']:
            for i in r.get('itens', []):
                ant[i['codigo']] = i.get('codigo_anterior')

    def cadeia(c):
        out = [c]
        while ant.get(c) and ant[c] in ant:
            c = ant[c]
            out.append(c)
        return out

    def serie(c):
        vistos = set()
        while ant.get(c) and ant[c] in ant and c not in vistos:
            vistos.add(c)
            c = ant[c]
        return ant.get(c) or c
    return ant, serie, cadeia


def calcula(ind, linha):
    if 'formula' not in ind:
        return num(linha.get(ind['variavel']))
    v = {k: num(linha.get(k)) for k in ind['formula']}
    if any(x is None for x in v.values()):
        return None
    c = ind['codigo']
    serv = v.get('sajudp1jetr_219', 0) + v.get('sajudp2_219', 0)
    if c == 'res219_serv1':
        return v['sajudp1jetr_219'] / serv if serv else None
    cn1 = v.get('cn1', 0) + v.get('cnje', 0) + v.get('cntr', 0)
    cnt = cn1 + v.get('cn2', 0)
    if c == 'res219_cn1':
        return cn1 / cnt if cnt else None
    if c == 'res219_dif':
        return v['sajudp1jetr_219'] / serv - cn1 / cnt if serv and cnt else None
    raise SystemExit(f'fórmula desconhecida: {c}')


def main():
    if len(sys.argv) not in (2, 3):
        raise SystemExit(__doc__)
    saida_sql = Path(sys.argv[2]).resolve() if len(sys.argv) == 3 else SAIDA_SQL
    arq = Path(sys.argv[1])
    mapa = json.loads(MAPA.read_text())
    base = mapa['base']
    assert arq.name == base['arquivo'], f"o mapa espera {base['arquivo']}, veio {arq.name}"
    sha = hashlib.sha256(arq.read_bytes()).hexdigest()

    linhas = list(csv.DictReader(arq.open(encoding='utf-8-sig'), delimiter=';'))
    validos = siglas_do_repo()
    assert len(validos) >= 91, f'só {len(validos)} tribunais lidos das migrações'
    por_chave = {}
    preenchidas = lambda x: sum(1 for v in x.values() if v not in ('', 'nd'))
    for x in linhas:
        if x['sigla'] in validos:
            k = (x['sigla'], int(x['ano']))
            # o STM vem duas vezes desde 2020: como tribunal superior (linha completa) e no ramo Militar da União
            # (poucas variáveis); fica a linha mais completa
            assert k not in por_chave or k[0] == 'STM', f'linha repetida no JN: {k}'
            if k not in por_chave or preenchidas(x) > preenchidas(por_chave[k]):
                por_chave[k] = x
    sem_jn = sorted(validos - {s for s, _ in por_chave})
    assert not sem_jn, f'tribunais do repo sem linha no JN: {sem_jn}'

    ant, serie, cadeia = series_dos_itens()
    # posteriores: código -> itens que o têm como anterior (para achar até onde a cadeia de um item é só dele)
    seguintes = {}
    for k, a in ant.items():
        if a:
            seguintes.setdefault(a, []).append(k)
    indicadores, ligacoes, series = [], [], {}
    ordem = 0
    for g in mapa['grupos']:
        series_grupo = []
        for item in g['itens']:
            assert item in ant, f'item do mapa não existe nos premio_<ano>.json: {item}'
            s = serie(item)
            if s not in series_grupo:
                series_grupo.append(s)
        for o, ind in enumerate(g['indicadores']):
            ordem += 1
            indicadores.append({**{k: ind.get(k) for k in ('codigo', 'nome', 'variavel', 'unidade', 'escala', 'casas', 'sentido')},
                                'grupo': g['nome'], 'mede_igual': bool(ind.get('mede_igual')),
                                'compara_faixas': bool(ind.get('compara_faixas')), 'ressalva': g['ressalva'], 'ordem': ordem})
            faixas_em = None
            if ind.get('faixas_do_item'):
                # códigos do item em cada edição, enquanto ele não se junta a outro item do grupo
                faixas_em = []
                for c in cadeia(ind['faixas_do_item']):
                    if c != ind['faixas_do_item'] and len(seguintes.get(c, [])) > 1:
                        break
                    faixas_em.append(c)
            for s in series_grupo:
                ligacoes.append({'serie': s, 'indicador': ind['codigo'], 'ordem': o + 1, 'itens': g['itens'], 'faixas_em': faixas_em})
            vals = {}
            for (sigla, ano), x in sorted(por_chave.items()):
                v = calcula(ind, x)
                if v is not None:
                    vals.setdefault(sigla, []).append([ano, round(v * ind['escala'], 4)])
            series[ind['codigo']] = vals

    # teste de aceitação
    for sigla, por_ind in mapa['aceitacao'].items():
        for cod, esperado in por_ind.items():
            obtido = dict(series[cod].get(sigla, []))
            for ano, v in esperado.items():
                o = obtido.get(int(ano))
                assert o is not None and round(o, 1) == v, f'aceitação: {sigla} {cod} {ano}: esperado {v}, obtido {o}'
    print('aceitação ok:', ', '.join(f'{s} {c}' for s, p in mapa['aceitacao'].items() for c in p))

    total = sum(len(v) for vals in series.values() for v in vals.values())
    SAIDA_JSON.write_text(json.dumps({
        'gerado_por': 'scripts/gerar-referencias-jn.py', 'base': {**base, 'sha256': sha},
        'indicadores': indicadores, 'ligacoes': ligacoes, 'series': series}, ensure_ascii=False, indent=1) + '\n')

    out = ['-- Gerado por scripts/gerar-referencias-jn.py a partir de supabase/data/referencias_jn_mapa.json e do',
           f"-- {base['arquivo']} (sha256 {sha}) — NÃO EDITAR À MÃO",
           f"-- {len(indicadores)} indicadores, {len(ligacoes)} ligações a séries de itens, {total} valores. Idempotente: regrava a base.",
           'begin;',
           'insert into jn_bases (id, fonte, data_base, arquivo, sha256, url, observacao) values ('
           + ', '.join([q(base['id']), q(base['fonte']), q(base['data_base']) + '::date', q(base['arquivo']), q(sha), q(base['url']),
                        q(base.get('observacao'))])
           + ') on conflict (id) do update set fonte = excluded.fonte, data_base = excluded.data_base, arquivo = excluded.arquivo, '
             'sha256 = excluded.sha256, url = excluded.url, observacao = excluded.observacao;',
           '',
           'insert into jn_indicadores (codigo, grupo, nome, variavel, unidade, casas, sentido, mede_igual, compara_faixas, ressalva, ordem) values']
    out.append(',\n'.join('  (' + ', '.join([q(i['codigo']), q(i['grupo']), q(i['nome']), q(i['variavel']), q(i['unidade']), q(i['casas']),
                                             q(i['sentido']), q(i['mede_igual']), q(i['compara_faixas']), q(i['ressalva']), q(i['ordem'])]) + ')'
                          for i in indicadores))
    out.append('on conflict (codigo) do update set grupo = excluded.grupo, nome = excluded.nome, variavel = excluded.variavel, '
               'unidade = excluded.unidade, casas = excluded.casas, sentido = excluded.sentido, mede_igual = excluded.mede_igual, '
               'compara_faixas = excluded.compara_faixas, ressalva = excluded.ressalva, ordem = excluded.ordem;')
    out += ['', '-- ligação item (série) -> indicador; vale para todas as edições da série',
            f"delete from criterio_jn where indicador in ({', '.join(q(i['codigo']) for i in indicadores)});",
            'insert into criterio_jn (serie, indicador, ordem, itens, faixas_em) values']
    out.append(',\n'.join(f"  ({q(l['serie'])}, {q(l['indicador'])}, {l['ordem']}, {q(', '.join(l['itens']))}, "
                          f"{'null' if l['faixas_em'] is None else 'array[' + ', '.join(q(c) for c in l['faixas_em']) + ']'}::text[])" for l in ligacoes))
    out += [';', '', f"delete from jn_series where base_id = {q(base['id'])};"]
    for cod, vals in series.items():
        linhas_v = [f'({q(s)},{a},{v!r})' for s, lst in vals.items() for a, v in lst]
        if not linhas_v:
            continue
        out.append(f'-- {cod}: {len(vals)} tribunais, {len(linhas_v)} valores')
        out.append(f"insert into jn_series (base_id, indicador, tribunal_id, ano, valor) select {q(base['id'])}, {q(cod)}, t.id, x.ano, x.valor from (values")
        out.append(',\n'.join(linhas_v[i:i + 12] and ','.join(linhas_v[i:i + 12]) for i in range(0, len(linhas_v), 12)))
        out.append(') as x(sigla, ano, valor) join tribunais t on t.sigla = x.sigla;')
    out += ['commit;', '']
    saida_sql.write_text('\n'.join(out))
    for i in indicadores:
        print(f"{i['codigo']:13} {len(series[i['codigo']]):3} tribunais  {i['nome']}")
    print(f'{len(indicadores)} indicadores, {len(ligacoes)} ligações, {total} valores -> {saida_sql}')


if __name__ == '__main__':
    main()
