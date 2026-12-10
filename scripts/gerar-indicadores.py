#!/usr/bin/env python3
"""Gera o indicador e as faixas de pontuação de cada item de uma edição.

Uso: python3 scripts/gerar-indicadores.py 2027

Lê supabase/data/premio_<ano>.json, interpreta as regras (texto da portaria) e os parâmetros por ramo e grava:
  - supabase/data/indicadores_<ano>.json  (registro conferível: indicador + faixas de cada item)
  - supabase/migrations/026_indicadores_<ano>.sql  (carga idempotente no banco)

Tipos de indicador:
  faixas  - a unidade informa o valor (%, dias, quantidade...) e a pontuação sai da faixa em que ele cai;
  sim_nao - a unidade informa se o requisito foi atendido (1) ou não (0);
  manual  - regra composta (duas grandezas, condição E/OU, faixa que depende do tribunal): a unidade informa a pontuação.
Faixa com pontos = null vale a pontuação máxima do item para o tribunal (atingiu o limiar = pontua tudo).
"""
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
RAMOS = ['estadual', 'federal', 'trabalho', 'eleitoral', 'militar', 'superiores']
NUM = r'[-−]?\d{1,3}(?:\.\d{3})+(?:,\d+)?|[-−]?\d+(?:,\d+)?'

# Fonte do valor no CNJ para os itens medidos pelo DataJud (docs/datajud-medicao-mensal.md)
PE = 'Painel de Estatísticas do CNJ'
QD = 'Painel de Qualidade de Dados do DataJud'
FONTES = {
    'GOV.09.I.a': PE + ' (casos novos do 1º grau por ano) e MPM', 'GOV.09.I.b': PE + ' (casos novos do 1º grau por ano) e Justiça em Números',
    'GOV.09.I.e': PE + ' (casos novos do 1º grau por ano) e LOA',
    'PRO.10.II': PE + ' – aba Tempos', 'PRO.10.V': PE + ' – pendentes líquidos por ano de ajuizamento',
    'PRO.10.III.a': PE + ' – aba Conciliação', 'PRO.10.III.b': PE + ' – aba Conciliação', 'PRO.10.III.c': PE + ' – aba Conciliação',
    'PRO.10.III.d': PE + ' – aba Conciliação', 'PRO.10.III.e': PE + ' – aba Conciliação',
    'PRO.10.VI.a': 'Painel Violência contra a Mulher (CNJ)', 'PRO.10.VI.b': 'Painel Violência contra a Mulher (CNJ)',
    'PRO.10.VI.c': 'Painel de Monitoramento das Medidas Protetivas de Urgência (CNJ)',
    'PRO.10.VII.a': PE + ' – Temas Saúde', 'PRO.10.VII.b1': PE + ' – Conciliação Saúde', 'PRO.10.VII.b2': PE + ' – Conciliação Saúde',
    'PRO.10.VIII': PE + ' – aba Tempos', 'PRO.10.IX.a': PE + ' – aba Tempos (classes criminais)', 'PRO.10.IX.b': 'Painel Júri (CNJ)',
    'PRO.10.XI.a': PE + ' – aba Indicadores (por órgão julgador)', 'PRO.10.XI.b': PE + ' – aba Indicadores (por órgão julgador)',
    'PRO.10.XII.a': PE + ' – aba Temas (Ambiental)', 'PRO.10.XII.b': PE + ' – aba Temas (Ambiental)', 'PRO.10.XII.c': PE + ' – aba Temas (Ambiental)',
    'PRO.10.XIV.b': 'DataJud (movimento 15050) e CNIUPS', 'PRO.10.XV': PE + ' – Temas Infância e Juventude',
    'DAT.12.I.a1': QD + ' (Assuntos)', 'DAT.12.I.a2': QD + ' (Código e Último Nível)', 'DAT.12.I.a3': QD + ' (Complementos)',
    'DAT.12.I.b1': QD + ' (Documento CPF/CNPJ)', 'DAT.12.I.b2': QD + ' (Documento CPF/CNPJ)', 'DAT.12.I.b3': QD + ' (Representante)',
    'DAT.12.I.b4': QD + ' (Inscrição do Advogado)', 'DAT.12.I.b5': QD + ' (Raça/Cor)', 'DAT.12.I.c1': QD + ' (Remessa)',
    'DAT.12.I.c2': QD + ' (Mudança de Classe)', 'DAT.12.I.c3': 'Painel de Saneamento do DataJud', 'DAT.12.I.c4': QD + ' (Medida Protetiva)',
    'DAT.12.I.c5': QD + ' (Sessão do Júri)', 'DAT.12.I.c6': QD + ' (Responsável pelo Julgamento)', 'DAT.12.I.c7': QD + " (KML's)",
    'DAT.12.I.d1': QD + ' (Classe Processual do movimento)', 'DAT.12.I.d2': QD + ' (Órgão Julgador do movimento)', 'DAT.12.I.d3': QD + ' (Prioridade)',
    'DAT.12.III.a': 'Painel de Saneamento por Unidade Judiciária', 'DAT.12.III.b': 'Painel de Saneamento por Unidade Judiciária',
    'DAT.12.III.c1': 'Painel de Saneamento por Unidade Judiciária', 'DAT.12.III.c2': 'Painel de Saneamento por Unidade Judiciária',
    'DAT.12.IV': PE + ' (filtro Formato)', 'PRO.10.IV.m1': 'Painel de Metas Nacionais (CNJ)',
}
for _m in range(2, 11):
    if _m != 9:
        FONTES[f'PRO.10.IV.m{_m}'] = 'Painel de Metas Nacionais (CNJ)'


def f(lo=None, hi=None, pts=None, lo_inc=True, hi_inc=True, ramo=None):
    return {'ramo': ramo, 'minimo': lo, 'minimo_incluso': lo_inc, 'maximo': hi, 'maximo_incluso': hi_inc, 'pontos': pts}


SIM_NAO_OBS = {
    'GOV.09.I.a': 'Atendido quando o percentual do 1º grau acompanha o percentual de casos novos do 1º grau, com tolerância de 1 p.p.',
    'GOV.09.I.b': 'Atendido quando o percentual do 1º grau acompanha o percentual de casos novos do 1º grau, com tolerância de 1 p.p.',
    'GOV.09.I.e': 'Atendido quando o percentual do 1º grau acompanha o percentual de casos novos do 1º grau, com tolerância de 1 p.p.',
    'GOV.09.X.a': 'Atendido por paridade, proporção de promovidas ≥ inscritas ou desembargadoras de carreira ≥40% (ver regras).',
    'GOV.09.X.b': 'Atendido pelo critério de paridade (ver regras para menos de quatro pessoas).',
    'GOV.09.X.c': 'Atendido pelo critério de paridade (ver regras para menos de quatro pessoas).',
    'GOV.09.X.d': 'Atendido por paridade ou proporção de designadas ≥ inscritas (ver regras).',
    'GOV.09.X.e': 'Atendido por paridade ou proporção de servidoras com chefia ≥ proporção geral (ver regras).',
}
MANUAL_OBS = {
    'GOV.09.II.b': 'Regra composta: a faixa exige ao mesmo tempo a participação de magistrados(as) e de servidores(as). Informe a pontuação.',
    'GOV.09.IX.b': 'As faixas dependem do número de municípios do estado. Informe a pontuação.',
}
# Faixas que o texto não traz no formato "valor = pontos"
OVERRIDES = {
    'GOV.09.IV.c': {'nome': 'Competências de saúde atendidas (pública e/ou suplementar)', 'unidade': 'quantidade', 'casas': 0,
                    'faixas': [f(1, 1, 10, ramo='estadual'), f(2, None, 20, ramo='estadual'), f(1, None, 10, ramo='federal')],
                    'observacao': 'Conte 2 quando houver unidade com as duas competências (c.3) ou duas unidades (pública e suplementar).'},
    'GOV.09.V.c': {'unidade': '%', 'faixas': [f(6.0, None)]},
    'GOV.09.V.d': {'unidade': '%', 'faixas': [f(6.0, None)]},
    'GOV.09.XII.b': {'unidade': '%', 'faixas': [f(7.0, None)]},
    'GOV.09.XII.c': {'unidade': '%', 'faixas': [f(7.0, None)]},
    'GOV.09.VII.b': {'nome': 'Casos derivados e aceitos para tratamento restaurativo', 'unidade': 'quantidade', 'casas': 0, 'faixas': [f(6, None)]},
    'GOV.09.XXV.d1': {'nome': 'Temáticas capacitadas', 'unidade': 'quantidade', 'casas': 0,
                      'faixas': [f(1, 3, 5), f(4, 6, 10), f(7, None, 15)]},
    'PRO.10.X': {'nome': 'IRDR ou IAC julgados', 'unidade': 'quantidade', 'casas': 0, 'faixas': [f(1, 1, 5), f(2, 2, 10), f(3, None, 15)]},
    'DAT.12.VIII.a': {'nome': 'PIDs de nível 1', 'unidade': 'quantidade', 'casas': 0, 'faixas': [f(1, 1, 5), f(2, None, 10)]},
    'DAT.12.VIII.b': {'nome': 'PIDs de nível 2 a 4', 'unidade': 'quantidade', 'casas': 0, 'faixas': [f(1, 1, 10), f(2, 2, 20), f(3, None, 30)]},
    'DAT.12.VII.f': {'nome': 'Latência média de transmissão ao Codex', 'unidade': 'minutos', 'casas': 2,
                     'faixas': [f(0, 5, 35, hi_inc=False), f(5, 10, 20, hi_inc=False), f(10, 60, 15, hi_inc=False), f(60, 360, 10)]},
    'DAT.12.III.a': {'nome': 'Unidades com 100% de classes válidas', 'unidade': '%', 'faixas': [f(100, None)]},
    'DAT.12.III.b': {'nome': 'Unidades com 99% de assuntos válidos', 'unidade': '%', 'faixas': [f(95, None)]},
    'DAT.12.III.c1': {'nome': 'Unidades com documento válido no polo ativo', 'unidade': '%', 'faixas': [f(95, None)]},
    'DAT.12.III.c2': {'nome': 'Unidades com documento válido no polo passivo', 'unidade': '%', 'faixas': [f(95, None)]},
}


def num(s):
    s = s.replace('−', '-').strip()
    if re.fullmatch(r'-?\d{1,3}(?:\.\d{3})+(?:,\d+)?', s):
        s = s.replace('.', '')
    return float(s.replace(',', '.'))


def decimais(s):
    m = re.search(r',(\d+)$', s.strip())
    return len(m.group(1)) if m else 0


def condicao(txt):
    """'≥60,00% e <70,00%', '>1% a 2%', '401–500', '≤400 dias', '100,00%' -> (faixa, decimais, fechada)."""
    t = txt.replace('(', ' ').replace(')', ' ')
    nums = re.findall(NUM, t)
    dec = max((decimais(x) for x in nums), default=0)
    m = re.search(rf'(≥|>=)\s*({NUM})\D*?\se\s*<\s*({NUM})', t)
    if m:
        return f(num(m.group(2)), num(m.group(3)), hi_inc=False), dec, False
    m = re.search(rf'>\s*({NUM})\D*?\sa\s+({NUM})', t)
    if m:
        return f(num(m.group(1)), num(m.group(2)), lo_inc=False), dec, False
    m = re.search(rf'({NUM})\D{{0,6}}?(?:–|-|\sa\s)\s*({NUM})', t)
    if m:
        return f(num(m.group(1)), num(m.group(2))), dec, True
    for op, fx in (('≥', lambda v: f(v, None)), ('>', lambda v: f(v, None, lo_inc=False)),
                   ('≤', lambda v: f(None, v)), ('<', lambda v: f(None, v, hi_inc=False))):
        m = re.search(rf'{op}\s*({NUM})', t)
        if m:
            return fx(num(m.group(1))), dec, False
    if len(nums) == 1:  # "100,00% = 90": valor máximo da escala
        return f(num(nums[0]), None), dec, False
    return None, dec, False


def faixas_do_texto(txt):
    """Faixas no formato 'condição = pontos; ...'. Devolve (faixas, decimais, tem_intervalo_fechado)."""
    out, dec, fechada = [], 0, False
    for pedaco in txt.split(';'):
        m = re.match(r'\s*(.*?)=\s*(\d+(?:,\d+)?)\s*(?:\.|$|\s)', pedaco)
        # condição curta ("≥60,00% e <70,00%", "IDS 50,00–59,99%"); evita "tipoResponsavelMovimento = 1" no meio do texto
        if not m:
            continue
        cond, pts = re.split(r'\.\s', m.group(1))[-1], num(m.group(2))   # última frase antes do "="
        if not re.search(r'\d', cond) or len(cond.strip()) > 45:
            continue
        fx, d, fe = condicao(cond)
        if fx is None:
            continue
        fx['pontos'] = pts
        out.append(fx)
        dec, fechada = max(dec, d), fechada or fe
    return out, dec, fechada


def limiar_do_texto(txt):
    """Limiar único: '15 pts se ≥70%', 'se o tempo médio for de até 2 dias', 'com até 30,00%', 'a.1) 99% dos processos'."""
    padroes = [
        (rf'\bse\b[^;.]*?(≥|>|≤|<)\s*({NUM})', None),
        (rf'de até\s*({NUM})', '≤'), (rf'com até\s*({NUM})', '≤'),
        (rf'^\s*[a-d]\.\d\)\s*(>)?\s*({NUM})%', 'dat'),
        (rf'\bse\s+({NUM})%', '≥'), (rf'a partir de\s*({NUM})', '≥'),
    ]
    for p, op in padroes:
        m = re.search(p, txt)
        if not m:
            continue
        if op is None:
            op, v = m.group(1), m.group(2)
        elif op == 'dat':
            op, v = ('>' if m.group(1) else '≥'), m.group(2)
        else:
            v = m.group(1)
        x = num(v)
        fx = {'≥': f(x, None), '>': f(x, None, lo_inc=False), '≤': f(None, x), '<': f(None, x, hi_inc=False)}[op]
        return fx, decimais(v)
    return None, 0


def sentido(faixas):
    if not faixas:
        return 'maior_melhor'
    topo = max(faixas, key=lambda x: (x['pontos'] is None, x['pontos'] or 0))
    if topo['minimo'] is not None and topo['maximo'] is None:
        return 'maior_melhor'
    if topo['maximo'] is not None and topo['minimo'] is None:
        return 'menor_melhor'
    outras = [x for x in faixas if x is not topo and x['minimo'] is not None]
    return 'maior_melhor' if not outras or all((topo['minimo'] or 0) >= (x['minimo'] or 0) for x in outras) else 'menor_melhor'


def casas(unidade, dec, fechada, texto):
    if re.search(r'sem arredondamento', texto, re.I):
        return 4
    if re.search(r'duas casas decimais', texto, re.I):
        return 2
    if fechada:          # faixas fechadas e contíguas (17,00 | 17,01): compara na precisão publicada
        return dec
    return dec if unidade in ('dias', 'quantidade', 'minutos') else max(dec, 2)


def indicador(it, ramos_item):
    k = it['codigo'].split('.', 1)[1]
    regras, params = it['regras'] or '', it.get('parametros') or {}
    texto = ' '.join([regras, it.get('comprovacao') or '', it.get('descricao') or ''])
    un = it['unidade_medida']
    base = {'codigo': it['codigo'], 'nome': it['titulo'], 'unidade': un, 'fonte': FONTES.get(k), 'observacao': None}
    if re.search(r'inconsist', texto, re.I):
        base['observacao'] = 'Inconsistência ou falta de dados zera a pontuação: nesse caso, use o ajuste manual com justificativa.'

    if k in MANUAL_OBS:
        return {**base, 'tipo': 'manual', 'sentido': None, 'casas_decimais': 2, 'observacao': MANUAL_OBS[k], 'faixas': []}
    if k in SIM_NAO_OBS or (un == 'pontos' and k not in OVERRIDES):
        return {**base, 'tipo': 'sim_nao', 'unidade': 'sim/não', 'sentido': 'maior_melhor', 'casas_decimais': 0,
                'observacao': SIM_NAO_OBS.get(k, base['observacao']), 'faixas': [f(1, 1)]}
    if k in OVERRIDES:
        o = OVERRIDES[k]
        fx = o['faixas']
        return {**base, 'nome': o.get('nome', base['nome']), 'unidade': o.get('unidade', un), 'tipo': 'faixas',
                'sentido': sentido(fx), 'casas_decimais': o.get('casas', 2),
                'observacao': o.get('observacao', base['observacao']), 'faixas': fx}

    # faixas por ramo (parâmetros) ou gerais (regras)
    faixas, dec, fechada = [], 0, False
    for r in ramos_item:
        p = params.get(r) or ''
        fx, d, fe = faixas_do_texto(p)
        if not fx and re.match(r'\s*a partir de', p):
            l, d = limiar_do_texto(p)
            fx = [l] if l else []
        for x in fx:
            x['ramo'] = r
        faixas += fx
        dec, fechada = max(dec, d), fechada or fe
    ramos_sem = [r for r in ramos_item if not any(x['ramo'] == r for x in faixas)]
    if ramos_sem:
        fx, d, fe = faixas_do_texto(regras)
        if not fx:
            l, d = limiar_do_texto(regras)
            fx = [l] if l else []
        if not fx:
            raise SystemExit(f'{it["codigo"]}: regra sem faixa reconhecível: {regras!r}')
        faixas += fx
        dec, fechada = max(dec, d), fechada or fe
    return {**base, 'tipo': 'faixas', 'sentido': sentido(faixas), 'casas_decimais': casas(un, dec, fechada, texto), 'faixas': faixas}


def conferir(ind, it):
    """Avisos: faixa acima do máximo do ramo, ou nenhuma faixa dá o máximo."""
    avisos = []
    for r, mx in it['pontos'].items():
        if r not in RAMOS or not mx:
            continue
        fx = [x for x in ind['faixas'] if x['ramo'] == r] or [x for x in ind['faixas'] if x['ramo'] is None]
        if ind['tipo'] == 'manual':
            continue
        if not fx:
            avisos.append(f'{r}: sem faixa')
            continue
        topo = max((mx if x['pontos'] is None else x['pontos']) for x in fx)
        if topo > mx:
            avisos.append(f'{r}: faixa de {topo} pts acima do máximo {mx}')
        elif topo < mx:
            avisos.append(f'{r}: maior faixa vale {topo} de {mx} pts')
    return avisos


def sql_val(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(int(v)) if float(v).is_integer() else repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def main():
    ano = int(sys.argv[1]) if len(sys.argv) > 1 else 2027
    d = json.loads((RAIZ / f'supabase/data/premio_{ano}.json').read_text())
    inds, avisos = [], []
    for req in d['requisitos']:
        for it in req['itens']:
            if not it.get('ativo', True):
                continue
            ramos_item = [r for r in RAMOS if it['pontos'].get(r)]
            if not ramos_item:
                continue
            ind = indicador(it, ramos_item)
            for i, x in enumerate(sorted(ind['faixas'], key=lambda x: (x['ramo'] or '', -(x['pontos'] if x['pontos'] is not None else 1e9)))):
                x['ordem'] = i + 1
            inds.append(ind)
            avisos += [f'{it["codigo"]} – {a}' for a in conferir(ind, it)]

    out_json = RAIZ / f'supabase/data/indicadores_{ano}.json'
    out_json.write_text(json.dumps({'certame': ano, 'gerado_por': 'scripts/gerar-indicadores.py', 'avisos': avisos,
                                    'indicadores': inds}, ensure_ascii=False, indent=1) + '\n')

    L = [f'-- Indicador e faixas de pontuação dos itens de {ano}. Gerado por scripts/gerar-indicadores.py {ano}',
         f'-- a partir de supabase/data/premio_{ano}.json (registro conferível em supabase/data/indicadores_{ano}.json).',
         '-- Idempotente: regrava o indicador e as faixas dos itens da edição; não altera medições já registradas.',
         'do $$', 'declare v_cert uuid;', 'begin',
         f'select id into v_cert from certames where ano = {ano};',
         f"if v_cert is null then raise notice 'Certame {ano} não encontrado: nada a fazer.'; return; end if;", '',
         'insert into criterio_indicadores (criterio_id, nome, unidade, tipo, sentido, casas_decimais, fonte, observacao)',
         '  select k.id, v.nome, v.unidade, v.tipo, v.sentido, v.casas, v.fonte, v.observacao',
         '  from (values']
    linhas = [f'    ({sql_val(i["codigo"])}, {sql_val(i["nome"])}, {sql_val(i["unidade"])}, {sql_val(i["tipo"])}, {sql_val(i["sentido"])}, '
              f'{i["casas_decimais"]}, {sql_val(i["fonte"])}, {sql_val(i["observacao"])})' for i in inds]
    L += [',\n'.join(linhas),
          '  ) v(codigo, nome, unidade, tipo, sentido, casas, fonte, observacao)',
          '  join criterios k on k.certame_id = v_cert and k.codigo = v.codigo and k.subpremio_id is null',
          'on conflict (criterio_id) do update set nome = excluded.nome, unidade = excluded.unidade, tipo = excluded.tipo,',
          '  sentido = excluded.sentido, casas_decimais = excluded.casas_decimais, fonte = excluded.fonte,',
          '  observacao = excluded.observacao, updated_at = now();', '',
          'delete from criterio_faixas fx using criterios k',
          f' where fx.criterio_id = k.id and k.certame_id = v_cert and k.codigo = any(array[{", ".join(sql_val(i["codigo"]) for i in inds)}]);', '',
          'insert into criterio_faixas (criterio_id, ramo, minimo, minimo_incluso, maximo, maximo_incluso, pontos, ordem)',
          '  select k.id, v.ramo, v.minimo, v.minimo_incluso, v.maximo, v.maximo_incluso, v.pontos, v.ordem',
          '  from (values']
    fl = []
    for i in inds:
        for x in i['faixas']:
            fl.append(f'    ({sql_val(i["codigo"])}, {sql_val(x["ramo"])}, {sql_val(x["minimo"])}::numeric, {sql_val(x["minimo_incluso"])}, '
                      f'{sql_val(x["maximo"])}::numeric, {sql_val(x["maximo_incluso"])}, {sql_val(x["pontos"])}::numeric, {x["ordem"]})')
    L += [',\n'.join(fl),
          '  ) v(codigo, ramo, minimo, minimo_incluso, maximo, maximo_incluso, pontos, ordem)',
          '  join criterios k on k.certame_id = v_cert and k.codigo = v.codigo and k.subpremio_id is null;',
          'end $$;', '']
    out_sql = RAIZ / f'supabase/migrations/026_indicadores_{ano}.sql'
    out_sql.write_text('\n'.join(L))

    from collections import Counter
    c = Counter(i['tipo'] for i in inds)
    print(f'{len(inds)} itens: {dict(c)}; {sum(len(i["faixas"]) for i in inds)} faixas')
    print(f'gravado {out_json.relative_to(RAIZ)} e {out_sql.relative_to(RAIZ)}')
    for a in avisos:
        print('aviso:', a)


if __name__ == '__main__':
    main()
