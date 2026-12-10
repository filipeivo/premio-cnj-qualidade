"""Gera, a partir de supabase/data/premio_<ano>.json:
   - supabase/migrations/<nn>_seed_<ano>.sql (certame granular + selos por categoria + vínculo com a edição seguinte)
     2027: 010_detalha_2027.sql, que converte o certame 2027 já existente (004, um critério por requisito) no registro
     por item, atualizando no lugar o que tem o mesmo código e desativando/removendo o que deixou de existir
   - supabase/data/premio_<ano>.xlsx         (planilha no formato da planilha-base, estendida a todos os ramos)
Uso: python3 scripts/gerar-seed-edicao.py 2027 | 2026 | 2025
"""
import json, pathlib, datetime, sys

ANO = int(sys.argv[1]) if len(sys.argv) > 1 else 2026
MIGRACAO = {2027: '010_detalha_2027.sql', 2026: '006_seed_2026.sql', 2025: '007_seed_2025.sql',
            2024: '011_seed_2024.sql', 2023: '012_seed_2023.sql', 2022: '013_seed_2022.sql',
            2021: '020a_seed_2021.sql', 2020: '020b_seed_2020.sql', 2019: '020c_seed_2019.sql'}[ANO]
raiz = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((raiz / f'supabase/data/premio_{ANO}.json').read_text(encoding='utf-8'))
RAMOS = ['estadual', 'federal', 'trabalho', 'eleitoral', 'militar', 'superiores']
NOME_RAMO = {'estadual': 'Estadual', 'federal': 'Federal', 'trabalho': 'Trabalho', 'eleitoral': 'Eleitoral', 'militar': 'Militar', 'superiores': 'Superiores'}


def q(s):
    return 'null' if s is None else "'" + str(s).replace("'", "''") + "'"


def n(v):
    return 'null' if v is None else (str(int(v)) if float(v).is_integer() else str(v))


c = d['certame']


def sql_itens(r, eixo):
    """Comandos que gravam (inserindo ou atualizando no lugar) os itens de um requisito; v_req já aponta para ele."""
    out = []
    for i in r['itens']:
        vals = {'codigo_anterior': q(i['codigo_anterior']), 'referencia': q(i['referencia']), 'item': q(i['item']), 'apelido': q(i['apelido']),
                'titulo': q(i['titulo']), 'descricao': q(i['descricao']), 'regras': q(i['regras']), 'comprovacao': q(i['comprovacao']),
                'periodo_inicio': q(i['periodo_inicio']), 'periodo_fim': q(i['periodo_fim']), 'periodo_texto': q(i['periodo_texto']), 'nota': q(i['nota']),
                'temporalidade': q(i['temporalidade']), 'unidade_medida': q(i['unidade_medida']), 'preenchimento': q(i['preenchimento']),
                'ordem': str(i['ordem']), 'ativo': 'true' if i.get('ativo', True) else 'false'}
        out.append(f"v_k := null; select id into v_k from criterios where certame_id = v_cert and codigo = {q(i['codigo'])} order by subpremio_id nulls first limit 1;")
        out.append('if v_k is null then insert into criterios (certame_id, eixo_id, requisito_id, codigo, ' + ', '.join(vals) +
                   f') values (v_cert, {eixo}, v_req, {q(i["codigo"])}, ' + ', '.join(vals.values()) + ') returning id into v_k;')
        out.append(f'else update criterios set eixo_id = {eixo}, requisito_id = v_req, subpremio_id = null, ' +
                   ', '.join(f'{k} = {v}' for k, v in vals.items()) + ' where id = v_k; end if;')
        out.append('delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;')
        for ramo in RAMOS:
            if ramo in i['pontos']:
                out.append(f"insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, {q(ramo)}, {n(i['pontos'][ramo])}, {q(i['parametros'].get(ramo))});")
        for sigla, v in i['excecoes'].items():
            motivo = 'Não se aplica a este tribunal.' if v is None else 'Pontuação máxima específica do tribunal.'
            out.append(f"insert into criterio_tribunais (criterio_id, tribunal_id, pontuacao_maxima, motivo) values (v_k, (select id from tribunais where sigla = {q(sigla)}), {n(v)}, {q(motivo)});")
        if r['fonte_apuracao'] and len(r['itens']) == 1:
            out.append(f"update subpremios set criterio_id = v_k where certame_id = v_cert and nome = {q(r['fonte_apuracao'])};")
    if r['fonte_apuracao'] and len(r['itens']) > 1:
        out.append(f"update subpremios set criterio_id = null where certame_id = v_cert and nome = {q(r['fonte_apuracao'])};")
    return out


if ANO == 2027:
    anexo = {}
    for r in d['requisitos']:
        anexo.setdefault(r['eixo'], r['anexo'])
    obs = chr(10).join(d['regras_gerais'] + [c['nota_periodo'], 'Envio de documentos: ' + c['envio_documentos'], 'Resultados: ' + c['resultados'],
                                             'Faixas de selo conforme o Art. 14 da Portaria 471/2025 (corpo comum às edições 2026 e 2027).'])
    codigos = [i['codigo'] for r in d['requisitos'] for i in r['itens']]
    L = [f'-- Gerado por scripts/gerar-seed-edicao.py {ANO} a partir de supabase/data/premio_{ANO}.json — NÃO EDITAR À MÃO',
         f"-- {c['nome']} · {c['portaria']}",
         '-- Converte o certame 2027 (criado em 004 com um critério por requisito) no registro por item, para todos os ramos.',
         '-- Itens com o mesmo código são atualizados no lugar (mantêm o id); critérios que deixaram de existir são removidos,',
         '-- ou só desativados se já tiverem medições, acompanhamentos ou resultados. Idempotente.',
         'do $$', 'declare v_cert uuid; v_req uuid; v_k uuid;', 'begin',
         f'select id into v_cert from certames where ano = {ANO};',
         'if v_cert is null then',
         f"  insert into certames (ano, nome, portaria, url_regulamento, data_inicio, data_fim, ativo) values ({ANO}, {q(c['nome'])}, '-', null, "
         f"{q(c['data_inicio'])}, {q(c['data_fim'])}, false) returning id into v_cert;",
         'end if;',
         f"update certames set nome = {q(c['nome'])}, portaria = {q(c['portaria'] + ' · ' + c['publicacao'] + ' · SEI ' + c['sei'])}, "
         f"url_regulamento = {q(c['url_regulamento'])}, observacoes = {q(obs)} where id = v_cert;"]
    for s_ in d['selos']:
        L.append(f"insert into selos (certame_id, nome, percentual_minimo, ordem) values (v_cert, {q(s_['nome'])}, {n(s_['percentual_minimo_padrao'])}, {s_['ordem']}) on conflict do nothing;")
    for f in d['selo_faixas']:
        L.append(f"insert into selo_faixas (selo_id, ramo, porte, acima_de, colocacao, piso, dispositivo) select id, {q(f['ramo'])}, {q(f['porte'])}, "
                 f"{n(f['acima_de'])}, {n(f['colocacao'])}, {n(f['piso'])}, {q(f['dispositivo'])} from selos where certame_id = v_cert and nome = {q(f['selo'])} on conflict do nothing;")
    for o, (nome, art) in enumerate([('Governança', 'Art. 9º'), ('Produtividade', 'Art. 10'), ('Transparência', 'Art. 11'), ('Dados e Tecnologia', 'Art. 12')], 1):
        L.append(f"insert into eixos (certame_id, nome, descricao, ordem) values (v_cert, {q(nome)}, {q(art + ' · ' + anexo[nome])}, {o}) "
                 f"on conflict (certame_id, nome) do update set descricao = excluded.descricao, ordem = excluded.ordem;")
    for f in sorted({r['fonte_apuracao'] for r in d['requisitos'] if r['fonte_apuracao']}):
        L.append(f"insert into subpremios (certame_id, nome, descricao) values (v_cert, {q(f)}, 'Prêmio/índice/ranking do CNJ com regulamento próprio por meio do qual o requisito é apurado.') on conflict do nothing;")
    for ro, r in enumerate(d['requisitos'], 1):
        eixo = f"(select id from eixos where certame_id = v_cert and nome = {q(r['eixo'])})"
        L.append(f"insert into requisitos (certame_id, eixo_id, codigo, codigo_anterior, referencia, artigo, inciso, titulo, normas, tribunais_texto, fonte_apuracao, anexo, pagina, teto, ordem) "
                 f"values (v_cert, {eixo}, {q(r['codigo'])}, {q(r['codigo_anterior'])}, {q(r['referencia'])}, {q(r['artigo'])}, {q(r['inciso'])}, {q(r['titulo'])}, "
                 f"{q(r['normas'])}, {q(r['tribunais_texto'])}, {q(r['fonte_apuracao'])}, {q(r['anexo'])}, {n(r['pagina_pdf'])}, {n(r['teto'])}, {ro * 10}) "
                 "on conflict (certame_id, codigo) do update set eixo_id = excluded.eixo_id, codigo_anterior = excluded.codigo_anterior, referencia = excluded.referencia, "
                 "artigo = excluded.artigo, inciso = excluded.inciso, titulo = excluded.titulo, normas = excluded.normas, tribunais_texto = excluded.tribunais_texto, "
                 "fonte_apuracao = excluded.fonte_apuracao, anexo = excluded.anexo, pagina = excluded.pagina, teto = excluded.teto, ordem = excluded.ordem returning id into v_req;")
        L += sql_itens(r, eixo)
    lista = 'array[' + ', '.join(q(x) for x in codigos) + ']'
    uso = ('(exists (select 1 from medicoes m where m.criterio_id = k.id) or exists (select 1 from acompanhamentos a where a.criterio_id = k.id) '
           'or exists (select 1 from resultados_oficiais_itens o where o.criterio_id = k.id) or exists (select 1 from resultados_oficiais o where k.id = any(o.criterios)))')
    L += ['-- unidades responsáveis já atribuídas aos critérios substituídos passam para os novos itens do mesmo requisito',
          '-- (critério do requisito inteiro -> todos os itens; item desdobrado, ex.: b -> b1, b2), sem sobrescrever atribuições existentes',
          'insert into acompanhamentos (tribunal_id, criterio_id, unidade_criterio_id, unidade_informacao_id)',
          'select distinct on (novo.id, a.tribunal_id) a.tribunal_id, novo.id, a.unidade_criterio_id, a.unidade_informacao_id',
          '  from acompanhamentos a join criterios velho on velho.id = a.criterio_id',
          '  join criterios novo on novo.requisito_id = velho.requisito_id and novo.id <> velho.id',
          f' where velho.certame_id = v_cert and velho.codigo <> all({lista}) and novo.codigo = any({lista})',
          "   and (velho.item is null or novo.item like velho.item || '%')",
          '   and (a.unidade_criterio_id is not null or a.unidade_informacao_id is not null)',
          '   and not exists (select 1 from acompanhamentos x where x.criterio_id = novo.id and x.tribunal_id = a.tribunal_id)',
          ' order by novo.id, a.tribunal_id, (velho.item is null), velho.codigo;',
          '-- critérios do registro anterior (um por requisito) que não existem no registro por item (os critérios internos dos sub-prêmios ficam)',
          f"update criterios k set ativo = false, nota = 'Registro anterior (um critério por requisito), substituído pelos itens em 010_detalha_2027.' "
          f"where k.certame_id = v_cert and k.subpremio_id is null and k.codigo <> all({lista}) and {uso};",
          f"delete from criterios k where k.certame_id = v_cert and k.subpremio_id is null and k.codigo <> all({lista}) and not {uso};",
          "delete from requisitos r where r.certame_id = v_cert and r.codigo <> all(array[" + ', '.join(q(r['codigo']) for r in d['requisitos']) +
          "]) and not exists (select 1 from criterios k where k.requisito_id = r.id);",
          'end $$;']
else:
    c = d['certame']
    L = [f'-- Gerado por scripts/gerar-seed-edicao.py {ANO} a partir de supabase/data/premio_{ANO}.json — NÃO EDITAR À MÃO',
         f"-- {c['nome']} · {c['portaria']}",
         'do $$', 'declare v_cert uuid; v_req uuid; v_k uuid; v_selo uuid;', 'begin',
         f'if exists (select 1 from certames where ano = {ANO}) then return; end if;',
         'insert into certames (ano, nome, portaria, url_regulamento, data_inicio, data_fim, ativo, observacoes) values '
         f"({ANO}, {q(c['nome'])}, {q(c['portaria'] + ' · ' + c['publicacao'] + ' · SEI ' + c['sei'])}, {q(c['url_regulamento'])}, "
         f"{q(c['data_inicio'])}, {q(c['data_fim'])}, false, {q(chr(10).join(d['regras_gerais'] + [c['nota_periodo'], 'Envio de documentos: ' + c['envio_documentos'], 'Resultados: ' + c['resultados']]))}) returning id into v_cert;"]

    for s in d['selos']:
        L.append(f"insert into selos (certame_id, nome, percentual_minimo, ordem) values (v_cert, {q(s['nome'])}, {n(s['percentual_minimo_padrao'])}, {s['ordem']});")


    def faixas_sql(cert_var):
        out = []
        for f in d['selo_faixas']:
            out.append(f"insert into selo_faixas (selo_id, ramo, porte, acima_de, colocacao, piso, dispositivo) select id, {q(f['ramo'])}, {q(f['porte'])}, "
                       f"{n(f['acima_de'])}, {n(f['colocacao'])}, {n(f['piso'])}, {q(f['dispositivo'])} from selos where certame_id = {cert_var} and nome = {q(f['selo'])} on conflict do nothing;")
        return out


    L += faixas_sql('v_cert')

    def desc_eixo(nome):
        r0 = next(r for r in d['requisitos'] if r['eixo'] == nome)
        art = int(r0['artigo'])
        return f"Art. {art}{'º' if art < 10 else ''} · {r0['anexo']}"
    nomes_eixos = list(dict.fromkeys(r['eixo'] for r in d['requisitos']))  # na ordem da portaria (2019 tem 3 eixos)
    EIXOS = [(nome, desc_eixo(nome), o) for o, nome in enumerate(nomes_eixos, 1)]
    for nome, desc, o in EIXOS:
        L.append(f"insert into eixos (certame_id, nome, descricao, ordem) values (v_cert, {q(nome)}, {q(desc)}, {o});")

    fontes = sorted({r['fonte_apuracao'] for r in d['requisitos'] if r['fonte_apuracao']})
    for f in fontes:
        L.append(f"insert into subpremios (certame_id, nome, descricao) values (v_cert, {q(f)}, 'Prêmio/índice/ranking do CNJ com regulamento próprio por meio do qual o requisito é apurado.');")

    for ro, r in enumerate(d['requisitos'], 1):
        eixo = f"(select id from eixos where certame_id = v_cert and nome = {q(r['eixo'])})"
        L.append(f"insert into requisitos (certame_id, eixo_id, codigo, codigo_anterior, referencia, artigo, inciso, titulo, normas, tribunais_texto, fonte_apuracao, anexo, pagina, teto, ordem) "
                 f"values (v_cert, {eixo}, {q(r['codigo'])}, {q(r['codigo_anterior'])}, {q(r['referencia'])}, {q(r['artigo'])}, {q(r['inciso'])}, {q(r['titulo'])}, "
                 f"{q(r['normas'])}, {q(r['tribunais_texto'])}, {q(r['fonte_apuracao'])}, {q(r['anexo'])}, {r['pagina_pdf']}, {n(r['teto'])}, {ro * 10}) returning id into v_req;")
        for i in r['itens']:
            L.append("insert into criterios (certame_id, eixo_id, requisito_id, codigo, codigo_anterior, referencia, item, apelido, titulo, descricao, regras, comprovacao, "
                     "periodo_inicio, periodo_fim, periodo_texto, nota, temporalidade, unidade_medida, preenchimento, ordem, ativo) "
                     f"values (v_cert, {eixo}, v_req, {q(i['codigo'])}, {q(i['codigo_anterior'])}, {q(i['referencia'])}, {q(i['item'])}, {q(i['apelido'])}, {q(i['titulo'])}, "
                     f"{q(i['descricao'])}, {q(i['regras'])}, {q(i['comprovacao'])}, {q(i['periodo_inicio'])}, {q(i['periodo_fim'])}, {q(i['periodo_texto'])}, {q(i['nota'])}, "
                     f"{q(i['temporalidade'])}, {q(i['unidade_medida'])}, {q(i['preenchimento'])}, {i['ordem']}, {'true' if i.get('ativo', True) else 'false'}) returning id into v_k;")
            for ramo in RAMOS:
                if ramo in i['pontos']:
                    L.append(f"insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, {q(ramo)}, {n(i['pontos'][ramo])}, {q(i['parametros'].get(ramo))});")
            for sigla, v in i['excecoes'].items():
                motivo = 'Não se aplica a este tribunal.' if v is None else 'Pontuação máxima específica do tribunal.'
                L.append(f"insert into criterio_tribunais (criterio_id, tribunal_id, pontuacao_maxima, motivo) values (v_k, (select id from tribunais where sigla = {q(sigla)}), {n(v)}, {q(motivo)});")
            if r['fonte_apuracao'] and len(r['itens']) == 1:
                L.append(f"update subpremios set criterio_id = v_k where certame_id = v_cert and nome = {q(r['fonte_apuracao'])};")
    L.append('end $$;')

    # vínculo com a edição seguinte
    if ANO == 2026:
        # 2027: mesmas faixas de selo do Art. 14 (corpo comum da Portaria 471/2025) e vínculo histórico com 2026
        L += ['', '-- Edição 2027: faixas do Art. 14 (mesmo regulamento) e vínculo com os IDs de 2026', 'do $$', 'declare v_c27 uuid;', 'begin',
              'select id into v_c27 from certames where ano = 2027;', 'if v_c27 is null then return; end if;',
              "update certames set observacoes = coalesce(observacoes, 'Faixas de selo conforme o Art. 14 da Portaria 471/2025 (corpo comum às edições 2026 e 2027).') where id = v_c27;"]
        L += faixas_sql('v_c27')
        L += ["update requisitos r set codigo_anterior = '2026.' || substr(r.codigo, 6)",
              "  where r.certame_id = v_c27 and r.codigo like '2027.%' and r.codigo_anterior is null",
              "    and exists (select 1 from requisitos a join certames ca on ca.id = a.certame_id where ca.ano = 2026 and a.codigo = '2026.' || substr(r.codigo, 6));",
              "update criterios k set codigo_anterior = '2026.' || substr(k.codigo, 6)",
              "  where k.certame_id = v_c27 and k.codigo like '2027.%' and k.codigo_anterior is null",
              "    and exists (select 1 from criterios a join certames ca on ca.id = a.certame_id where ca.ano = 2026 and a.codigo = '2026.' || substr(k.codigo, 6));",
              'end $$;']
    else:
        prox = raiz / f'supabase/data/premio_{ANO + 1}.json'
        if prox.exists():
            dp = json.loads(prox.read_text(encoding='utf-8'))
            reqs = [(r['codigo'], r['codigo_anterior']) for r in dp['requisitos'] if r['codigo_anterior']]
            its = [(i['codigo'], i['codigo_anterior'], i['nota'], i['titulo']) for r in dp['requisitos'] for i in r['itens'] if i['codigo_anterior']]
            L += ['', f'-- Edição {ANO + 1}: grava o ID {ANO} (codigo_anterior), a nota e o título nos requisitos e itens equivalentes (bancos onde {ANO + 1} já existia)']
            if reqs:
                L.append('update requisitos r set codigo_anterior = v.ant from (values ' + ', '.join(f'({q(a)}, {q(b)})' for a, b in reqs) +
                         ') as v(cod, ant) where r.codigo = v.cod and r.codigo_anterior is distinct from v.ant;')
            if its:
                L.append('update criterios k set codigo_anterior = v.ant, nota = v.nota, titulo = v.titulo from (values ' +
                         ', '.join(f'({q(a)}, {q(b)}, {q(c)}, {q(t)})' for a, b, c, t in its) + ') as v(cod, ant, nota, titulo) where k.codigo = v.cod '
                         'and (k.codigo_anterior is distinct from v.ant or k.nota is distinct from v.nota or k.titulo is distinct from v.titulo);')
(raiz / 'supabase/migrations' / MIGRACAO).write_text('\n'.join(L) + '\n', encoding='utf-8')
print(MIGRACAO + ':', len(L), 'linhas')

# ------------------------------------------------------------------ planilha
try:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
except ImportError:  # planilha é opcional
    print('openpyxl ausente: planilha não gerada')
    raise SystemExit(0)

wb = Workbook()
cab = PatternFill('solid', fgColor='1F3A5F')
fonte_cab = Font(color='FFFFFF', bold=True)
dt = lambda s: datetime.date.fromisoformat(s) if s else None


def aba(ws, cabecalho, linhas, larguras):
    ws.append(cabecalho)
    for cel in ws[1]:
        cel.fill, cel.font = cab, fonte_cab
        cel.alignment = Alignment(wrap_text=True, vertical='center')
    for l in linhas:
        ws.append(l)
    for i, w in enumerate(larguras, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    for row in ws.iter_rows(min_row=2):
        for cel in row:
            cel.alignment = Alignment(wrap_text=True, vertical='top')
            if isinstance(cel.value, datetime.date):
                cel.number_format = 'DD/MM/YYYY'
    ws.freeze_panes = 'B2'
    ws.auto_filter.ref = ws.dimensions


SUP = ['STJ', 'TST', 'STM', 'TSE']
ws = wb.active
ws.title = f'Itens {ANO}'
linhas = []
for r in d['requisitos']:
    for i in r['itens']:
        pts = i['pontos']
        sup = {s: (i['excecoes'][s] if s in i['excecoes'] else pts.get('superiores')) for s in SUP}
        linhas.append([
            i['codigo'], i['codigo_anterior'], r['eixo'], 'Art. ' + r['artigo'], r['inciso'], i['apelido'], r['titulo'], i['descricao'], i['comprovacao'],
            dt(i['periodo_inicio']) or '-', dt(i['periodo_fim']), i['item'] or '-', i['regras'], pts.get('estadual'),
            # extensões
            i['referencia'], r['codigo'], i['titulo'], i['periodo_texto'], i['temporalidade'], i['unidade_medida'], i['preenchimento'],
            pts.get('federal'), pts.get('trabalho'), pts.get('eleitoral'), pts.get('militar'), sup['STJ'], sup['TST'], sup['STM'], sup['TSE'],
            '\n'.join(f"{NOME_RAMO[k]}: {v}" for k, v in i['parametros'].items()) or None,
            r['tribunais_texto'], r['fonte_apuracao'], r['teto'], ('INATIVO NESTA EDIÇÃO. ' if not i.get('ativo', True) else '') + (i['nota'] or ''),
            i['codigo_anterior'] or i['codigo']])
aba(ws, ['ID', f'ID{ANO - 1}', 'Eixo', 'Art', 'Inciso', 'APELIDO', 'Título', 'Descrição', 'Comprovação', 'Data Início', 'Data Fim', 'Item', 'Detalhamento',
         f'Pontuação {ANO} (Estadual)', 'Referência legal', 'ID do requisito', 'Título do item', 'Período de referência', 'Temporalidade', 'Unidade', 'Preenchimento',
         'Pts Federal', 'Pts Trabalho', 'Pts Eleitoral', 'Pts Militar', 'Pts STJ', 'Pts TST', 'Pts STM', 'Pts TSE', 'Parâmetros por ramo',
         'Tribunais (texto da portaria)', 'Fonte de apuração', 'Teto do requisito', 'Nota', 'Série histórica (início conhecido)'],
    linhas, [22, 16, 14, 8, 7, 26, 30, 45, 45, 11, 11, 6, 55, 10, 20, 18, 34, 30, 11, 10, 11, 8, 8, 8, 8, 7, 7, 7, 7, 40, 40, 24, 8, 40, 22])

ws2 = wb.create_sheet('Requisitos')
lin2 = []
for r in d['requisitos']:
    def soma(ramo, sigla=None):
        s = 0
        for i in r['itens']:
            if not i.get('ativo', True):
                continue
            v = i['excecoes'][sigla] if sigla and sigla in i['excecoes'] else i['pontos'].get(ramo)
            s += v or 0
        return min(s, r['teto']) if r['teto'] is not None else s
    lin2.append([r['codigo'], r['codigo_anterior'], r['eixo'], r['referencia'], r['titulo'], r['normas'], r['tribunais_texto'], len(r['itens']),
                 soma('estadual'), soma('federal'), soma('trabalho'), soma('eleitoral'), soma('militar'), *[soma('superiores', s) for s in SUP],
                 r['teto'], r['fonte_apuracao'], r['anexo'], r['pagina_pdf']])
aba(ws2, ['ID do requisito', f'ID{ANO - 1}', 'Eixo', 'Referência', 'Título', 'Normas', 'Tribunais (portaria)', 'Nº de itens', 'Estadual', 'Federal', 'Trabalho',
          'Eleitoral', 'Militar', 'STJ', 'TST', 'STM', 'TSE', 'Teto', 'Fonte de apuração', 'Anexo', 'Página do PDF'],
    lin2, [18, 14, 14, 14, 40, 34, 40, 8, 9, 9, 9, 9, 9, 7, 7, 7, 7, 7, 26, 10, 8])

ws3 = wb.create_sheet('Totais por ramo')
ordem_tot = ['estadual', 'federal', 'trabalho', 'eleitoral', 'militar', 'STJ', 'TST', 'STM', 'TSE']
aba(ws3, ['Ramo / tribunal', 'Governança', 'Produtividade', 'Transparência', 'Dados e Tecnologia', 'Total'],
    [[NOME_RAMO.get(k, k), *[d['totais'][k]['por_eixo'].get(e, 0) for e in ('Governança', 'Produtividade', 'Transparência', 'Dados e Tecnologia')], d['totais'][k]['total']]
     for k in ordem_tot], [18, 12, 13, 13, 18, 10])

ws4 = wb.create_sheet('Selos (Art. 14)')
aba(ws4, ['Selo', 'Ramo', 'Porte', 'Pontuação relativa acima de (%)', 'Ou até a colocação', 'Piso para a alternativa (%)', 'Dispositivo'],
    [[f['selo'], NOME_RAMO[f['ramo']], f['porte'] or 'todos', f['acima_de'], f['colocacao'], f['piso'], f['dispositivo']] for f in d['selo_faixas']],
    [10, 12, 10, 16, 14, 16, 34])

ws5 = wb.create_sheet('Padrão de ID')
p = d['padrao_id']
aba(ws5, ['Tema', 'Definição'], [['Formato do requisito', p['formato_requisito']], ['Formato do item', p['formato_item']],
                                 *[[k, v] for k, v in p['componentes'].items()], ['Vínculo histórico', p['vinculo_historico']], ['Granularidade', p['granularidade']]],
    [24, 120])

ws6 = wb.create_sheet('Divergências e notas')
aba(ws6, ['Tipo', 'Descrição'], [[d.get('rotulo_divergencias', 'Divergência da planilha-base'), x] for x in d['divergencias_planilha']] + [['Observação', x] for x in d['observacoes']]
    + [['Regra geral', x] for x in d['regras_gerais']], [26, 140])

wb.save(raiz / f'supabase/data/premio_{ANO}.xlsx')
print(f'premio_{ANO}.xlsx:', len(linhas), 'itens')
