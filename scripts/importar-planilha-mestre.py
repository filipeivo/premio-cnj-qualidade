"""Importa o acompanhamento de uma edição a partir da PLANILHA_MESTRE do tribunal (abas MATRIZ, DIAGNÓSTICOS e MEDICOES).

Uso:
    python3 scripts/importar-planilha-mestre.py 2025 TJSC PLANILHA_MESTRE.xlsx

Gera SQL idempotente em supabase/data/acompanhamentos/<ano>_<sigla>.sql (fora do controle de versão: dados internos do
tribunal) e um relatório <ano>_<sigla>_relatorio.md com o mapeamento ID da planilha → código do sistema e os alertas.

O que é gravado (as unidades responsáveis já atribuídas NÃO são alteradas):
  acompanhamentos  meta_pontuacao      ← DIAGNÓSTICOS "Expectativa Final (B)"
                   diagnostico         ← "Avaliação da Situação Atual (C)", pontuação no diagnóstico (A), stakeholders (E),
                                         observação da MATRIZ e "DIAGNÓSTICO FINAL" (os reports quinzenais ficam só nas medições)
                   plano_acao          ← "Plano de Ação (D)" + "PLANO DE AÇÃO PRÊMIO <ano+1>"
                   stakeholders        ← "Stakeholders (E)" do diagnóstico + "Stakeholders" da MATRIZ, só os nomes que
                                         correspondem a unidades cadastradas (ver UNIDADE_ALIAS); sem a unidade responsável;
                                         acrescenta aos já marcados, sem apagar; critério validado não é alterado
                   situacao            ← última medição: = máxima → concluído; abaixo da máxima → em risco
                   pontuacao_ano_anterior ← MATRIZ "Resultado <ano-1>"
  medicoes         uma por mês (a última medição quinzenal do mês): pontuação, expectativa e o report (até 200 caracteres)
  medicoes_quinzenais  cada medição quinzenal: data, pontuação, expectativa e o report completo

Granularidade: a planilha divide alguns itens em 1º/2º grau (soma-se no item oficial) e junta outros que o sistema
separa (VII.b → b.1 museu + b.2 virtual; VIII.b → b.1 capacitação inicial + b.2 continuada; PIDs → art. 12, VIII, b).
"""
import datetime as dt
import json
import pathlib
import re
import sys
from collections import OrderedDict, defaultdict

import openpyxl

RAIZ = pathlib.Path(__file__).resolve().parent.parent
EIXO_POR_ART = {'09': 'GOV', '10': 'PRO', '11': 'TRA', '12': 'DAT'}
GRAU_ROTULO = {'1G': '1º grau', '2G': '2º grau'}
META_ITEM = {'Meta 1': 'm1', 'Meta 2': 'm2', 'Meta 3': 'm3', 'Meta 4': 'm4', 'Meta 5': 'm5', 'Meta 8': 'm8',
             'Meta 9': 'm9', 'Meta 10': 'm10', 'Meta 11': 'm11'}
FEEDBACK_MAX = 200
# Nome usado na planilha → sigla da unidade cadastrada (mesmas equivalências usadas ao definir os responsáveis:
# ASPLAN e DOF foram atribuídas à DPF; Grupo de Tabelas, à DGJ). Nome sem unidade cadastrada fica só no texto.
UNIDADE_ALIAS = {'ASPLAN': 'DPF', 'DOF': 'DPF', 'NA-GP': 'GP-NA', 'GRUPO DE TABELAS': 'DGJ', 'OUVIDORIA': 'OUV'}
PLACEHOLDER = re.compile(r'^\s*\[\s*Preencha', re.I)


def uso():
    print(__doc__)
    sys.exit(1)


if len(sys.argv) != 4:
    uso()
ANO, SIGLA, ARQ = int(sys.argv[1]), sys.argv[2].upper(), pathlib.Path(sys.argv[3])

# ---------------------------------------------------------------- estrutura da edição (códigos e pontuação máxima)
edicao = json.loads((RAIZ / f'supabase/data/premio_{ANO}.json').read_text(encoding='utf-8'))
ITENS = OrderedDict()
for req in edicao['requisitos']:
    for it in req['itens']:
        ITENS[it['codigo']] = it
RAMO = 'estadual'


def maximo(codigo):
    return ITENS[codigo]['pontos'].get(RAMO)


# ---------------------------------------------------------------- leitura da planilha
wb = openpyxl.load_workbook(ARQ, data_only=True, read_only=True)


def aba(nome):
    for ws in wb.worksheets:
        if ws.title.strip().upper().replace('Ó', 'O') == nome:
            linhas = [list(r) for r in ws.iter_rows(values_only=True)]
            cab = [str(c or '').strip() for c in linhas[0]]
            return cab, [l for l in linhas[1:] if l and l[0] not in (None, '')]
    raise SystemExit(f'Aba {nome} não encontrada')


cab_mat, mat = aba('MATRIZ')
cab_dia, dia = aba('DIAGNOSTICOS')
cab_med, med = aba('MEDICOES')


def col(cab, prefixo):
    for i, c in enumerate(cab):
        if c.upper().replace('\n', ' ').startswith(prefixo.upper()):
            return i
    raise SystemExit(f'Coluna "{prefixo}" não encontrada')


M = {'eixo': col(cab_mat, 'Eixo'), 'art': col(cab_mat, 'Art'), 'inciso': col(cab_mat, 'Inciso'), 'item': col(cab_mat, 'Item'),
     'apelido': col(cab_mat, 'APELIDO'), 'pts': col(cab_mat, f'Pontuação {ANO}'), 'res_ant': col(cab_mat, f'Resultado {ANO - 1}'),
     'unid': col(cab_mat, 'Unidade Resp'), 'obs': col(cab_mat, 'Dignóstico inicial')}
M['stake'] = next(i for i, c in enumerate(cab_mat) if c.strip() == 'Stakeholders')
D = {'plano': col(cab_dia, 'Plano de Ação'), 'situacao': col(cab_dia, 'Avaliação da'), 'expect': col(cab_dia, 'Expectativa'),
     'stake': col(cab_dia, 'Stakeholders'), 'atual': col(cab_dia, 'Pontuação')}

# medições quinzenais: blocos (PONTOS EM dd/mm/aaaa, EXPECTATIVA, REPORTS)
BLOCOS = []
for i, c in enumerate(cab_med):
    m = re.match(r'PONTOS EM\s+(\d{2})/(\d{2})/(\d{4})', c.replace('\n', ' '))
    if m:
        BLOCOS.append((dt.date(int(m[3]), int(m[2]), int(m[1])), i, i + 1, i + 2))
COL_DIAG_FINAL = col(cab_med, 'DIAGNÓSTICO FINAL')
COL_PLANO_PROX = col(cab_med, 'PLANO DE AÇÃO')

alertas = []


def numero(v, onde):
    if v is None or (isinstance(v, str) and v.strip() in ('', '-', '—')):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(',', '.')
    try:
        return float(s)
    except ValueError:
        alertas.append(f'{onde}: valor não numérico ignorado ({v!r})')
        return None


def texto(v):
    """Texto útil: descarta vazio, '-', placeholders e números soltos (colunas deslocadas na planilha)."""
    if v is None:
        return None
    s = str(v).replace('\r\n', '\n').replace('\xa0', ' ')
    s = re.sub(r'[ \t]+\n', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s).strip()
    if not s or s in ('-', '—') or PLACEHOLDER.match(s) or re.fullmatch(r'-?\d+([.,]\d+)?', s):
        return None
    return s


def linha_unica(s):
    return re.sub(r'\s+', ' ', s).strip()


def cortar(s, limite):
    if len(s) <= limite:
        return s
    corte = s[:limite - 1]
    if ' ' in corte[limite // 2:]:
        corte = corte[:corte.rfind(' ')]
    return corte.rstrip(' ,;:.-') + '…'


def fmt(n):
    if n is None:
        return '—'
    return str(int(n)) if float(n).is_integer() else f'{n:.2f}'.replace('.', ',')


# ---------------------------------------------------------------- mapeamento ID da planilha → código do sistema
def grau(id_):
    m = re.search(r'\.([12])G$', id_, re.I)
    return f'{m[1]}G' if m else None


def codigo_sistema(id_, r):
    art = str(r[M['art']]).replace('Art.', '').strip().zfill(2)
    eixo = EIXO_POR_ART[art]
    inciso = str(r[M['inciso']]).strip()
    apelido = str(r[M['apelido']] or '').strip()
    base = f'{ANO}.{eixo}.{art}.{inciso}'
    especiais = {
        '109-2B1': f'{base}.b',
        '109-14A1': f'{base}.a1', '109-14A2': f'{base}.a2', '109-14A3': f'{base}.a31',
        '109-14A4': f'{base}.a32', '109-14A5': f'{base}.a33', '109-14B': f'{base}.b',
        '211-1RT1': base,
    }
    chave = id_.split('.', 1)[1]
    if chave in especiais:
        return especiais[chave]
    if eixo == 'PRO' and inciso == 'V':
        m = re.match(r'(Meta \d+)', apelido)
        return f'{base}.{META_ITEM[m[1]]}'
    item = str(r[M['item']] or '').strip()
    item = re.sub(r'\.?[12]G$', '', item, flags=re.I).replace('.', '').lower()
    if item and f'{base}.{item}' in ITENS:
        return f'{base}.{item}'
    if base in ITENS:
        return base
    return None


# Divisões: TJSC junta o que o sistema separa → (código, função que reparte o valor)
def metade(v):
    return None if v is None else v / 2


def jr_continuada(v):   # VIII.b: os primeiros 10 pts vieram da capacitação continuada (b.2), depois a inicial (b.1)
    return None if v is None else min(v, 10)


def jr_inicial(v):
    return None if v is None else max(v - 10, 0)


DIVISOES = {
    f'{ANO}.109-7B': [(f'{ANO}.GOV.09.VII.b1', metade), (f'{ANO}.GOV.09.VII.b2', metade)],
    f'{ANO}.109-8B': [(f'{ANO}.GOV.09.VIII.b1', jr_inicial), (f'{ANO}.GOV.09.VIII.b2', jr_continuada)],
    f'{ANO}.412-8A': [(f'{ANO}.DAT.12.VIII.b', lambda v: v)],
}
NOTA_DIVISAO = {
    f'{ANO}.GOV.09.VII.b1': 'Na planilha do TJSC o item “Memória - museu” (2025.109-7B, 10 pts) reúne b.1 (museu) e b.2 (memória virtual); os pontos foram repartidos igualmente.',
    f'{ANO}.GOV.09.VII.b2': 'Na planilha do TJSC o item “Memória - museu” (2025.109-7B, 10 pts) reúne b.1 (museu) e b.2 (memória virtual); os pontos foram repartidos igualmente.',
    f'{ANO}.GOV.09.VIII.b1': 'Na planilha do TJSC o item “JR - capacitação” (2025.109-8B, 20 pts) reúne b.1 (capacitação inicial) e b.2 (continuada). Pelos reports, os 10 pts de 30/05 vieram da capacitação continuada (b.2); a inicial (b.1) foi concluída em julho.',
    f'{ANO}.GOV.09.VIII.b2': 'Na planilha do TJSC o item “JR - capacitação” (2025.109-8B, 20 pts) reúne b.1 (capacitação inicial) e b.2 (continuada). Pelos reports, os 10 pts de 30/05 vieram da capacitação continuada (b.2); a inicial (b.1) foi concluída em julho.',
    f'{ANO}.DAT.12.VIII.b': 'Na planilha do TJSC o requisito é acompanhado como item único “PIDs” (2025.412-8A, 30 pts). A pontuação foi registrada neste item (PIDs de nível 2 a 4), que sozinho atinge o teto de 30 pts do requisito.',
}
SEM_LINHA = {  # itens do sistema sem linha própria na planilha, mas cobertos por outra
    f'{ANO}.DAT.12.VIII.a': ('Na planilha do TJSC o requisito (teto de 30 pts) é acompanhado como item único “PIDs” (2025.412-8A), '
                             'registrado no item b (PIDs de nível 2 a 4), que sozinho atinge o teto. Nível 1 não foi medido à parte.\n'
                             'Diagnóstico da planilha: “Em jan/2025 temos instalados e em atividade: 41 PIDs de nível 2 (Fóruns), o que cumpre os 30 pontos.”'),
}

matriz = OrderedDict((str(r[0]).strip(), r) for r in mat)
diag = {str(r[0]).strip(): r for r in dia}
meds = {str(r[0]).strip(): r for r in med}
for faltando in sorted(set(matriz) - set(meds)):
    alertas.append(f'{faltando}: sem linha na aba MEDICOES (nenhuma medição quinzenal)')
for faltando in sorted(set(matriz) - set(diag)):
    alertas.append(f'{faltando}: sem linha na aba DIAGNÓSTICOS')

# partes: código do sistema → lista de (id_planilha, grau, repartidor)
partes = OrderedDict()
mapa_relatorio = []
for id_, r in matriz.items():
    if id_ in DIVISOES:
        for cod, fn in DIVISOES[id_]:
            partes.setdefault(cod, []).append((id_, None, fn))
        mapa_relatorio.append((id_, r[M['apelido']], ' + '.join(c for c, _ in DIVISOES[id_])))
        continue
    cod = codigo_sistema(id_, r)
    if cod is None or cod not in ITENS:
        alertas.append(f'{id_}: sem correspondência no sistema ({r[M["apelido"]]})')
        continue
    partes.setdefault(cod, []).append((id_, grau(id_), lambda v: v))
    mapa_relatorio.append((id_, r[M['apelido']], cod))

# ---------------------------------------------------------------- consolidação por item do sistema
registros = OrderedDict()
for cod in ITENS:
    if cod not in partes:
        continue
    ps = partes[cod]
    varias = len(ps) > 1
    rot = lambda p: (GRAU_ROTULO.get(p[1]) or p[0]) if varias else None
    mx = maximo(cod)

    def soma(valores):
        vs = [v for v in valores if v is not None]
        return sum(vs) if vs else None

    # ---- quinzenas
    quinzenas = []
    for data, cp, ce, cr in BLOCOS:
        pts, exps, reps, faltam = [], [], [], []
        for p in ps:
            linha = meds.get(p[0])
            if linha is None:
                faltam.append(p)
                continue
            v = p[2](numero(linha[cp], f'{p[0]} {data:%d/%m}'))
            e = p[2](numero(linha[ce], f'{p[0]} {data:%d/%m} expectativa'))
            if v is None:
                faltam.append(p)
            pts.append(v)
            exps.append(e)
            reps.append((p, texto(linha[cr])))
        if all(v is None for v in pts):
            continue
        quinzenas.append({'data': data, 'pts': soma(pts), 'exp': soma(exps), 'reps': reps, 'faltam': faltam})

    # ---- medições mensais: a última quinzena de cada mês
    mensais = OrderedDict()
    for q in quinzenas:
        mensais[q['data'].replace(day=1)] = q
    medicoes = []
    for comp, q in mensais.items():
        if q['pts'] > mx or (q['exp'] is not None and q['exp'] > mx):
            alertas.append(f'{cod} {q["data"]:%d/%m/%Y}: pontuação {fmt(q["pts"])} / expectativa {fmt(q["exp"])} acima da máxima ({fmt(mx)}); limitada à máxima')
        textos = [(p, t) for p, t in q['reps'] if t]
        unicos = list(OrderedDict((linha_unica(t), p) for p, t in textos).items())
        if varias and len(unicos) > 1:
            limite = (FEEDBACK_MAX - 4 * len(unicos)) // len(unicos)
            fb = ' | '.join(f'{p[1] or p[0]}: {cortar(t, limite - len(p[1] or p[0]) - 2)}' for t, p in unicos)
        else:
            fb = unicos[0][0] if unicos else ''
        if q['faltam']:
            fb = ' '.join(f'{p[1] or p[0]}: sem medição.' for p in q['faltam']) + (' ' + fb if fb else '')
        medicoes.append({'competencia': comp, 'quinzena': q['data'], 'pontuacao': min(q['pts'], mx),
                         'expectativa': None if q['exp'] is None else min(q['exp'], mx),
                         'feedback': cortar(fb, FEEDBACK_MAX) or None})

    # ---- diagnóstico
    blocos = []
    for p in ps:
        d = diag.get(p[0])
        mr = matriz[p[0]]
        ml = meds.get(p[0])
        sec = []
        if d:
            if texto(d[D['situacao']]):
                sec.append(f'Situação atual: {texto(d[D["situacao"]])}')
            a = numero(d[D['atual']], f'{p[0]} pontuação atual') if not PLACEHOLDER.match(str(d[D['atual']] or '')) else None
            b = numero(d[D['expect']], f'{p[0]} expectativa final') if not PLACEHOLDER.match(str(d[D['expect']] or '')) else None
            a, b = p[2](a), p[2](b)
            if a is not None or b is not None:
                sec.append(f'Pontuação no diagnóstico: {fmt(a)} pts · Expectativa final {ANO}: {fmt(b)} pts')
            if texto(d[D['stake']]):
                sec.append('Stakeholders: ' + ', '.join(x.strip() for x in texto(d[D['stake']]).split(';') if x.strip()))
        if texto(mr[M['obs']]):
            sec.append(f'Observação da matriz: {texto(mr[M["obs"]])}')
        if ml is not None and texto(ml[COL_DIAG_FINAL]):
            sec.append(f'Diagnóstico final {ANO}: {texto(ml[COL_DIAG_FINAL])}')
        if sec:
            blocos.append((rot(p), '\n'.join(sec)))
    diagnostico = []
    if cod in NOTA_DIVISAO:
        diagnostico.append(NOTA_DIVISAO[cod])
    if varias:
        diagnostico.append('Na planilha do TJSC este item é acompanhado separadamente por grau de jurisdição: '
                           + '; '.join(f'{GRAU_ROTULO.get(p[1], p[0])} ({p[0]}, unidade {matriz[p[0]][M["unid"]]})' for p in ps)
                           + '. Pontuação e expectativa abaixo são a soma.')
    vistos = set()
    for r_, t in blocos:
        if t in vistos:
            continue
        vistos.add(t)
        diagnostico.append(f'{r_}\n{t}' if r_ else t)

    # ---- plano de ação
    planos = []
    for p in ps:
        d = diag.get(p[0])
        if d and texto(d[D['plano']]):
            planos.append((rot(p), texto(d[D['plano']])))
    prox = []
    for p in ps:
        ml = meds.get(p[0])
        if ml is not None and texto(ml[COL_PLANO_PROX]):
            prox.append((rot(p), texto(ml[COL_PLANO_PROX])))

    def juntar(lst):
        out, vistos = [], set()
        for r_, t in lst:
            if t in vistos:
                continue
            vistos.add(t)
            out.append(f'{r_}:\n{t}' if r_ else t)
        return '\n\n'.join(out)

    plano = juntar(planos)
    if prox:
        plano = (plano + '\n\n' if plano else '') + f'Plano de ação para o Prêmio {ANO + 1}:\n' + juntar(prox)

    # ---- meta, situação e ano anterior
    metas = []
    for p in ps:
        d = diag.get(p[0])
        b = None
        if d and not PLACEHOLDER.match(str(d[D['expect']] or '')):
            b = p[2](numero(d[D['expect']], f'{p[0]} expectativa final'))
        metas.append(b)
    # sem expectativa final (B) no diagnóstico: usa a expectativa da 1ª medição quinzenal da mesma linha
    for i, p in enumerate(ps):
        if metas[i] is None and meds.get(p[0]) is not None:
            for data, cp, ce, cr in BLOCOS:
                e = p[2](numero(meds[p[0]][ce], f'{p[0]} {data:%d/%m} expectativa'))
                if e is not None:
                    metas[i] = e
                    alertas.append(f'{p[0]}: sem expectativa final no diagnóstico; meta = expectativa da 1ª medição ({data:%d/%m/%Y}: {fmt(e)} pts)')
                    break
    meta = None if any(m is None for m in metas) else min(sum(metas), mx)
    if meta is None and any(m is not None for m in metas):
        alertas.append(f'{cod}: expectativa final informada só para parte do item ({", ".join(p[0] for p, m in zip(ps, metas) if m is not None)}); meta não registrada')
    ants = [p[2](numero(matriz[p[0]][M['res_ant']], f'{p[0]} resultado {ANO - 1}')) for p in ps]
    anterior = None if all(a is None for a in ants) else sum(a for a in ants if a is not None)
    if medicoes:
        ult = medicoes[-1]
        situacao = 'concluido' if ult['pontuacao'] >= mx else 'em_risco'
    else:
        situacao = None
    # ---- medições quinzenais (report completo; itens 1º/2º grau somados, com o texto de cada grau)
    q_linhas = []
    for qz in quinzenas:
        textos = OrderedDict()
        for pp, t in qz['reps']:
            if t:
                textos.setdefault(t, []).append(pp[1] or pp[0])
        if varias:
            partes_txt = [f"{p_[1] or p_[0]}: sem medição." for p_ in qz['faltam']]
            partes_txt += [f"{'/'.join(rots)}: {t}" for t, rots in textos.items()]
            fb = '\n\n'.join(partes_txt)
        else:
            fb = next(iter(textos), '')
        q_linhas.append({'data': qz['data'], 'pontuacao': min(qz['pts'], mx),
                         'expectativa': None if qz['exp'] is None else min(qz['exp'], mx), 'feedback': fb or None})

    nomes = []
    for p in ps:
        for bruto in ((diag.get(p[0]) or [None] * 10)[D['stake']], matriz[p[0]][M['stake']]):
            if bruto in (None, '', 0, '0'):
                continue
            for t in re.split(r'[;,/\n]', str(bruto).replace('\xa0', ' ')):
                t = re.sub(r'\s*-\s*', '-', t.strip())
                if t and t not in nomes:
                    nomes.append(t)
    registros[cod] = {'quinzenas': q_linhas, 'stake_nomes': nomes, 'meta': meta, 'diagnostico': '\n\n'.join(diagnostico) or None, 'plano': plano or None,
                      'situacao': situacao, 'anterior': anterior, 'medicoes': medicoes, 'partes': [p[0] for p in ps]}

for cod, txt in SEM_LINHA.items():
    if cod in ITENS and cod not in registros:
        registros[cod] = {'quinzenas': [], 'stake_nomes': [], 'meta': None, 'diagnostico': txt, 'plano': None, 'situacao': 'concluido', 'anterior': None,
                          'medicoes': [], 'partes': []}

# ---------------------------------------------------------------- SQL
q = lambda s: 'null' if s is None else "'" + str(s).replace("'", "''") + "'"
arr = lambda xs: "array[" + ', '.join(q(x) for x in xs) + "]::text[]" if xs else "'{}'::text[]"


def sql_quinzenais():
    vals = [f"  ({q(cod)}, '{z['data']:%Y-%m-%d}', {n(z['pontuacao'])}, {n(z['expectativa'])}, {q(z['feedback'])})"
            for cod, r in registros.items() for z in r['quinzenas']]
    if not vals:
        return ''
    return f"""
-- Medições quinzenais: report completo de cada quinzena. Em critério validado pelo gestor só entram as que faltam
-- (histórico da planilha); as já registradas não são sobrescritas.
insert into medicoes_quinzenais (tribunal_id, criterio_id, data, pontuacao, expectativa_final, feedback, origem)
select t.id, k.id, v.data::date, v.pontuacao, v.expectativa, v.feedback, 'importacao'
  from (values
{',\n'.join(vals)}
  ) as v(codigo, data, pontuacao, expectativa, feedback)
  join certames c on c.ano = {ANO}
  join criterios k on k.certame_id = c.id and k.codigo = v.codigo and k.subpremio_id is null
  join tribunais t on t.sigla = {q(SIGLA)}
on conflict (tribunal_id, criterio_id, data) do update set
  pontuacao = excluded.pontuacao, expectativa_final = excluded.expectativa_final, feedback = excluded.feedback, origem = 'importacao'
  where not exists (select 1 from acompanhamentos a where a.tribunal_id = medicoes_quinzenais.tribunal_id
                     and a.criterio_id = medicoes_quinzenais.criterio_id and a.validado_em is not null);
"""


def sql_stakeholders():
    vals = []
    for cod, r in registros.items():
        nomes = [UNIDADE_ALIAS.get(n.upper(), n) for n in r['stake_nomes']]
        if nomes:
            vals.append(f"  ({q(cod)}, {arr(list(dict.fromkeys(nomes)))})")
    if not vals:
        return ''
    return f"""
-- Stakeholders: nomes da planilha que correspondem a siglas de unidades do tribunal; sem a unidade responsável;
-- acrescenta aos já marcados (não apaga); critério validado pelo gestor não é alterado. Tabela associativa (migração 030).
insert into acompanhamento_stakeholders (tribunal_id, criterio_id, unidade_id)
select distinct ac.tribunal_id, ac.criterio_id, u.id
  from (values
{',\n'.join(vals)}
  ) as v(codigo, siglas)
  join certames c on c.ano = {ANO}
  join criterios k on k.certame_id = c.id and k.codigo = v.codigo and k.subpremio_id is null
  join tribunais t on t.sigla = {q(SIGLA)}
  join acompanhamentos ac on ac.tribunal_id = t.id and ac.criterio_id = k.id and ac.validado_em is null
  join unidades u on u.tribunal_id = ac.tribunal_id and upper(u.sigla) = any(select upper(n) from unnest(v.siglas) n)
                 and u.id is distinct from ac.unidade_criterio_id
on conflict do nothing;
"""

n = lambda v: 'null' if v is None else (str(int(v)) if float(v).is_integer() else f'{v:.2f}')
acomp_vals, med_vals = [], []
for cod, r in registros.items():
    acomp_vals.append(f"  ({q(cod)}, {n(r['meta'])}, {q(r['diagnostico'])}, {q(r['plano'])}, {q(r['situacao'])}, {n(r['anterior'])})")
    for m in r['medicoes']:
        med_vals.append(f"  ({q(cod)}, '{m['competencia']:%Y-%m-%d}', {n(m['pontuacao'])}, {n(m['expectativa'])}, {q(m['feedback'])})")

sql = f"""-- Gerado por scripts/importar-planilha-mestre.py {ANO} {SIGLA} {ARQ.name} em {dt.date.today():%d/%m/%Y}
-- Acompanhamento do Prêmio CNJ de Qualidade {ANO} do {SIGLA}: meta, diagnóstico, plano de ação, situação, resultado do ano
-- anterior e medições mensais. Idempotente: atualiza o acompanhamento (sem mexer nas unidades responsáveis) e substitui as
-- medições importadas das competências presentes na planilha.
begin;
do $$
declare v_trib uuid; v_cert uuid; v_falta text;
begin
  select id into v_trib from tribunais where sigla = {q(SIGLA)};
  select id into v_cert from certames where ano = {ANO};
  if v_trib is null or v_cert is null then raise exception 'Tribunal ou certame não encontrado'; end if;

  create temp table _acomp (codigo text, meta numeric, diagnostico text, plano text, situacao text, anterior numeric) on commit drop;
  insert into _acomp values
{',\n'.join(acomp_vals)};

  create temp table _med (codigo text, competencia date, pontuacao numeric, expectativa numeric, feedback text) on commit drop;
  insert into _med values
{',\n'.join(med_vals)};

  select string_agg(x.codigo, ', ') into v_falta
    from (select codigo from _acomp union select codigo from _med) x
   where not exists (select 1 from criterios k where k.certame_id = v_cert and k.codigo = x.codigo and k.subpremio_id is null);
  if v_falta is not null then raise exception 'Códigos inexistentes no certame: %', v_falta; end if;

  update acompanhamentos ac set
    meta_pontuacao = a.meta, diagnostico = a.diagnostico, plano_acao = a.plano,
    situacao = coalesce(a.situacao::situacao_t, ac.situacao), pontuacao_ano_anterior = a.anterior
    from _acomp a join criterios k on k.certame_id = v_cert and k.codigo = a.codigo and k.subpremio_id is null
   where ac.tribunal_id = v_trib and ac.criterio_id = k.id;

  insert into acompanhamentos (tribunal_id, criterio_id, meta_pontuacao, diagnostico, plano_acao, situacao, pontuacao_ano_anterior)
  select v_trib, k.id, a.meta, a.diagnostico, a.plano, coalesce(a.situacao, 'nao_iniciado')::situacao_t, a.anterior
    from _acomp a join criterios k on k.certame_id = v_cert and k.codigo = a.codigo and k.subpremio_id is null
   where not exists (select 1 from acompanhamentos x where x.tribunal_id = v_trib and x.criterio_id = k.id);

  insert into medicoes (tribunal_id, criterio_id, competencia, pontuacao, expectativa_final, feedback, origem)
  select v_trib, k.id, m.competencia, m.pontuacao, m.expectativa, m.feedback, 'importacao'
    from _med m join criterios k on k.certame_id = v_cert and k.codigo = m.codigo and k.subpremio_id is null
  on conflict (tribunal_id, criterio_id, competencia) do update set
    pontuacao = excluded.pontuacao, expectativa_final = excluded.expectativa_final, feedback = excluded.feedback, origem = 'importacao';
end $$;
{sql_stakeholders()}
{sql_quinzenais()}
commit;
"""

saida = RAIZ / 'supabase/data/acompanhamentos'
saida.mkdir(parents=True, exist_ok=True)
(saida / f'{ANO}_{SIGLA}.sql').write_text(sql, encoding='utf-8')
(saida / f'{ANO}_{SIGLA}_quinzenais.sql').write_text(f'-- Só as medições quinzenais (ver {ANO}_{SIGLA}.sql)\nbegin;\n{sql_quinzenais()}commit;\n', encoding='utf-8')
(saida / f'{ANO}_{SIGLA}_stakeholders.sql').write_text(f'-- Só os stakeholders (ver {ANO}_{SIGLA}.sql)\nbegin;\n{sql_stakeholders()}commit;\n', encoding='utf-8')
(saida / f'{ANO}_{SIGLA}.json').write_text(json.dumps(registros, ensure_ascii=False, indent=1, default=str), encoding='utf-8')

# ---------------------------------------------------------------- relatório
sem_planilha = [c for c in ITENS if c not in registros and ITENS[c]['ativo'] and maximo(c)]
rel = [f'# Importação da PLANILHA_MESTRE · {SIGLA} · Prêmio {ANO}', '',
       f'- Linhas na MATRIZ: {len(matriz)} · DIAGNÓSTICOS: {len(diag)} · MEDICOES: {len(meds)}',
       f'- Itens do sistema preenchidos: {len(registros)} · medições mensais: {len(med_vals)}',
       f'- Competências: {", ".join(sorted({m["competencia"].strftime("%m/%Y") for r in registros.values() for m in r["medicoes"]}))} '
       '(última medição quinzenal de cada mês)', '',
       '## Mapeamento planilha → sistema', '', '| ID planilha | Apelido | Código no sistema |', '|---|---|---|']
rel += [f'| {a} | {b} | {c} |' for a, b, c in mapa_relatorio]
rel += ['', '## Itens do sistema (Justiça Estadual) sem linha na planilha', '']
rel += [f'- {c} ({ITENS[c].get("apelido")})' for c in sem_planilha] or ['- nenhum']
todos_nomes = sorted({n for r in registros.values() for n in r['stake_nomes']}, key=str.lower)
rel += ['', '## Stakeholders: nomes da planilha', '', 'Equivalências: ' + ', '.join(f'{a} → {b}' for a, b in UNIDADE_ALIAS.items()) + '.',
        'Só viram tag os nomes iguais à sigla de uma unidade cadastrada (ou com equivalência); os demais ficam apenas no texto do diagnóstico.', '']
rel += [f'- {n}' + (f' → {UNIDADE_ALIAS[n.upper()]}' if n.upper() in UNIDADE_ALIAS else '') for n in todos_nomes]
rel += ['', '## Resultado por item (última medição)', '', '| Código | Máx. | Pontos | Expectativa | Meta | Situação | Ano anterior |', '|---|--:|--:|--:|--:|---|--:|']
for cod, r in registros.items():
    u = r['medicoes'][-1] if r['medicoes'] else {}
    rel.append(f"| {cod} | {fmt(maximo(cod))} | {fmt(u.get('pontuacao'))} | {fmt(u.get('expectativa'))} | {fmt(r['meta'])} | {r['situacao'] or '—'} | {fmt(r['anterior'])} |")
alertas = list(OrderedDict.fromkeys(alertas))
rel += ['', '## Alertas', ''] + ([f'- {a}' for a in alertas] or ['- nenhum'])
(saida / f'{ANO}_{SIGLA}_relatorio.md').write_text('\n'.join(rel) + '\n', encoding='utf-8')
print(f'{len(registros)} itens, {len(med_vals)} medições → {saida / f"{ANO}_{SIGLA}.sql"}')
print('alertas:', len(alertas))
for a in alertas:
    print(' -', a)
