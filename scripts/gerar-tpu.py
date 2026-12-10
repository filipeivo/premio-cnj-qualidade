#!/usr/bin/env python3
"""Gera supabase/data/tpu/tpu.json a partir do dump oficial das Tabelas Processuais Unificadas (SGT/CNJ).

Uso:
  python3 scripts/gerar-tpu.py                    # baixa o dump Oracle/Postgres da última versão do SGT
  python3 scripts/gerar-tpu.py --arquivo dump.sql # usa um dump já baixado

O JSON compacto é usado por scripts/coletar-datajud.py para validar classes, assuntos, movimentos e
complementos tabelados (itens do art. 12, I e III, do Prêmio). Conteúdo:
  classes/assuntos/movimentos: {codigo: [ativo (0/1), nivel, folha (0/1)]}   (folha = sem filhos ativos)
  complementos: {seq_complemento: [tipo, nome]}
  complementos_movimento: {cod_movimento: [seq_complemento, ...]}
  valores_tabelados: {seq_complemento: [valor, ...]}
"""
import argparse
import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
URL = 'https://www.cnj.jus.br/sgt/enviarArquivo.php?url=85_dump_dados_oracle_postgres.sql&nome=dump_dados_oracle_postgres.sql'
TABELAS = {'ITENS', 'COMPLEMENTO', 'COMPLEMENTO_MOVIMENTO', 'COMPLEMENTO_TABELADO', 'TIPO_COMPLEMENTO'}
INSERT = re.compile(r'^INSERT INTO (\w+) \(([^)]*)\) VALUES \((.*)\);\s*$')


def valores(txt):
    """Separa a lista de VALUES respeitando aspas ('' escapado) e parênteses de funções (to_date(...))."""
    out, atual, aspas, prof, i = [], [], False, 0, 0
    while i < len(txt):
        ch = txt[i]
        if aspas:
            if ch == "'" and i + 1 < len(txt) and txt[i + 1] == "'":
                atual.append("'"); i += 2; continue
            if ch == "'":
                aspas = False
            else:
                atual.append(ch)
        elif ch == "'":
            aspas = True
        elif ch == '(':
            prof += 1; atual.append(ch)
        elif ch == ')':
            prof -= 1; atual.append(ch)
        elif ch == ',' and prof == 0:
            out.append(''.join(atual).strip()); atual = []
        else:
            atual.append(ch)
        i += 1
    out.append(''.join(atual).strip())
    return [None if v == 'NULL' else v for v in out]


def ler(caminho):
    dados = {t: [] for t in TABELAS}
    with open(caminho, encoding='latin-1') as f:
        for linha in f:
            m = INSERT.match(linha)
            if m and m.group(1) in TABELAS:
                cols = [c.strip() for c in m.group(2).split(',')]
                vals = valores(m.group(3))
                if len(vals) == len(cols):
                    dados[m.group(1)].append(dict(zip(cols, vals)))
    return dados


def montar(dados):
    itens = {}
    for r in dados['ITENS']:
        if r['tipo_item'] in ('A', 'C', 'M') and r['cod_item']:
            itens[(r['tipo_item'], int(r['cod_item']))] = (int(r['cod_item_pai']) if r['cod_item_pai'] else None, r['situacao'] == 'A')
    filhos_ativos = set()
    for (tipo, cod), (pai, ativo) in itens.items():
        if pai is not None and ativo:
            filhos_ativos.add((tipo, pai))

    def nivel(tipo, cod):
        n, atual, vistos = 1, itens.get((tipo, cod)), set()
        while atual and atual[0] is not None and atual[0] not in vistos:
            vistos.add(atual[0]); n += 1; atual = itens.get((tipo, atual[0]))
        return n

    out = {'classes': {}, 'assuntos': {}, 'movimentos': {}}
    nome = {'C': 'classes', 'A': 'assuntos', 'M': 'movimentos'}
    for (tipo, cod), (pai, ativo) in sorted(itens.items()):
        out[nome[tipo]][str(cod)] = [int(ativo), nivel(tipo, cod), int((tipo, cod) not in filhos_ativos)]

    tipos = {r['seq_tipo_complemento']: (r['desc_tipo_complemento'] or '').strip().lower() for r in dados['TIPO_COMPLEMENTO']}
    out['complementos'] = {r['seq_complemento']: [tipos.get(r['seq_tipo_complemento'], ''), (r['dsc_complemento'] or '').strip()]
                           for r in dados['COMPLEMENTO']}
    cm = {}
    for r in dados['COMPLEMENTO_MOVIMENTO']:
        cm.setdefault(r['cod_movimento'], []).append(int(r['seq_complemento']))
    out['complementos_movimento'] = {k: sorted(set(v)) for k, v in sorted(cm.items(), key=lambda x: int(x[0]))}
    vt = {}
    for r in dados['COMPLEMENTO_TABELADO']:
        vt.setdefault(r['seq_complemento'], []).append(int(r['seq_compl_tabelado']))
    out['valores_tabelados'] = {k: sorted(set(v)) for k, v in vt.items()}
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--arquivo', help='dump SQL já baixado (latin-1)')
    ap.add_argument('--saida', default=str(RAIZ / 'supabase/data/tpu/tpu.json'))
    a = ap.parse_args()
    caminho = a.arquivo
    if not caminho:
        caminho = '/tmp/tpu_dump.sql'
        print('baixando', URL, file=sys.stderr)
        urllib.request.urlretrieve(URL, caminho)
    tpu = montar(ler(caminho))
    tpu = {'gerado_em': date.today().isoformat(), 'fonte': 'SGT/CNJ – dump Oracle/Postgres da última versão', **tpu}
    Path(a.saida).parent.mkdir(parents=True, exist_ok=True)
    Path(a.saida).write_text(json.dumps(tpu, ensure_ascii=False, separators=(',', ':')))
    print({k: len(v) for k, v in tpu.items() if isinstance(v, dict)}, '->', a.saida)


if __name__ == '__main__':
    main()
