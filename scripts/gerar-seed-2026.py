"""Gera, a partir de supabase/data/premio_2026.json:
   - supabase/migrations/006_seed_2026.sql  (certame 2026 granular + selos por categoria + vínculo 2027 → 2026)
   - supabase/data/premio_2026.xlsx         (planilha no formato da planilha-base, estendida a todos os ramos)
Uso: python3 scripts/gerar-seed-2026.py
"""
import json, pathlib, datetime

raiz = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((raiz / 'supabase/data/premio_2026.json').read_text(encoding='utf-8'))
RAMOS = ['estadual', 'federal', 'trabalho', 'eleitoral', 'militar', 'superiores']
NOME_RAMO = {'estadual': 'Estadual', 'federal': 'Federal', 'trabalho': 'Trabalho', 'eleitoral': 'Eleitoral', 'militar': 'Militar', 'superiores': 'Superiores'}


def q(s):
    return 'null' if s is None else "'" + str(s).replace("'", "''") + "'"


def n(v):
    return 'null' if v is None else (str(int(v)) if float(v).is_integer() else str(v))


c = d['certame']
L = ['-- Gerado por scripts/gerar-seed-2026.py a partir de supabase/data/premio_2026.json — NÃO EDITAR À MÃO',
     '-- Prêmio CNJ de Qualidade 2026 · Portaria Presidência CNJ nº 471/2025, Anexos I a IV',
     'do $$', 'declare v_cert uuid; v_req uuid; v_k uuid; v_selo uuid;', 'begin',
     'if exists (select 1 from certames where ano = 2026) then return; end if;',
     'insert into certames (ano, nome, portaria, url_regulamento, data_inicio, data_fim, ativo, observacoes) values '
     f"(2026, {q(c['nome'])}, {q(c['portaria'] + ' · ' + c['publicacao'] + ' · SEI ' + c['sei'])}, {q(c['url_regulamento'])}, "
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

EIXOS = [('Governança', 'Art. 9º · Anexo I', 1), ('Produtividade', 'Art. 10 · Anexo II', 2), ('Transparência', 'Art. 11 · Anexo III', 3), ('Dados e Tecnologia', 'Art. 12 · Anexo IV', 4)]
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
                 "periodo_inicio, periodo_fim, periodo_texto, nota, temporalidade, unidade_medida, preenchimento, ordem) "
                 f"values (v_cert, {eixo}, v_req, {q(i['codigo'])}, {q(i['codigo_anterior'])}, {q(i['referencia'])}, {q(i['item'])}, {q(i['apelido'])}, {q(i['titulo'])}, "
                 f"{q(i['descricao'])}, {q(i['regras'])}, {q(i['comprovacao'])}, {q(i['periodo_inicio'])}, {q(i['periodo_fim'])}, {q(i['periodo_texto'])}, {q(i['nota'])}, "
                 f"{q(i['temporalidade'])}, {q(i['unidade_medida'])}, {q(i['preenchimento'])}, {i['ordem']}) returning id into v_k;")
        for ramo in RAMOS:
            if ramo in i['pontos']:
                L.append(f"insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima, parametros) values (v_k, {q(ramo)}, {n(i['pontos'][ramo])}, {q(i['parametros'].get(ramo))});")
        for sigla, v in i['excecoes'].items():
            motivo = 'Não se aplica a este tribunal.' if v is None else 'Pontuação máxima específica do tribunal.'
            L.append(f"insert into criterio_tribunais (criterio_id, tribunal_sigla, pontuacao_maxima, motivo) values (v_k, {q(sigla)}, {n(v)}, {q(motivo)});")
        if r['fonte_apuracao'] and len(r['itens']) == 1:
            L.append(f"update subpremios set criterio_id = v_k where certame_id = v_cert and nome = {q(r['fonte_apuracao'])};")
L.append('end $$;')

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
(raiz / 'supabase/migrations/006_seed_2026.sql').write_text('\n'.join(L) + '\n', encoding='utf-8')
print('006_seed_2026.sql:', len(L), 'linhas')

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
ws.title = 'Itens 2026'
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
            r['tribunais_texto'], r['fonte_apuracao'], r['teto'], i['nota'], i['serie'] if 'serie' in i else i['codigo']])
aba(ws, ['ID', 'ID2025', 'Eixo', 'Art', 'Inciso', 'APELIDO', 'Título', 'Descrição', 'Comprovação', 'Data Início', 'Data Fim', 'Item', 'Detalhamento',
         'Pontuação 2026 (Estadual)', 'Referência legal', 'ID do requisito', 'Título do item', 'Período de referência', 'Temporalidade', 'Unidade', 'Preenchimento',
         'Pts Federal', 'Pts Trabalho', 'Pts Eleitoral', 'Pts Militar', 'Pts STJ', 'Pts TST', 'Pts STM', 'Pts TSE', 'Parâmetros por ramo',
         'Tribunais (texto da portaria)', 'Fonte de apuração', 'Teto do requisito', 'Nota', 'Série histórica'],
    linhas, [22, 16, 14, 8, 7, 26, 30, 45, 45, 11, 11, 6, 55, 10, 20, 18, 34, 30, 11, 10, 11, 8, 8, 8, 8, 7, 7, 7, 7, 40, 40, 24, 8, 40, 22])

ws2 = wb.create_sheet('Requisitos')
lin2 = []
for r in d['requisitos']:
    def soma(ramo, sigla=None):
        s = 0
        for i in r['itens']:
            v = i['excecoes'][sigla] if sigla and sigla in i['excecoes'] else i['pontos'].get(ramo)
            s += v or 0
        return min(s, r['teto']) if r['teto'] is not None else s
    lin2.append([r['codigo'], r['codigo_anterior'], r['eixo'], r['referencia'], r['titulo'], r['normas'], r['tribunais_texto'], len(r['itens']),
                 soma('estadual'), soma('federal'), soma('trabalho'), soma('eleitoral'), soma('militar'), *[soma('superiores', s) for s in SUP],
                 r['teto'], r['fonte_apuracao'], r['anexo'], r['pagina_pdf']])
aba(ws2, ['ID do requisito', 'ID2025', 'Eixo', 'Referência', 'Título', 'Normas', 'Tribunais (portaria)', 'Nº de itens', 'Estadual', 'Federal', 'Trabalho',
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
aba(ws6, ['Tipo', 'Descrição'], [['Divergência da planilha-base', x] for x in d['divergencias_planilha']] + [['Observação', x] for x in d['observacoes']]
    + [['Regra geral', x] for x in d['regras_gerais']], [26, 140])

wb.save(raiz / 'supabase/data/premio_2026.xlsx')
print('premio_2026.xlsx:', len(linhas), 'itens')
