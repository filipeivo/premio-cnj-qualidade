"""Importa as fichas avaliativas oficiais do Prêmio CNJ de Qualidade (CSV por tribunal) como RESULTADO FINAL.

Uso:
  python3 scripts/importar-fichas.py <ano> <arquivo.zip | pasta | planilha.xlsx> [pasta_saida]

Planilha .xlsx (edições 2019–2021): aba BASE com Inciso, Alínea, Nome, Tribunal, Máximo, Pontuação e Comentário; linhas sem máximo
(“não se aplica”) e linhas repetidas são ignoradas. Se existir supabase/data/mapa_resultados_<ano>.json ({"<Inciso>|<Alínea>": [códigos]}),
ele define quais itens cada linha cobre; sem o mapa, o requisito é achado pelo artigo e inciso.
Formato do mapa: "<Inciso>|<Alínea>" → lista de códigos; ou {"regras": [{"contem": [trechos], "itens": [códigos], "alinea": "a)"}], "padrao": [...]}
quando várias linhas da planilha têm o mesmo inciso/alínea (a 1ª regra cujos trechos aparecem no comentário/indicador vale);
ou {"itens": [...], "letras": {"b": "c", ...}} quando as letras citadas no comentário da ficha diferem das alíneas da portaria;
ou {"tipo": "penalidade" | "bonus"} para linhas de penalidade (art. 13) e ponto extra, que entram só no total; ou {"ignorar": "motivo"}.
"_ignorar_tribunais": {"SIGLA": "motivo"} descarta linhas de órgãos que não concorrem. MAPA_RESULTADOS e AJUSTES_RESULTADOS
(variáveis de ambiente) apontam outros arquivos, para teste.
Verificação com a portaria (só planilhas): máximo da linha acima do previsto para o tribunal é reduzido ao da portaria; linha sem
máximo na planilha, mas aplicável pela portaria, entra com pontuação 0; supabase/data/ajustes_resultados_<ano>.json corrige
linhas específicas. Todo ajuste fica registrado no campo fonte.

Gera, em pasta_saida (padrão: supabase/data/resultados_oficiais/, fora do controle de versão),
arquivos SQL idempotentes em lotes de tribunais (resultados_<ano>_NN.sql) e um relatório.
Cada linha da ficha vira um registro em resultados_oficiais (pontuação, máximo e comentário, como publicados).
O desdobramento por item (resultados_oficiais_itens) só é gravado quando não há ambiguidade:
  ficha       → a linha corresponde a um único item do sistema;
  inferencia  → pontuação 0 ou máxima, com máximo oficial igual à soma dos itens;
  comentario  → o comentário traz a pontuação de cada item, todos os itens são identificados,
                nenhum excede o máximo e a soma confere com o total oficial.
"""
import csv, io, json, pathlib, re, sys, zipfile
from collections import Counter

raiz = pathlib.Path(__file__).resolve().parent.parent
ANO = int(sys.argv[1])
ORIGEM = pathlib.Path(sys.argv[2])
SAIDA = pathlib.Path(sys.argv[3]) if len(sys.argv) > 3 else raiz / 'supabase/data/resultados_oficiais'
LOTE = 12  # tribunais por arquivo SQL
SUP = {'STJ', 'TST', 'STM', 'TSE'}


def ramo(s):
    if s in SUP: return 'superiores'
    if s in ('TJMMG', 'TJMRS', 'TJMSP'): return 'militar'
    if s.startswith('TJ'): return 'estadual'
    if s.startswith('TRF'): return 'federal'
    if s.startswith('TRT'): return 'trabalho'
    return 'eleitoral'


def numero(x):
    if isinstance(x, (int, float)):
        return float(x)
    x = (x or '').strip()
    if x in ('', '-'):
        return 0.0
    return float(x.replace('.', '').replace(',', '.'))


def numx(v):
    """Número de célula de planilha: valor numérico ou texto com vírgula ou ponto decimal."""
    if isinstance(v, (int, float)):
        return float(v)
    t = '' if v is None else str(v).strip()
    if t in ('', '-'):
        return 0.0
    return float(t.replace('.', '').replace(',', '.') if ',' in t else t)


def ler_xlsx():
    """Aba BASE das planilhas de resultado (2019–2021): uma linha por tribunal × critério/alínea."""
    from openpyxl import load_workbook
    ws = load_workbook(ORIGEM, read_only=True, data_only=True)['BASE']
    it = ws.iter_rows(values_only=True)
    idx = {str(c).strip(): k for k, c in enumerate(next(it)) if c}
    col = lambda r, *nomes: next((r[idx[n]] for n in nomes if n in idx), None)
    txt = lambda v: '' if v is None else str(v).replace('_x000D_', '').strip()
    vistos, linhas, ordem = set(), [], Counter()
    for k, r in enumerate(it, 2):
        sig, mx = txt(col(r, 'Tribunal')), col(r, 'Máximo')
        if not sig or tuple(r) in vistos:
            continue
        vistos.add(tuple(r))
        ordem[sig] += 1
        vazio = txt(mx) in ('', '-')
        com = txt(col(r, 'Comentário', 'Comentário Final'))
        pt = col(r, 'Pontuação')
        linhas.append({'Tribunal': sig, 'Inciso': txt(col(r, 'Inciso')), 'Alínea': txt(col(r, 'Alínea', 'Alinea')), 'Descrição': txt(col(r, 'Nome')),
                       'Ordem': ordem[sig], 'Máximo': 0.0 if vazio else numx(mx), 'Pontuação': numx(pt),
                       'Indicador': ' '.join(txt(col(r, n)) for n in ('Indicador', 'Indicador2')).strip(),
                       'Comentário': '' if com in ('0', '-') else com, '_arquivo': ORIGEM.name, '_linha': k, '_xlsx': True, '_vazio': vazio})
    return linhas


def ler_csvs():
    """Lê apenas os CSVs por tribunal (ignora consolidados e PDFs), sem extrair arquivos para o disco."""
    def aceita(nome):
        return nome.lower().endswith('.csv') and not pathlib.PurePosixPath(nome).name.lower().startswith('todos')
    if ORIGEM.is_dir():
        itens = [(str(p.relative_to(ORIGEM)), p.read_bytes()) for p in sorted(ORIGEM.rglob('*.csv')) if aceita(p.name)]
    else:
        with zipfile.ZipFile(ORIGEM) as z:
            itens = [(n, z.read(n)) for n in sorted(z.namelist()) if aceita(n)]
    linhas = []
    for nome, raw in itens:
        for k, r in enumerate(csv.DictReader(io.StringIO(raw.decode('utf-8-sig')), delimiter=';'), 1):
            r['_arquivo'] = pathlib.PurePosixPath(nome).name
            r['_linha'] = k
            linhas.append(r)
    return linhas


# ---------------------------------------------------------------- decomposição pelo comentário
PTS = r'(\d+(?:,\d+)?)\s*pontos?'


def pontos_do_comentario(txt, metas):
    txt = re.split(r'(?mi)^[ \t]*(?:Total|Pontuação total|Pontuação final)\b', txt)[0]
    if metas:
        res = {}
        for m in re.finditer(r'Meta (\d+)\b[^\n]*?' + PTS, txt):
            t = 'm' + m.group(1)
            if t in res: return None
            res[t] = float(m.group(2).replace(',', '.'))
        return res
    marc = list(re.finditer(r'(?m)^[ \t•\-]*(?:Pontuação\s+)?([a-z](?:\.\d){0,2})\)', txt))
    res = {}
    for k, m in enumerate(marc):
        seg = txt[m.end():marc[k + 1].start() if k + 1 < len(marc) else len(txt)]
        vals = re.findall(PTS, seg)
        tok = m.group(1).replace('.', '')
        if not vals or tok in res: return None
        res[tok] = float(vals[-1].replace(',', '.'))
    return res


def main():
    d = json.loads((raiz / f'supabase/data/premio_{ANO}.json').read_text(encoding='utf-8'))
    reqs = {r['codigo']: r for r in d['requisitos']}
    por_art = {(int(r['artigo']), r['inciso']): r for r in d['requisitos']}
    item_req = {i['codigo']: (r, i) for r in d['requisitos'] for i in r['itens']}
    import os
    p_mapa = pathlib.Path(os.environ.get('MAPA_RESULTADOS') or raiz / f'supabase/data/mapa_resultados_{ANO}.json')
    mapa = json.loads(p_mapa.read_text(encoding='utf-8')) if p_mapa.exists() else None
    ignorar_trib = (mapa or {}).get('_ignorar_tribunais', {})
    linhas = ler_xlsx() if ORIGEM.suffix.lower() == '.xlsx' else ler_csvs()
    p_aj = pathlib.Path(os.environ.get('AJUSTES_RESULTADOS') or raiz / f'supabase/data/ajustes_resultados_{ANO}.json')
    ajustes = {(a['tribunal'], a['inciso'], a.get('alinea', '')): a for a in json.loads(p_aj.read_text(encoding='utf-8'))['ajustes']} if p_aj.exists() else {}
    fmt = lambda v: str(int(v)) if float(v).is_integer() else str(round(v, 2)).replace('.', ',')
    st, falhas, saida = Counter(), [], {}
    for row in linhas:
        sig = row['Tribunal'].strip(); rm = ramo(sig)
        if sig in ignorar_trib:
            st[f'linha ignorada ({sig}: {ignorar_trib[sig]})'] += 1
            continue
        bruto = re.sub(r'\s+', ' ', row['Inciso'].strip())
        m = re.match(r'^Art\.?\s*(\d+)\s*[º°o]?\s*[-,]\s*([IVXL]+)(?:, ([a-z]))?$', bruto)
        inc = (f"Art. {int(m.group(1))}{'º' if int(m.group(1)) < 10 else ''}, {m.group(2)}" + (f", {m.group(3)}" if m.group(3) else '')) if m else bruto
        req = por_art.get((int(m.group(1)), m.group(2))) if m else None
        al = row['Alínea'].strip() or '-'
        cob, tipo, letras = [], 'criterio', {}
        if mapa is not None:
            ent = mapa.get(f"{row['Inciso']}|{row['Alínea']}")
            if isinstance(ent, dict) and 'ignorar' in ent:
                st['linha ignorada pelo mapa'] += 1
                continue
            if isinstance(ent, dict) and ent.get('tipo') in ('penalidade', 'bonus'):
                tipo = ent['tipo']
                pts = numero(row['Pontuação'])
                pts = -abs(pts) if tipo == 'penalidade' else abs(pts)
                if pts == 0:
                    st[f'{tipo} zerada (não gravada)'] += 1
                    continue
                st[tipo] += 1
                saida.setdefault(sig, []).append(dict(
                    inciso=bruto, alinea=al, descricao=row['Descrição'].strip() or ('Penalidade (art. 13)' if tipo == 'penalidade' else 'Ponto extra'),
                    ordem=int(row.get('Ordem') or row['_linha']), maximo=0.0, pontos=pts, comentario=row['Comentário'].strip() or None,
                    req=None, itens=[], desdobra=None, origem=None, fonte=row['_arquivo'], tipo=tipo))
                continue
            if isinstance(ent, dict) and 'regras' in ent:
                texto = ' '.join((row['Comentário'], row.get('Indicador', ''), row['Descrição'])).lower()
                regra = next((g for g in ent['regras'] if all(t.lower() in texto for t in g['contem'])), None)
                ent = regra['itens'] if regra else ent.get('padrao')
                if regra and regra.get('alinea'):
                    al = regra['alinea']
            if isinstance(ent, dict) and 'itens' in ent:
                letras, ent = ent.get('letras', {}), ent['itens']
            cods = ent
            req, cob = (item_req[cods[0]][0], [item_req[c][1] for c in cods]) if cods else (None, [])
        elif req:
            itens = [i for i in req['itens'] if i.get('ativo', True)] or req['itens']
            tok = None if al == '-' else al.rstrip(')').replace('.', '')
            if m.group(3): tok = m.group(3) + (tok or '')
            if tok is None:
                cob = itens
            else:
                cob = [i for i in itens if i['item'] == tok] \
                    or [i for i in itens if i['item'] and i['item'].startswith(tok) and i['item'][len(tok):].isdigit()] \
                    or [i for i in itens if i['item'] == re.sub(r'\d+$', '', tok)] \
                    or ([itens[0]] if len(itens) == 1 and itens[0]['item'] is None and tok == 'a' else [])
        if not req or not cob:
            falhas.append(f"{sig} · {inc} · {al}"); st['sem correspondência'] += 1

        def mx_modelo(i):
            return i['excecoes'][sig] if sig in i['excecoes'] else i['pontos'].get(rm)

        def mx(i):
            return float(mx_modelo(i) or 0)
        # só os itens que o regulamento aplica a este tribunal (ex.: Metas que não existem no segmento ficam de fora)
        cob = [i for i in cob if mx_modelo(i) is not None] or cob
        maximo, pontos = numero(row['Máximo']), numero(row['Pontuação'])
        fonte = row['_arquivo']
        if row.get('_xlsx'):
            ativos = [i for i in cob if i.get('ativo', True) and mx_modelo(i) is not None]
            jm = float(sum(mx(i) for i in ativos)) if ativos else None
            aj = ajustes.get((sig, row['Inciso'], row['Alínea']))
            if aj and pontos <= float(aj['maximo']) + 0.001:
                fonte += f" · máximo {fmt(maximo)} → {fmt(aj['maximo'])}: {aj['motivo']}"
                maximo = float(aj['maximo']); st['máximo ajustado (arquivo de ajustes)'] += 1
            elif row['_vazio']:
                if not jm:
                    continue
                maximo, pontos = jm, 0.0
                fonte += ' · sem máximo na planilha; incluída com pontuação 0 porque a portaria aplica o critério ao tribunal'
                st['linha incluída pela portaria'] += 1
            elif ((jm is None and maximo > 0) or (jm is not None and maximo > jm + 0.001)) and pontos <= (jm or 0.0) + 0.001:
                novo = jm or 0.0
                fonte += f' · máximo da planilha ({fmt(maximo)}) acima do previsto na portaria para o tribunal; ajustado para {fmt(novo)}'
                maximo = novo; st['máximo ajustado à portaria'] += 1
        desdobra, origem = None, None
        if len(cob) == 1:
            desdobra, origem = {cob[0]['codigo']: (pontos, maximo)}, 'ficha'
        elif cob and abs(maximo - sum(mx(i) for i in cob)) < 0.01 and maximo > 0:
            if pontos == 0:
                desdobra, origem = {i['codigo']: (0.0, mx(i)) for i in cob}, 'inferencia'
            elif abs(pontos - maximo) < 0.01:
                desdobra, origem = {i['codigo']: (mx(i), mx(i)) for i in cob}, 'inferencia'
            else:
                tok = {i['item']: i for i in cob}
                p = pontos_do_comentario(row['Comentário'], all((t or '').startswith('m') for t in tok))
                if p and letras:
                    p = {letras.get(t, t): v for t, v in p.items()}
                if p and set(p) == set(tok) and all(p[t] <= mx(tok[t]) + 0.01 for t in p) and abs(sum(p.values()) - pontos) < 0.01:
                    desdobra, origem = {tok[t]['codigo']: (p[t], mx(tok[t])) for t in p}, 'comentario'
        st[f'desdobramento: {origem or "não (nível da ficha)"}'] += 1
        saida.setdefault(sig, []).append(dict(
            inciso=inc, alinea=al, descricao=row['Descrição'].strip(), ordem=int(row.get('Ordem') or row['_linha']),
            maximo=maximo, pontos=pontos, comentario=row['Comentário'].strip() or None, req=req['codigo'] if req else None,
            itens=[i['codigo'] for i in cob], desdobra=desdobra, origem=origem, fonte=fonte, tipo=tipo))
    for sig, v in saida.items():
        rep_ = Counter((o['inciso'], o['alinea']) for o in v)
        for (i_, a_), n_ in rep_.items():
            if n_ > 1:
                falhas.append(f"{sig} · {i_} · {a_} aparece {n_} vezes (inciso/alínea repetidos: use regras com 'alinea' no mapa)")
                st['linhas repetidas'] += n_

    q = lambda s: 'null' if s is None else "'" + str(s).replace("'", "''") + "'"
    n = lambda v: str(int(v)) if float(v).is_integer() else repr(round(v, 2))
    SAIDA.mkdir(parents=True, exist_ok=True)
    sigs = sorted(saida)
    for b in range(0, len(sigs), LOTE):
        L = [f'-- Resultado final oficial {ANO} (fichas avaliativas do CNJ) — gerado por scripts/importar-fichas.py', 'do $$',
             'declare v_cert uuid; v_trib uuid; v_id uuid;', 'begin',
             f'select id into v_cert from certames where ano = {ANO};',
             f"if v_cert is null then raise exception 'Certame {ANO} não cadastrado.'; end if;"]
        for sig in sigs[b:b + LOTE]:
            L += [f'select id into v_trib from tribunais where sigla = {q(sig)};',
                  f"if v_trib is null then raise exception 'Tribunal {sig} não cadastrado.'; end if;",
                  'delete from resultados_oficiais where certame_id = v_cert and tribunal_id = v_trib;']
            for o in saida[sig]:
                arr = 'array[' + ', '.join(q(c) for c in o['itens']) + ']::text[]' if o['itens'] else "'{}'::text[]"
                tipo_col, tipo_val = (', tipo', f", {q(o['tipo'])}") if o.get('tipo', 'criterio') != 'criterio' else ('', '')
                L.append('insert into resultados_oficiais (certame_id, tribunal_id, requisito_id, inciso, alinea, descricao, ordem, pontuacao_maxima, pontuacao, comentario, fonte' + tipo_col + ') '
                         f"values (v_cert, v_trib, (select id from requisitos where certame_id = v_cert and codigo = {q(o['req'])}), {q(o['inciso'])}, {q(o['alinea'])}, "
                         f"{q(o['descricao'])}, {o['ordem']}, {n(o['maximo'])}, {n(o['pontos'])}, {q(o['comentario'])}, "
                         f"{q(o['fonte'])}{tipo_val}) returning id into v_id;")
                # itens cobertos pela linha da ficha (tabela associativa, migração 030)
                if o['itens']:
                    L.append('insert into resultados_oficiais_cobertura (resultado_id, criterio_id) '
                             f'select v_id, id from criterios where certame_id = v_cert and subpremio_id is null and codigo = any({arr});')
                if o['desdobra']:
                    vals = ', '.join(f"({q(c)}, {n(p)}, {n(x)})" for c, (p, x) in o['desdobra'].items())
                    L.append('insert into resultados_oficiais_itens (resultado_id, criterio_id, pontuacao, pontuacao_maxima, origem) '
                             f"select v_id, k.id, v.p, v.x, {q(o['origem'])} from (values {vals}) as v(cod, p, x) "
                             'join criterios k on k.certame_id = v_cert and k.subpremio_id is null and k.codigo = v.cod;')
        # selos concedidos: colocação no ramo/porte e lista oficial do CNJ (migração 021), recalculados a cada lote
        L.append('perform gravar_selos_concedidos(v_cert);')
        L.append('end $$;')
        (SAIDA / f'resultados_{ANO}_{b // LOTE + 1:02d}.sql').write_text('\n'.join(L) + '\n', encoding='utf-8')

    tot = {s: (sum(o['pontos'] for o in v), sum(o['maximo'] for o in v)) for s, v in saida.items()}
    rel = [f'# Importação das fichas {ANO}', f'- Tribunais: {len(saida)}', f'- Linhas da ficha: {len(linhas)}'] + \
          [f'- {k}: {v}' for k, v in sorted(st.items())] + \
          ['', '## Linhas sem correspondência'] + [f'- {f}' for f in falhas] + \
          ['', '## Totais oficiais (soma das linhas, com penalidades e pontos extras quando a planilha os traz)', '| Tribunal | Pontos | Máximo | % |', '|---|---:|---:|---:|'] + \
          [f'| {s} | {p:.2f} | {x:.2f} | {100 * p / x:.2f} |' for s, (p, x) in sorted(tot.items(), key=lambda t: -t[1][0] / t[1][1])]
    (SAIDA / f'relatorio_{ANO}.md').write_text('\n'.join(rel) + '\n', encoding='utf-8')
    print('\n'.join(rel[:12 + len(falhas)]))


main()
