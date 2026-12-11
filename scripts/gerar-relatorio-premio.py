#!/usr/bin/env python3
"""Gera o relatório "Prêmio CNJ de Qualidade 2026 – resultados do tribunal" (HTML e PDF), para qualquer tribunal.

Uso:
    python3 scripts/extrair-dados-relatorio.py                       # dados do banco (fora do controle de versão)
    python3 scripts/gerar-relatorio-premio.py --tribunal TJSC        # HTML + PDF em docs/relatorios/premio-2026/TJSC/
    python3 scripts/gerar-relatorio-premio.py --tribunal TJGO --validar   # só confere o conteúdo com as fichas
    python3 scripts/gerar-relatorio-premio.py --tribunal TJGO --dossie    # dados para redigir o conteúdo

Entradas: supabase/data/resultados_oficiais/relatorio/*.jsonl (fichas oficiais, selos, portes e faixas de todos os
ramos), supabase/data/premio_2026.json e premio_2027.json (regulamentos), os textos gerais em
scripts/relatorio_textos.py e o conteúdo analítico do tribunal em docs/relatorios/premio-2026/conteudo/<SIGLA>.json
(perdas por item, diagnósticos, ações e pacotes; o gerador confere tudo com as fichas). O grupo de comparação é o
ramo e o porte do tribunal na edição; os selos seguem as faixas oficiais do ramo e do porte. O PDF é impresso pelo
Chromium do Playwright, em duas passagens: a primeira lê do sumário do PDF a página de cada título.
"""
import argparse
import html
import json
import math
import statistics
import subprocess
import sys
from collections import defaultdict
from pathlib import Path
from types import SimpleNamespace

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import relatorio_textos as G  # noqa: E402  (textos gerais)

_ap = argparse.ArgumentParser()
_ap.add_argument("--tribunal", default="TJSC")
_ap.add_argument("--validar", action="store_true")
_ap.add_argument("--dossie", action="store_true")
ARGS = _ap.parse_args()

DADOS = RAIZ / "supabase/data/resultados_oficiais/relatorio"
BASE = RAIZ / "docs/relatorios/premio-2026"
ANO, ANT, PROX, TRIB = 2026, 2025, 2027, ARGS.tribunal.upper()
SAIDA = BASE / TRIB
ANOS = list(range(2020, ANO + 1))
# acompanhamento do ciclo anterior (planilha mestre do tribunal, fora do controle de versão): quando existe, o
# relatório ganha o capítulo 7 (execução do ciclo anterior) e os capítulos seguintes avançam um número
TM_ARQ = RAIZ / "supabase/data/acompanhamentos" / TRIB / f"tabela_mestre_{ANT}.json"
DESLOC = 1 if TM_ARQ.exists() and not ARGS.dossie else 0
EIXOS = [("GOV", "Governança", "Art. 9º"), ("PRO", "Produtividade", "Art. 10"),
         ("TRA", "Transparência", "Art. 11"), ("DAT", "Dados e Tecnologia", "Art. 12")]
EIXO_NOME = {c: n for c, n, _ in EIXOS}
SELOS3 = ("Prata", "Ouro", "Diamante")

# cores (paleta de referência da skill de visualização; texto sempre nas tintas de texto)
C = dict(ink="#191919", ink2="#5c5c5c", ink3="#8a8a8a", grid="#e6e6e6", surf="#ffffff", tint="#f4f6f9",
         s1="#257de0", s1d="#1757ac", par="#a3a3a3", neg="#ec4647", pos="#257de0", navy="#0e3d7e",
         prata="#9aa3ad", ouro="#c8961e", diam="#3f8fd2")
SELO_COR = {"Prata": C["prata"], "Ouro": C["ouro"], "Diamante": C["diam"]}


# ------------------------------------------------------------------------------------------- dados
def jl(nome):
    return [json.loads(x) for x in open(DADOS / f"{nome}.jsonl", encoding="utf-8")]


def num(v):
    return float(v) if v is not None else 0.0


rows = jl("resultados")
reqs = jl("requisitos")
selos = jl("selos")
faixas = jl("selo_faixas")
REQ = {r["codigo"]: r for r in reqs}
P26 = json.load(open(RAIZ / "supabase/data/premio_2026.json", encoding="utf-8"))
P27 = json.load(open(RAIZ / "supabase/data/premio_2027.json", encoding="utf-8"))
SELO = {(s["ano"], s["sigla"]): s for s in selos}
if (ANO, TRIB) not in SELO:
    raise SystemExit(f"{TRIB}: sem resultado oficial em {ANO}.")
ACOMP = {r["ano"]: r for r in jl("acompanhamento") if r["sigla"] == TRIB}

S_ANO = SELO[(ANO, TRIB)]
RAMO, PORTE, NOME = S_ANO["ramo"], S_ANO["porte"], S_ANO["nome"]
CATEGORIA = S_ANO["categoria"]                                 # "Justiça Estadual – Médio Porte"
PKEY = "superiores" if RAMO == "superiores" else RAMO          # chave de pontos no regulamento
TKEY = TRIB if RAMO == "superiores" else RAMO                  # chave de totais no regulamento
RAMO_NOME = {"estadual": "Justiça Estadual", "federal": "Justiça Federal", "trabalho": "Justiça do Trabalho",
             "eleitoral": "Justiça Eleitoral", "militar": "Justiça Militar Estadual",
             "superiores": "Tribunais Superiores"}[RAMO]
_TIPO = {"estadual": ("tribunal de justiça", "tribunais de justiça"),
         "federal": ("tribunal regional federal", "tribunais regionais federais"),
         "trabalho": ("tribunal regional do trabalho", "tribunais regionais do trabalho"),
         "eleitoral": ("tribunal regional eleitoral", "tribunais regionais eleitorais"),
         "militar": ("tribunal de justiça militar", "tribunais de justiça militar"),
         "superiores": ("tribunal superior", "tribunais superiores")}[RAMO]
PORTE_TXT = {"grande": "grande porte", "medio": "médio porte", "pequeno": "pequeno porte"}.get(PORTE or "", "")
GRUPO_DESC = f"{_TIPO[1]} de {PORTE_TXT}" if PORTE else _TIPO[1]          # "tribunais de justiça de médio porte"
CATEG_CURTA = f"{RAMO_NOME} · {PORTE_TXT}" if PORTE else RAMO_NOME

grupo = [s for s in selos if s["ano"] == ANO and s["ramo"] == RAMO and s["porte"] == PORTE]
grupo.sort(key=lambda s: s["colocacao"])
SIGLAS = [s["sigla"] for s in grupo]
PARES = [s for s in SIGLAS if s != TRIB]
NP = len(PARES)
NMIN = max(1, math.ceil(0.6 * NP))         # pares com nota máxima para o ponto sensível ser "próprio" (5 de 8)
PARES_TXT = f"{NP} {'par' if NP == 1 else 'pares'}" + (f" de {PORTE_TXT}" if PORTE else "")

# pontuação por requisito, por linha da ficha e total
por_req = defaultdict(lambda: [0.0, 0.0])        # (ano, sigla, req) -> [pt, mx]
por_linha = {}                                   # (ano, sigla, req, alinea) -> (pt, mx)
total = defaultdict(lambda: [0.0, 0.0])          # (ano, sigla) -> [pt (com penalidades), mx]
coment = {}
rows_trib = []
for r in rows:
    k = (r["ano"], r["sigla"])
    if r["tipo"] == "criterio":
        total[k][1] += num(r["mx"])
        if r["req"]:
            por_req[(r["ano"], r["sigla"], r["req"])][0] += num(r["pt"])
            por_req[(r["ano"], r["sigla"], r["req"])][1] += num(r["mx"])
            por_linha[(r["ano"], r["sigla"], r["req"], r["alinea"])] = (num(r["pt"]), num(r["mx"]))
            if r["sigla"] == TRIB and r["com"]:
                coment[(r["ano"], r["req"], r["alinea"])] = r["com"]
    total[k][0] += num(r["pt"])
    if r["sigla"] == TRIB and r["ano"] in (ANT, ANO):
        rows_trib.append(r)

eixo_tot = defaultdict(lambda: [0.0, 0.0])        # (ano, sigla, eixo) -> [pt, mx]
for r in jl("totais_eixo"):
    if r["eixo"]:
        eixo_tot[(r["ano"], r["sigla"], r["eixo"])] = [num(r["pt"]), num(r["mx"])]

pt26, mx26 = total[(ANO, TRIB)]
pt25, mx25 = total.get((ANT, TRIB), [0.0, 0.0])
PERC26 = num(S_ANO["percentual"])   # percentual oficial (arredondamento do CNJ)
PERC25 = num(SELO[(ANT, TRIB)]["percentual"]) if (ANT, TRIB) in SELO else None
TEM_ANT = (ANT, TRIB) in SELO and mx25 > 0


def pts_item(it, pkey=None):
    """pontuação do item para o tribunal (exceções por sigla prevalecem; None = não se aplica)."""
    exc = it.get("excecoes") or {}
    if TRIB in exc:
        return exc[TRIB]
    return (it.get("pontos") or {}).get(pkey or PKEY)


# requisitos de 2026 aplicáveis ao tribunal (com linha na ficha), na ordem da Portaria
REQS26 = [rq for rq in P26["requisitos"]
          if sum((pts_item(it) or 0) for it in rq["itens"]) > 0 and (ANO, TRIB, rq["codigo"]) in por_req]
ROT = {}   # código 2026 -> rótulo do apêndice (A.1.6) e da análise (7.1.6)
for i, (ec, _, _) in enumerate(EIXOS, 1):
    n = 0
    for rq in REQS26:
        if rq["eixo_codigo"] == ec:
            n += 1
            ROT[rq["codigo"]] = (f"A.{i}.{n}", f"{7 + DESLOC}.{i}.{n}")
RQ26 = {rq["codigo"]: rq for rq in REQS26}
IT26 = {it["codigo"]: it for rq in REQS26 for it in rq["itens"]}
RQ27_DE = {rq["codigo_anterior"]: rq for rq in P27["requisitos"] if rq.get("codigo_anterior")}
IT27_DE = {it["codigo_anterior"]: it for rq in P27["requisitos"] for it in rq["itens"] if it.get("codigo_anterior")}


def pts27(rq27):
    return sum((pts_item(it) or 0) for it in rq27["itens"]) if rq27 else None


def pct(pt, mx):
    return 100.0 * pt / mx if mx else None


def hist_serie(cod26):
    """% da pontuação máxima por ano: tribunal e média dos pares, pela série histórica do requisito."""
    serie = REQ[cod26]["serie"]
    codigos = defaultdict(list)
    for r in reqs:
        if r["serie"] == serie and r["ano"] <= ANO:
            codigos[r["ano"]].append(r["codigo"])
    out = {}
    for ano in ANOS:
        vals = {}
        for s in SIGLAS:
            pt = mx = 0.0
            for c in codigos.get(ano, []):
                v = por_req.get((ano, s, c))
                if v:
                    pt += v[0]
                    mx += v[1]
            if mx > 0:
                vals[s] = pct(pt, mx)
        if TRIB in vals:
            pares = [v for k, v in vals.items() if k != TRIB]
            out[ano] = (vals[TRIB], statistics.mean(pares) if pares else None)
    return out


def anterior(cod26):
    ant = REQ[cod26]["codigo_anterior"]
    v = por_req.get((ANT, TRIB, ant)) if ant else None
    return ant, v


# selos: faixas oficiais do ramo e do porte (limiar "acima de", colocação na categoria e piso)
FX = {(f["ano"], f["selo"]): f for f in faixas if f["ramo"] == RAMO and f["porte"] == PORTE}
LIM = {s: num(FX[(ANO, s)]["acima_de"]) for s in SELOS3}
COL = {s: FX[(ANO, s)]["colocacao"] for s in SELOS3}
PISO = {s: num(FX[(ANO, s)]["piso"]) for s in SELOS3}
SELO_ATUAL = S_ANO["selo"]                    # pode ser None (sem selo)
RANK = {None: 0, "Prata": 1, "Ouro": 2, "Diamante": 3, "Excelência": 4}


def limiar_pts(perc, mx=None):
    """menor pontuação inteira estritamente acima de perc% (regra 'acima de')."""
    alvo = perc * (mx or mx26) / 100
    return int(alvo) + 1


def via_colocacao(selo):
    """pontos para obter o selo pela colocação: superar o último colocado que ainda o obteria (com o piso)."""
    col = COL[selo]
    if not col or len(grupo) < col:
        return None
    alvo_sig = grupo[col - 1]
    if alvo_sig["sigla"] == TRIB or S_ANO["colocacao"] <= col:
        return None
    alvo = max(limiar_pts(num(alvo_sig["percentual"])), math.ceil(PISO[selo] * mx26 / 100))
    return alvo, alvo_sig


# ------------------------------------------------------------------------------------ conteúdo
def carregar_conteudo():
    arq = BASE / "conteudo" / f"{TRIB}.json"
    if not arq.exists():
        return None
    d = json.load(open(arq, encoding="utf-8"))
    return SimpleNamespace(
        PERDAS=d["perdas"], REQ=d.get("req", {}), REQ_MAX={**G.REQ_MAX_GERAL, **d.get("req_max", {})},
        MENSAGENS=[tuple(m) for m in d.get("mensagens", [])], CONCLUSAO=d.get("conclusao", []),
        ACAO_ITEM={tuple(k.split("|")) if "|" in k else (k, None): v for k, v in d.get("acao_item", {}).items()},
        DELTA_CAUSA={k: [tuple(x) for x in v] for k, v in d.get("delta_causa", {}).items()},
        MUDANCAS=d.get("mudancas", []), MUDANCAS_NOTA=d.get("mudancas_nota", ""), MUDANCAS_INTRO=d.get("mudancas_intro", ""),
        HORIZONTES=d.get("horizontes", []), ROTINAS=d.get("rotinas"), PACOTES=d.get("pacotes", {}),
        TRAJETORIA=d.get("trajetoria", ""), CONTEXTO_NOTA=d.get("contexto_nota", ""), ACOMP_TXT=d.get("acompanhamento", {}), CAUSAS=G.CAUSAS, INTRO=G.INTRO, ACOMPANHAMENTO=G.ACOMPANHAMENTO,
        REFERENCIAS=G.REFERENCIAS)


T = carregar_conteudo()
if T is None and not ARGS.dossie:
    raise SystemExit(f"{TRIB}: falta o conteúdo em {BASE / 'conteudo' / (TRIB + '.json')} (use --dossie).")
for _p in (T.PERDAS if T else []):
    _p["item"] = _p.get("item") or None
    _k = (_p["req"], _p["item"])
    if _k not in (T.ACAO_ITEM if T else {}):
        T.ACAO_ITEM[_k] = ""


# delta 2025 → 2026 dos pontos não obtidos, por requisito
delta_req, novos26 = {}, []
for rq in REQS26:
    c = rq["codigo"]
    v = por_req.get((ANO, TRIB, c))
    ant, va = anterior(c)
    if not v:
        continue
    if va and TEM_ANT:
        delta_req[c] = (v[1] - v[0]) - (va[1] - va[0])
    else:
        novos26.append(c)
        delta_req[c] = v[1] - v[0]
usados25 = {REQ[c]["codigo_anterior"] for c in delta_req if c not in novos26}
extintos25 = []
for r in reqs:
    if TEM_ANT and r["ano"] == ANT and r["codigo"] not in usados25:
        v = por_req.get((ANT, TRIB, r["codigo"]))
        if v and v[1] > 0:
            extintos25.append((r, v))


# ------------------------------------------------------------------------------- conferências
def conferir():
    """confere o conteúdo com as fichas; devolve a lista de problemas (vazia = ok)."""
    erros = []
    perda_req = defaultdict(float)
    for p in T.PERDAS:
        for k in ("req", "rotulo", "perda", "apurado", "exigido", "margem", "causa", "gov", "pac"):
            if k not in p:
                erros.append(f"perda sem '{k}': {p.get('req')} {p.get('item')}")
        perda_req[p["req"]] += p["perda"]
        if abs(sum(p["pac"].values()) - p["perda"]) > 0.01:
            erros.append(f"pacotes não somam a perda: {p['req']} {p['item']}")
        if p["causa"] not in G.CAUSAS:
            erros.append(f"causa inválida: {p['req']} {p['item']} {p['causa']}")
        if p["gov"] not in ("Alta", "Média", "Baixa"):
            erros.append(f"governabilidade inválida: {p['req']} {p['item']} {p['gov']}")
        if set(p["pac"]) - set(SELOS3):
            erros.append(f"pacote inválido: {p['req']} {p['item']} {list(p['pac'])}")
        if p["req"] not in RQ26:
            erros.append(f"requisito fora do regulamento do tribunal: {p['req']}")
        if not T.ACAO_ITEM.get((p["req"], p["item"])):
            erros.append(f"falta acao_item '{p['req']}|{p['item'] or ''}'")
    for rq in REQS26:
        c = rq["codigo"]
        v = por_req.get((ANO, TRIB, c))
        perda = v[1] - v[0]
        if abs(perda - perda_req.get(c, 0)) > 0.01:
            erros.append(f"{c}: perdas do conteúdo = {perda_req.get(c, 0):g}, ficha = {perda:g}")
        if perda > 0.001 and not (T.REQ.get(c, {}).get("diag") and T.REQ.get(c, {}).get("acao")):
            erros.append(f"{c}: falta req.diag/acao")
        if TEM_ANT and abs(delta_req.get(c, 0)) > 0.001 and not (c in novos26 and c not in T.DELTA_CAUSA):
            soma = sum(x for _, x in T.DELTA_CAUSA.get(c, []))
            if abs(soma - delta_req[c]) > 0.01:
                erros.append(f"{c}: delta_causa soma {soma:g}, esperado {delta_req[c]:g} (2026 − 2025 dos pontos não obtidos)")
            for k, _ in T.DELTA_CAUSA.get(c, []):
                if k not in ("doc", "regra", "novo", "piora", "melhora"):
                    erros.append(f"{c}: categoria de delta inválida {k}")
    if not (3 <= len(T.MENSAGENS) <= 6):
        erros.append("mensagens: use de 3 a 6 [título, texto]")
    if len(T.CONCLUSAO) < 3:
        erros.append("conclusao: ao menos 3 parágrafos")
    if not T.HORIZONTES:
        erros.append("horizontes: faltam as ações por horizonte")
    return erros


if T is not None and not ARGS.dossie:
    _erros = conferir()
    if _erros:
        print(f"{TRIB}: conteúdo com {len(_erros)} problema(s):")
        for _x in _erros:
            print("  -", _x)
        raise SystemExit(1)
    if ARGS.validar:
        print(f"{TRIB}: conteúdo conferido com as fichas (ok).")
        raise SystemExit(0)

if T is not None:
    for _c, _v in delta_req.items():           # requisitos novos sem causa declarada entram como "novo"
        if _c in novos26 and _c not in T.DELTA_CAUSA and _v:
            T.DELTA_CAUSA[_c] = [("novo", _v)]
    PAC = {s: sum(p["pac"].get(s, 0) for p in T.PERDAS) for s in SELOS3}
    QUASE = [p for p in T.PERDAS if p.get("quase")]
    QUASE_PTS = sum(p["pac"].get("Prata", 0) + p["pac"].get("Ouro", 0) for p in QUASE)


# ------------------------------------------------------- execução do ciclo anterior (planilha mestre)
TM, TM_REQ = None, {}
if DESLOC:
    TM = json.loads(TM_ARQ.read_text(encoding="utf-8"))
    TM_REQ = defaultdict(list)
    for _i in TM["itens"]:
        TM_REQ[_i["requisito"]].append(_i)
        _i["res_pre"] = _i["res"] = _i["resultado"] or 0.0
        _ef = [m["expectativa"] for m in _i["medicoes"] if m["expectativa"] is not None]
        _pf = [m["pontos"] for m in _i["medicoes"] if m["pontos"] is not None]
        _i["ef"] = _ef[-1] if _ef else (_i["expectativa_inicio"] or 0.0)        # expectativa na última medição
        _i["pf"] = _pf[-1] if _pf else (_i["pontos_inicio"] or 0.0)             # pontos registrados na última medição
        _e1 = [m["expectativa"] for m in _i["medicoes"][:1] if m["expectativa"] is not None]
        _i["ei_def"] = _i["expectativa_inicio"] is not None                     # expectativa inicial definida
        _i["ei"] = _i["expectativa_inicio"] if _i["ei_def"] else (_e1[0] if _e1 else _i["ef"])
    # o resultado da planilha é o preliminar do CNJ; o oficial (após recursos) é distribuído pelos itens do requisito
    TM["recursos"] = []
    for _c, _lst in TM_REQ.items():
        _v = por_req.get((ANT, TRIB, _c))
        _gap = (_v[0] if _v else 0.0) - sum(i["res_pre"] for i in _lst)
        if abs(_gap) > 0.01:
            _base = [(i, i["maximo"] - i["res_pre"]) for i in _lst] if _gap > 0 else [(i, i["res_pre"]) for i in _lst]
            _tot = sum(b for _, b in _base) or 1.0
            for i, b in _base:
                i["res"] = i["res_pre"] + _gap * b / _tot
            TM["recursos"].append((_c, _gap))


# --------------------------------------------------------------------------------- formatação
def f1(v, casas=1):
    return f"{v:,.{casas}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def f0(v):
    return f1(v, 0)


def fp(v, casas=2):
    return f1(v, casas) + "%"


def fpt(v):
    return f1(v, 2) if abs(v - round(v)) > 0.001 else f0(v)


def e(s):
    return html.escape(str(s), quote=True)


def curto(cod26, n=40):
    """título do requisito cortado em fronteira de palavra."""
    t = RQ26[cod26]["titulo"]
    for a, b in (("Índice de Produtividade Comparada da Justiça (IPC-Jus)", "IPC-Jus"),
                 ("Índice de Governança, Gestão e Infraestrutura de TIC (iGov-TIC-JUD)", "iGov-TIC-JUD"),
                 ("Priorização do Primeiro Grau de Jurisdição", "Priorização do 1º grau")):
        t = t.replace(a, b)
    if len(t) <= n:
        return t
    corte = t[:n].rsplit(" ", 1)[0].rstrip(" ,–-(")
    return corte + "…"


def ref(cod26, texto=None):
    """referência a um critério: texto + rótulo do apêndice com link."""
    a = ROT[cod26][0]
    t = texto or RQ26[cod26]["referencia"]
    return f'{e(t)} <a class="ref" href="#ap-{cod26}">[{a}]</a>'


def item_ref(p):
    rq = RQ26[p["req"]]
    t = rq["referencia"] + (f", {p['item'].replace('m', 'Meta ') if p['item'].startswith('m') else p['item']}"
                            if p["item"] else "")
    return ref(p["req"], t)


# ------------------------------------------------------------------------------------ gráficos
def svg(w, h, body, titulo, desc=""):
    return (f'<svg class="chart" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" '
            f'xmlns="http://www.w3.org/2000/svg" font-family="Inter, Helvetica, Arial, sans-serif">'
            f'<title>{e(titulo)}</title><desc>{e(desc)}</desc>{body}</svg>')


def txt(x, y, s, size=9, fill=None, anchor="start", weight=400, extra=""):
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size * 1.15:.1f}" fill="{fill or C["ink2"]}" '
            f'text-anchor="{anchor}" font-weight="{weight}" {extra}>{e(s)}</text>')


def bar_h(x, y, w, h, cor, r=3, tip=""):
    """barra horizontal com a ponta arredondada (4px) e a base reta."""
    if w <= 0:
        return ""
    r = min(r, w, h / 2)
    d = (f"M{x:.1f},{y:.1f} h{w - r:.1f} a{r},{r} 0 0 1 {r},{r} v{h - 2 * r:.1f} "
         f"a{r},{r} 0 0 1 {-r},{r} h{-(w - r):.1f} z")
    return f'<path d="{d}" fill="{cor}"><title>{e(tip)}</title></path>'


def bar_v(x, y0, w, h, cor, r=3, tip=""):
    """coluna crescendo a partir de y0 (base) para cima."""
    if h <= 0:
        return ""
    r = min(r, w / 2, h)
    y = y0 - h
    d = (f"M{x:.1f},{y0:.1f} v{-(h - r):.1f} a{r},{r} 0 0 1 {r},{-r} h{w - 2 * r:.1f} "
         f"a{r},{r} 0 0 1 {r},{r} v{h - r:.1f} z")
    return f'<path d="{d}" fill="{cor}"><title>{e(tip)}</title></path>'


def graf_historico(cod26, w=330, h=150):
    hs = hist_serie(cod26)
    if len(hs) < 2:
        return None
    ml, mr, mt, mb = 30, 44, 22, 20
    pw, ph = w - ml - mr, h - mt - mb
    vals = [v for a in hs for v in hs[a] if v is not None]
    ymin = min(0, min(vals))
    ymin = -50 if ymin < 0 else 0
    X = lambda a: ml + pw * (a - ANOS[0]) / (ANOS[-1] - ANOS[0])
    Y = lambda v: mt + ph * (100 - v) / (100 - ymin)
    b = []
    for g in ([ymin, 0, 50, 100] if ymin < 0 else [0, 50, 100]):
        b.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{Y(g):.1f}" y2="{Y(g):.1f}" stroke="{C["grid"]}" stroke-width="1"/>')
        b.append(txt(ml - 5, Y(g) + 3, f"{g:.0f}%", 8, C["ink3"], "end"))
    for a in ANOS:
        b.append(txt(X(a), h - 6, str(a), 8, C["ink3"], "middle"))
    fins = []
    for idx, (nome, cor, larg) in enumerate([("Média dos pares", C["par"], 2), (TRIB, C["s1"], 2)]):
        pts = [(a, hs[a][1 if idx == 0 else 0]) for a in sorted(hs) if hs[a][1 if idx == 0 else 0] is not None]
        if not pts:
            continue
        d = " ".join(f"{'M' if i == 0 else 'L'}{X(a):.1f},{Y(v):.1f}" for i, (a, v) in enumerate(pts))
        b.append(f'<path d="{d}" fill="none" stroke="{cor}" stroke-width="{larg}" stroke-linejoin="round" stroke-linecap="round"/>')
        for a, v in pts:
            b.append(f'<circle cx="{X(a):.1f}" cy="{Y(v):.1f}" r="{4 if idx else 3}" fill="{cor}" stroke="#fff" stroke-width="2">'
                     f'<title>{nome} {a}: {f1(v, 0)}%</title></circle>')
        fins.append((Y(pts[-1][1]), f"{f1(pts[-1][1], 0)}%", idx, X(pts[-1][0])))
    if len(fins) == 2:
        (yp, tp, _, xp), (yt, tt, _, xt) = fins
        if abs(yp - yt) < 11:          # afasta os rótulos finais: o de maior valor sobe
            meio = (yp + yt) / 2
            if yt <= yp:
                yt, yp = meio - 5.5, meio + 5.5
            else:
                yt, yp = meio + 5.5, meio - 5.5
        fins = [(yp, tp, 0, xp), (yt, tt, 1, xt)]
    for y, t, idx, x in fins:
        b.append(txt(x + 7, y + 3.5, t, 8.5, C["ink"] if idx else C["ink2"], weight=600 if idx else 400))
    # legenda
    b.append(f'<circle cx="{ml + 4}" cy="9" r="4" fill="{C["s1"]}"/>' + txt(ml + 12, 12, TRIB, 8.5, C["ink"]))
    lx = ml + 20 + len(TRIB) * 6.2
    b.append(f'<circle cx="{lx:.1f}" cy="9" r="3" fill="{C["par"]}"/>' + txt(lx + 7, 12, f"média dos {PARES_TXT}", 8.5))
    return svg(w, h, "".join(b), f"Histórico do requisito {RQ26[cod26]['referencia']}: {TRIB} e média dos pares, % da pontuação máxima")


def graf_trajetoria(w=640, h=182):
    ml, mr, mt, mb = 36, 120, 30, 40
    pw, ph = w - ml - mr, h - mt - mb
    serie = [(a, num(SELO[(a, TRIB)]["percentual"])) for a in ANOS if (a, TRIB) in SELO]
    media = []
    for a in ANOS:
        vs = [num(SELO[(a, s)]["percentual"]) for s in PARES if (a, s) in SELO]
        if vs:
            media.append((a, statistics.mean(vs)))
    todos = [v for _, v in serie + media] + list(LIM.values())
    lo = max(0, 5 * math.floor((min(todos) - 2) / 5))
    hi = min(100, 5 * math.ceil((max(todos) + 4) / 5))
    passo = 10 if hi - lo > 30 else 5
    X = lambda a: ml + pw * (a - ANOS[0]) / (ANOS[-1] - ANOS[0])
    Y = lambda v: mt + ph * (hi - v) / (hi - lo)
    b = []
    g = lo
    while g <= hi:
        b.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{Y(g):.1f}" y2="{Y(g):.1f}" stroke="{C["grid"]}"/>')
        b.append(txt(ml - 6, Y(g) + 3, f"{g}%", 8.5, C["ink3"], "end"))
        g += passo
    for s_ in SELOS3:                                  # limiares de 2026 da categoria
        x0 = X(2023.6)
        b.append(f'<line x1="{x0:.1f}" x2="{ml + pw + 6:.1f}" y1="{Y(LIM[s_]):.1f}" y2="{Y(LIM[s_]):.1f}" stroke="{C["ink3"]}" stroke-width="1"/>')
        b.append(txt(ml + pw + 10, Y(LIM[s_]) + 3, f"{s_} > {f0(LIM[s_])}%", 8.5, C["ink2"]))
    b.append(txt(X(2023.6), mt - 8, "limiares da categoria em 2026", 8, C["ink3"]))
    for nome, pts, cor, r in (("Média dos pares", media, C["par"], 3), (TRIB, serie, C["s1"], 4.5)):
        if not pts:
            continue
        d = " ".join(f"{'M' if i == 0 else 'L'}{X(a):.1f},{Y(v):.1f}" for i, (a, v) in enumerate(pts))
        b.append(f'<path d="{d}" fill="none" stroke="{cor}" stroke-width="2" stroke-linejoin="round"/>')
        for a, v in pts:
            b.append(f'<circle cx="{X(a):.1f}" cy="{Y(v):.1f}" r="{r}" fill="{cor}" stroke="#fff" stroke-width="2">'
                     f'<title>{nome} {a}: {f1(v, 2)}%</title></circle>')
            if nome == TRIB:
                b.append(txt(X(a), Y(v) - 10, f"{f1(v, 1)}%", 8.5, C["ink"], "middle", 600))
    for a in ANOS:
        b.append(txt(X(a), h - 20, str(a), 8.5, C["ink3"], "middle"))
        sl = SELO.get((a, TRIB))
        b.append(txt(X(a), h - 6, (sl["selo"] or "sem selo") if sl else "–", 8.5, C["ink"], "middle", 600))
    rot1 = f"{TRIB} (abaixo do ano: selo obtido)"
    b.append(f'<circle cx="{ml + 4}" cy="10" r="4.5" fill="{C["s1"]}"/>' + txt(ml + 13, 13, rot1, 9, C["ink"]))
    lx = ml + 13 + len(rot1) * 5.6 + 16
    b.append(f'<circle cx="{lx:.1f}" cy="10" r="3" fill="{C["par"]}"/>' + txt(lx + 8, 13, f"média dos {PARES_TXT} de 2026", 9))
    return svg(w, h, "".join(b), f"Pontuação final do {TRIB} e da média dos pares, 2020–2026 (% da pontuação máxima)")


def graf_ranking(w=640, h=None):
    n = len(grupo)
    h = h or int(48 + 19 * n)
    ml, mr, mt, mb = 120, 60, 26, 22
    pw = w - ml - mr
    bh = min(18, (h - mt - mb) / n - 5)
    X = lambda v: ml + pw * v / 100
    b = []
    for g in (0, 25, 50, 75, 100):
        b.append(f'<line x1="{X(g):.1f}" x2="{X(g):.1f}" y1="{mt - 4}" y2="{h - mb}" stroke="{C["grid"]}"/>')
        b.append(txt(X(g), h - 8, f"{g}%", 8.5, C["ink3"], "middle"))
    for i, s in enumerate(grupo):
        y = mt + i * ((h - mt - mb) / n) + 2
        v = num(s["percentual"])
        cor = C["s1"] if s["sigla"] == TRIB else "#c9ced6"
        b.append(bar_h(X(0), y, X(v) - X(0), bh, cor, tip=f"{s['sigla']}: {f1(v, 2)}% – {s['selo'] or 'sem selo'}"))
        b.append(txt(ml - 8, y + bh / 2 + 3.5, f"{s['colocacao']}º {s['sigla']} · {s['selo'] or 'sem selo'}", 9,
                     C["ink"], "end", 600 if s["sigla"] == TRIB else 400))
        b.append(txt(X(v) + 5, y + bh / 2 + 3.5, f"{f1(v, 2)}%", 9, C["ink"], weight=600 if s["sigla"] == TRIB else 400))
    for s_, anc in zip(SELOS3, ("end", "middle", "start")):
        b.append(f'<line x1="{X(LIM[s_]):.1f}" x2="{X(LIM[s_]):.1f}" y1="{mt - 8}" y2="{h - mb}" stroke="{C["ink2"]}" stroke-width="1"/>')
        b.append(txt(X(LIM[s_]), mt - 12, s_, 8, C["ink2"], anc))
    return svg(w, h, "".join(b), f"Classificação dos {GRUPO_DESC} no Prêmio 2026")


def marcos_selo():
    """vias para os selos acima do atual: (pontos-alvo, rótulo, selo), só as que ainda faltam."""
    out = []
    for s_ in SELOS3:
        if RANK[s_] <= RANK.get(SELO_ATUAL, 0):
            continue
        vc = via_colocacao(s_)
        if vc and vc[0] < limiar_pts(LIM[s_]):
            out.append((vc[0], f"{s_} pela colocação (superar o {COL[s_]}º, {vc[1]['sigla']})", s_))
        out.append((limiar_pts(LIM[s_]), f"{s_} pelo limiar (acima de {f0(LIM[s_])}%)", s_))
    return [m for m in out if m[0] > pt26]


def graf_distancia(w=640):
    """quanto faltou, em pontos, para cada via de selo."""
    marcos = marcos_selo()
    if not marcos:
        return None
    h = 36 + 34 * len(marcos)
    ml, mr, mt, mb = 230, 120, 14, 22
    pw = w - ml - mr
    maior = max(a - pt26 for a, _, _ in marcos)
    passo = 25 if maior <= 120 else 50 if maior <= 300 else 100
    vmax = passo * math.ceil(maior * 1.1 / passo)
    X = lambda v: ml + pw * v / vmax
    linha = (h - mt - mb) / len(marcos)
    bh = 14
    b = []
    for g in range(0, vmax + 1, passo):
        b.append(f'<line x1="{X(g):.1f}" x2="{X(g):.1f}" y1="{mt - 4}" y2="{h - mb}" stroke="{C["grid"]}"/>')
        b.append(txt(X(g), h - 6, f0(g), 8, C["ink3"], "middle"))
    for i, (alvo, rot, selo) in enumerate(marcos):
        y = mt + i * linha + (linha - bh) / 2
        falta = alvo - pt26
        b.append(bar_h(X(0), y, X(falta) - X(0), bh, SELO_COR[selo], tip=f"{rot}: faltaram {f0(falta)} pontos"))
        b.append(txt(ml - 8, y + bh - 3, rot, 9, C["ink"], "end"))
        b.append(txt(X(falta) + 5, y + bh - 3, f"+{f0(falta)} pts", 9, C["ink"], weight=600))
        b.append(txt(X(falta) + 56, y + bh - 3, f"({f0(alvo)} de {f0(mx26)})", 8, C["ink3"]))
    return svg(w, h, "".join(b), f"Pontos que faltaram ao {TRIB}, em 2026, para cada via de selo")


def graf_eixos(w=640, h=200):
    series = [(f"{TRIB} 2025", C["s1d"], lambda ex: eixo_tot.get((ANT, TRIB, ex))),
              (f"{TRIB} 2026", C["s1"], lambda ex: eixo_tot.get((ANO, TRIB, ex))),
              ("Média dos pares 2026", C["par"], None)]
    ml, mr, mt, mb = 120, 50, 26, 20
    pw = w - ml - mr
    X = lambda v: ml + pw * v / 100
    gh = (h - mt - mb) / 4
    bh = 11
    b = []
    for g in (0, 25, 50, 75, 100):
        b.append(f'<line x1="{X(g):.1f}" x2="{X(g):.1f}" y1="{mt - 2}" y2="{h - mb}" stroke="{C["grid"]}"/>')
        b.append(txt(X(g), h - 6, f"{g}%", 8, C["ink3"], "middle"))
    for i, (ec, nome, _) in enumerate(EIXOS):
        y0 = mt + i * gh + 4
        b.append(txt(ml - 8, y0 + gh / 2, nome, 9, C["ink"], "end", 600))
        for j, (sn, cor, fn) in enumerate(series):
            if fn:
                v = fn(nome)
                val = 100 * v[0] / v[1] if v else None
            else:
                vs = [eixo_tot[(ANO, s, nome)] for s in PARES]
                val = statistics.mean(100 * a / m for a, m in vs)
            y = y0 + j * (bh + 2)
            b.append(bar_h(X(0), y, X(val) - X(0), bh, cor, tip=f"{nome} – {sn}: {f1(val, 1)}%"))
            b.append(txt(X(val) + 4, y + bh - 2, f"{f1(val, 1)}%", 8, C["ink"]))
    lx = ml
    for sn, cor, _ in series:
        b.append(f'<rect x="{lx}" y="5" width="10" height="10" rx="2" fill="{cor}"/>' + txt(lx + 14, 14, sn, 8.5, C["ink"]))
        lx += 14 + len(sn) * 5.2 + 18
    return svg(w, h, "".join(b), f"Percentual obtido por eixo: {TRIB} 2025, {TRIB} 2026 e média dos pares em 2026")


def graf_divergente(itens, titulo, rot_pos, rot_neg, w=640, barh=10, passo=14, unidade="pts"):
    """itens: [(rótulo, valor)] — valor > 0 em vermelho (pior), < 0 em azul (melhor)."""
    ml, mr, mt, mb = 270, 40, 30, 10
    h = mt + mb + passo * len(itens)
    pw = w - ml - mr
    vmax = max(abs(v) for _, v in itens) or 1
    z = ml + pw / 2
    X = lambda v: z + (pw / 2) * v / vmax
    b = [f'<line x1="{z:.1f}" x2="{z:.1f}" y1="{mt - 6}" y2="{h - mb + 4}" stroke="{C["ink3"]}"/>']
    b.append(txt(z + 6, mt - 12, rot_pos + " →", 8.5, C["ink2"]))
    b.append(txt(z - 6, mt - 12, "← " + rot_neg, 8.5, C["ink2"], "end"))
    for i, (rot, v) in enumerate(itens):
        y = mt + i * passo
        cor = C["neg"] if v > 0 else C["pos"]
        if v > 0:
            b.append(bar_h(z, y, X(v) - z, barh, cor, tip=f"{rot}: {fpt(v)} {unidade}"))
            b.append(txt(X(v) + 4, y + barh - 2, f"+{fpt(v)}", 8.5, C["ink"]))
        elif v < 0:
            wv = z - X(v)
            r = min(3, wv)
            d = (f"M{z:.1f},{y:.1f} h{-(wv - r):.1f} a{r},{r} 0 0 0 {-r},{r} v{barh - 2 * r:.1f} "
                 f"a{r},{r} 0 0 0 {r},{r} h{wv - r:.1f} z")
            b.append(f'<path d="{d}" fill="{cor}"><title>{e(rot)}: {fpt(v)} {unidade}</title></path>')
            b.append(txt(X(v) - 4, y + barh - 2, f"{fpt(v)}", 8.5, C["ink"], "end"))
        else:
            b.append(txt(z + 4, y + barh - 2, "0", 8.5, C["ink3"]))
        b.append(txt(ml - 10 - (0 if v >= 0 else 0), y + barh - 2, rot, 8.5, C["ink"], "end"))
    return svg(w, h, "".join(b), titulo)


def graf_cascata(passos, inicio, fim, w=640, h=250):
    """cascata dos pontos não obtidos: inicio + passos = fim."""
    ml, mr, mt, mb = 40, 20, 20, 62
    pw, ph = w - ml - mr, h - mt - mb
    n = len(passos) + 2
    cw = pw / n
    bw = min(46, cw * 0.62)
    vmax = max(inicio + sum(max(v, 0) for _, v in passos), fim) * 1.08
    Y = lambda v: mt + ph * (1 - v / vmax)
    b = []
    for g in range(0, int(vmax) + 1, 200):
        b.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{Y(g):.1f}" y2="{Y(g):.1f}" stroke="{C["grid"]}"/>')
        b.append(txt(ml - 6, Y(g) + 3, f0(g), 8, C["ink3"], "end"))
    acc = inicio
    cols = [("Não obtidos em 2025", 0, inicio, C["s1d"])]
    for rot, v in passos:
        cols.append((rot, acc, acc + v, C["neg"] if v > 0 else C["pos"]))
        acc += v
    cols.append(("Não obtidos em 2026", 0, fim, C["s1d"]))
    assert abs(acc - fim) < 0.01, (acc, fim)
    for i, (rot, a, bb, cor) in enumerate(cols):
        x = ml + i * cw + (cw - bw) / 2
        lo_, hi_ = min(a, bb), max(a, bb)
        b.append(f'<rect x="{x:.1f}" y="{Y(hi_):.1f}" width="{bw:.1f}" height="{Y(lo_) - Y(hi_):.1f}" rx="3" fill="{cor}">'
                 f'<title>{e(rot)}: {fpt(bb - a)}</title></rect>')
        val = bb - a
        lab = fpt(val) if i in (0, len(cols) - 1) else (("+" if val > 0 else "") + fpt(val))
        b.append(txt(x + bw / 2, Y(hi_) - 5, lab, 8.5, C["ink"], "middle", 600))
        # rótulo em até 3 linhas
        palavras, linhas, cur = rot.split(), [], ""
        for p in palavras:
            if len(cur) + len(p) > 15 and cur:
                linhas.append(cur)
                cur = p
            else:
                cur = (cur + " " + p).strip()
        linhas.append(cur)
        for k, ln in enumerate(linhas[:4]):
            b.append(txt(x + bw / 2, h - mb + 14 + k * 10, ln, 8, C["ink2"], "middle"))
        if 0 < i < len(cols) - 1 or i == 0:
            nx = ml + (i + 1) * cw + (cw - bw) / 2
            yb = Y(bb if i else inicio)
            b.append(f'<line x1="{x + bw:.1f}" x2="{nx:.1f}" y1="{yb:.1f}" y2="{yb:.1f}" stroke="{C["ink3"]}" stroke-width="1"/>')
    return svg(w, h, "".join(b), f"Pontos não obtidos pelo {TRIB}: de 2025 para 2026, por causa")


def graf_escada(w=640, h=205):
    ml, mr, mt, mb = 40, 150, 20, 42
    pw, ph = w - ml - mr, h - mt - mb
    passos = [("Resultado 2026", pt26, C["s1d"])]
    acc = pt26
    for s in ("Prata", "Ouro", "Diamante"):
        acc += PAC[s]
        passos.append((f"+ pacote {s}", acc, SELO_COR[s]))
    lo = min(50, 10 * math.floor((100 * pt26 / mx26 - 5) / 10))
    Y = lambda v: mt + ph * (100 - v) / (100 - lo)
    cw = pw / len(passos)
    bw = min(70, cw * 0.6)
    b = []
    for g in range(lo, 101, 10):
        b.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{Y(g):.1f}" y2="{Y(g):.1f}" stroke="{C["grid"]}"/>')
        b.append(txt(ml - 6, Y(g) + 3, f"{g}%", 8, C["ink3"], "end"))
    ant = None
    for i, (rot, v, cor) in enumerate(passos):
        p = 100 * v / mx26
        x = ml + i * cw + (cw - bw) / 2
        base = 100 * ant / mx26 if ant else lo
        if ant:
            b.append(f'<rect x="{x:.1f}" y="{Y(base):.1f}" width="{bw:.1f}" height="{Y(lo) - Y(base):.1f}" fill="#dfe6ef"/>')
        b.append(f'<rect x="{x:.1f}" y="{Y(p):.1f}" width="{bw:.1f}" height="{Y(base) - Y(p):.1f}" rx="3" fill="{cor}">'
                 f'<title>{e(rot)}: {f0(v)} pontos ({f1(p, 1)}%)</title></rect>')
        b.append(txt(x + bw / 2, Y(p) - 5, f"{f1(p, 1)}%", 9, C["ink"], "middle", 700))
        b.append(txt(x + bw / 2, h - mb + 14, rot, 8.5, C["ink"], "middle"))
        b.append(txt(x + bw / 2, h - mb + 26, f"{f0(v)} pts" if i == 0 else f"+{f0(v - ant)} pts", 8, C["ink2"], "middle"))
        ant = v
    for nome, v in ((f"{s_}: acima de {f0(LIM[s_])}%", LIM[s_]) for s_ in SELOS3):
        b.append(f'<line x1="{ml}" x2="{ml + pw + 6}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="{C["ink2"]}" stroke-width="1"/>')
        b.append(txt(ml + pw + 10, Y(v) + 3, nome, 8.5, C["ink2"]))
    return svg(w, h, "".join(b), "Potencial acumulado dos pacotes de recomendação sobre o resultado de 2026")


def cor_seq(v):
    """rampa sequencial azul (100→700) para o mapa de calor; devolve (fundo, texto)."""
    ramp = ["#f3f8fe", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
    if v is None:
        return "#ffffff", C["ink3"]
    i = min(len(ramp) - 1, max(0, int(round(v / 100 * (len(ramp) - 1)))))
    return ramp[i], ("#ffffff" if i >= 4 else C["ink"])


# ------------------------------------------------------------------------- análises (números)
def linha_req(cod):
    v = por_req.get((ANO, TRIB, cod))
    pares = [por_req.get((ANO, s, cod)) for s in PARES]
    pares = [p for p in pares if p and p[1] > 0]
    media = statistics.mean(100 * p[0] / p[1] for p in pares) if pares else None
    perdap = statistics.mean(p[1] - p[0] for p in pares) if pares else None
    nmax = sum(1 for p in pares if p[0] >= p[1] - 0.001)
    return v, media, perdap, nmax, len(pares)


# decomposição 2025 → 2026 dos pontos não obtidos (perda 2026 − perda 2025 em cada requisito)
CATEG = {
    "doc": "Falhas de comprovação",
    "regra": "Regras mais rígidas e mudanças de peso",
    "novo": "Itens e requisitos novos",
    "piora": "Piora de resultado (desempenho e dados)",
    "melhora": "Melhoras de resultado",
}
cat_tot = defaultdict(float)
if T is not None:
    for c, lst in T.DELTA_CAUSA.items():
        if c in delta_req:
            for k, x in lst:
                cat_tot[k] += x
# requisitos de 2025 extintos em 2026 com perda: saem da conta; penalidades entram como ajuste
EXT_PERDA = sum(v[1] - v[0] for _, v in extintos25) if TEM_ANT else 0.0
AJUSTE = 0.0
if T is not None and TEM_ANT:
    AJUSTE = (mx26 - pt26) - ((mx25 - pt25) - EXT_PERDA + sum(cat_tot.values()))
    if abs(AJUSTE) < 0.01:
        AJUSTE = 0.0
    else:
        _pen = {a: sum(num(r["pt"]) for r in rows if r["sigla"] == TRIB and r["ano"] == a and r["tipo"] != "criterio")
                for a in (ANT, ANO)}
        assert abs(AJUSTE - (_pen[ANT] - _pen[ANO])) < 0.01, ("delta_causa não fecha", AJUSTE, _pen)


# ------------------------------------------------------------------------------------- HTML
TOC = []   # (nível, id, título)


def h(nivel, ident, titulo, classe=""):
    import re
    if DESLOC and nivel < 3 and not ident.startswith("sx"):
        titulo = re.sub(r"^(\d+)(?=[ .])", lambda m: str(int(m.group(1)) + (DESLOC if int(m.group(1)) >= 7 else 0)), titulo)
    titulo = re.sub(r"^((?:\d+|A)(?:\.\d+)*) ", r"\1. ", titulo)   # "4.1 Título" -> "4.1. Título"
    TOC.append((nivel, ident, titulo))
    return f'<h{nivel} id="{ident}" class="{classe}">{e(titulo)}</h{nivel}>'


def par(t):
    return f"<p>{t}</p>"


def tabela(cab, linhas, classe="", larguras=None, num_cols=()):
    cols = ""
    if larguras:
        cols = "<colgroup>" + "".join(f'<col style="width:{w}">' for w in larguras) + "</colgroup>"
    th = "".join(f'<th class="{"n" if i in num_cols else ""}">{c}</th>' for i, c in enumerate(cab))
    tr = "".join("<tr>" + "".join(f'<td class="{"n" if i in num_cols else ""}">{c}</td>' for i, c in enumerate(l)) + "</tr>"
                 for l in linhas)
    return f'<table class="{classe}">{cols}<thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table>'


def figura(svg_txt, legenda, fonte="Fonte: fichas avaliativas oficiais do CNJ (resultado final)."):
    return f'<figure>{svg_txt}<figcaption><b>{legenda}</b> {fonte}</figcaption></figure>'


def tag_selo(s):
    return f'<span class="tag t-{s.lower()}">{s}</span>'


def tag_gov(g):
    return f'<span class="gov g-{g.lower()}">{g}</span>'


EXTENSO = {1: "um", 2: "dois", 3: "três", 4: "quatro", 5: "cinco", 6: "seis", 7: "sete", 8: "oito", 9: "nove",
           10: "dez", 11: "onze", 12: "doze", 13: "treze", 14: "quatorze", 15: "quinze", 16: "dezesseis"}
ART = {"Prata": "a", "Ouro": "o", "Diamante": "o"}


def lista_e(itens):
    itens = list(itens)
    return ", ".join(itens[:-1]) + " e " + itens[-1] if len(itens) > 1 else "".join(itens)


def proximo_selo():
    return next((x for x in SELOS3 if RANK[x] > RANK.get(SELO_ATUAL, 0)), None)


def tem_acomp():
    a = ACOMP.get(ANT)
    return bool(a and a.get("diagnosticos"))


def status_objetivo():
    """frase do objetivo e da capa conforme o selo obtido em 2026."""
    anteriores = [SELO[(a, TRIB)]["selo"] for a in ANOS[:-1] if (a, TRIB) in SELO]
    if not SELO_ATUAL:
        if anteriores and all(anteriores):
            return ("e explica por que o tribunal não obteve selo nesta edição — a primeira, desde 2020, em que isso ocorre",
                    "primeira vez desde 2020")
        ult = next((f"{a}: {SELO[(a, TRIB)]['selo']}" for a in reversed(ANOS[:-1])
                    if (a, TRIB) in SELO and SELO[(a, TRIB)]["selo"]), "sem selo nas edições anteriores")
        return "e explica por que o tribunal não obteve selo nesta edição", f"último selo — {ult}"
    prox = next((x for x in SELOS3 if RANK[x] > RANK[SELO_ATUAL]), None)
    sel25 = SELO.get((ANT, TRIB), {}).get("selo")
    leg = f"{ANT}: {sel25 or 'sem selo'}"
    if prox:
        return (f"e explica o que separou o tribunal do selo {prox}, depois de obter o selo {SELO_ATUAL}", leg)
    return ("e analisa o que sustenta o selo Diamante obtido e onde o tribunal ainda perde pontos", leg)


def subtitulo_capa():
    prox = proximo_selo()
    if not SELO_ATUAL:
        return "Pontos sensíveis para a não obtenção do selo"
    return f"Pontos sensíveis para a não obtenção do selo {prox}" if prox else "Pontos sensíveis do resultado"


def capa():
    hs = [(a, num(SELO[(a, TRIB)]["percentual"])) for a in ANOS if (a, TRIB) in SELO]
    w, hh = 520, 120
    vlo, vhi = min(v for _, v in hs) - 4, max(v for _, v in hs) + 4
    X = lambda a: 22 + (w - 44) * (a - ANOS[0]) / (ANOS[-1] - ANOS[0])
    Y = lambda v: 10 + (hh - 30) * (vhi - v) / (vhi - vlo)
    d = " ".join(f"{'M' if i == 0 else 'L'}{X(a):.1f},{Y(v):.1f}" for i, (a, v) in enumerate(hs))
    arte = [f'<path d="{d}" fill="none" stroke="#ffffff" stroke-opacity="0.85" stroke-width="2.5" stroke-linejoin="round"/>']
    for a, v in hs:
        arte.append(f'<circle cx="{X(a):.1f}" cy="{Y(v):.1f}" r="4.5" fill="#ffffff"/>')
        arte.append(f'<text x="{X(a):.1f}" y="{hh - 2}" font-size="10" fill="#cfe0f7" text-anchor="middle">{a}</text>')
    arte_svg = (f'<svg viewBox="0 0 {w} {hh}" width="{w}" height="{hh}" xmlns="http://www.w3.org/2000/svg" '
                f'font-family="Inter, sans-serif" aria-hidden="true">{"".join(arte)}</svg>')
    leg_selo = status_objetivo()[1]
    return f"""
<section class="capa">
  <div class="capa-topo">{e(NOME)} · Relatório à Alta Administração</div>
  <div class="capa-corpo">
    <div class="capa-sobre">Prêmio CNJ de Qualidade</div>
    <div class="capa-titulo" role="heading" aria-level="1">Resultados de 2026 e caminho para os selos em 2027</div>
    <p class="capa-sub">{subtitulo_capa()}, sob duas perspectivas — a evolução em relação a 2025
    e a comparação com os {e(GRUPO_DESC)} —, com recomendações para os selos Prata, Ouro e Diamante.</p>
    <div class="capa-numeros">
      <div><span>{fp(PERC26)}</span>pontuação final</div>
      <div><span>{S_ANO['colocacao']}º de {S_ANO['concorrentes']}</span>{e(CATEG_CURTA)}</div>
      <div><span>{e(SELO_ATUAL or 'sem selo')}</span>{e(leg_selo)}</div>
    </div>
    <div class="capa-arte">{arte_svg}<div class="capa-arte-leg">Pontuação final do {TRIB}, 2020–2026</div></div>
  </div>
  <div class="capa-rodape">Dezembro de 2026 · Base: fichas avaliativas oficiais do CNJ (resultado final, após recursos) ·
  Uso interno</div>
</section>"""


def sumario():
    return '<section class="sumario">' + '<h2 class="sem-num" id="sumario">Sumário</h2>' + "{{TOC}}" + "</section>"


def cap_introducao():
    out = [h(1, "s1", "1 Introdução")]
    out.append(h(2, "s1-1", "1.1 Objetivo"))
    out.append(par(T.INTRO["objetivo"].format(nome=NOME, sigla=TRIB, objetivo_status=status_objetivo()[0],
                                                grupo_desc=GRUPO_DESC)))
    out.append(h(2, "s1-2", "1.2 Fontes de dados"))
    out.append(par(T.INTRO["fontes"]))
    out.append(h(2, "s1-3", "1.3 Método de análise"))
    nota_porte = (", inclusive antes de 2024, quando o Prêmio ainda não separava as categorias por porte" if PORTE else "")
    out.append(par(T.INTRO["metodo"].format(n_grupo=EXTENSO.get(len(grupo), len(grupo)), grupo_desc=GRUPO_DESC,
                                            lista_grupo=lista_e(sorted(SIGLAS)), n_pares=EXTENSO.get(NP, NP),
                                            nota_porte=nota_porte)))
    out.append(par("Os pontos não obtidos de cada item foram classificados segundo a natureza da perda e a "
                   "governabilidade do tribunal sobre ela:"))
    out.append(tabela(["Natureza da perda", "O que abrange"],
                      [[f"<b>{n}</b>", d] for n, d in T.CAUSAS.values()], larguras=["32%", "68%"]))
    out.append(par("A governabilidade é <b>Alta</b> quando a recuperação depende apenas de providências internas de "
                   "curto prazo (enviar a evidência certa, concluir um curso, ajustar uma rotina), <b>Média</b> quando "
                   "exige mudança de resultado em prazo de meses e <b>Baixa</b> quando depende de mudanças estruturais "
                   "(cargos, quadro de pessoal, cultura de conciliação) ou de decisões externas."))
    out.append(h(2, "s1-4", "1.4 Como ler este relatório"))
    out.append(par(T.INTRO["leitura"]))
    return "".join(out)


def cap_sintese():
    s26 = SELO[(ANO, TRIB)]
    s25 = SELO.get((ANT, TRIB))
    out = [h(1, "s2", "2 Síntese executiva")]
    out.append(h(2, "s2-1", "2.1 Resultado em números"))
    t1 = (f"{f1(PERC26 - PERC25, 2)} p.p. sobre 2025 ({s25['selo'] or 'sem selo'}, {fp(PERC25)})" if s25 else "sem resultado em 2025")
    marcos = marcos_selo()
    if marcos:
        alvo, rot, sel = min(marcos, key=lambda m: m[0])
        if "colocação" in rot:
            sig = via_colocacao(sel)[1]
            t3 = (f"+{f0(alvo - pt26)} pts", f"para {ART[sel]} {sel} pela colocação",
                  f"superar o {COL[sel]}º colocado ({sig['sigla']}, {fp(num(sig['percentual']))})")
        else:
            t3 = (f"+{f0(alvo - pt26)} pts", f"para {ART[sel]} {sel} pelo limiar", f"acima de {f0(LIM[sel])}% ({f0(alvo)} pts)")
    else:
        folga = pt26 - LIM["Diamante"] * mx26 / 100
        t3 = (f"+{fpt(round(folga, 2))} pts", "acima do limiar do Diamante", f"limiar de {f0(LIM['Diamante'])}% da categoria")
    tiles = [
        (fp(PERC26), f"{fpt(pt26)} de {f0(mx26)} pontos", t1),
        (f"{s26['colocacao']}º de {s26['concorrentes']}", CATEG_CURTA, f"{s25['colocacao']}º em 2025" if s25 else ""),
        t3,
        (f"{fpt(mx26 - pt26)} pts", "não obtidos", f"{f0(PAC['Prata'])} recuperáveis no curto prazo"),
    ]
    out.append('<div class="tiles">' + "".join(
        f'<div class="tile"><div class="tv{" tvs" if len(a) > 9 else ""}">{a}</div><div class="tl">{b}</div><div class="td">{c}</div></div>'
        for a, b, c in tiles) + "</div>")
    out.append(h(2, "s2-2", "2.2 Distância para cada selo"))
    letra = FX[(ANO, "Diamante")]["dispositivo"].split(",")[-1].strip().split()[0]
    if SELO_ATUAL:
        res = f"obteve o selo {SELO_ATUAL} ({s26['regra']})"
    else:
        res = "não atingiu nenhum limiar"
    out.append(par(f"Na categoria {RAMO_NOME + ' – ' + PORTE_TXT if PORTE else RAMO_NOME}, o Prêmio 2026 concedeu a Prata a quem passou de "
                   f"{f0(LIM['Prata'])}% ou ficou até a {COL['Prata']}ª colocação com pelo menos {f0(PISO['Prata'])}%; o Ouro, "
                   f"acima de {f0(LIM['Ouro'])}% ou até a {COL['Ouro']}ª com {f0(PISO['Ouro'])}%; e o Diamante, acima de "
                   f"{f0(LIM['Diamante'])}% ou até a {COL['Diamante']}ª com {f0(PISO['Diamante'])}% (art. 14, I a III, "
                   f"alínea {letra}, da Portaria CNJ 471/2025). Com {fp(PERC26)}, o {TRIB} {res} e ficou em "
                   f"{s26['colocacao']}º lugar."))
    g = graf_distancia()
    if g:
        col = [m for m in marcos if "colocação" in m[1]]
        nota = (f"{col[0][2]} pela colocação: pontuação acima da do {COL[col[0][2]]}º colocado; " if col else "")
        out.append(figura(g, "Figura 1 – Distância para cada selo em 2026 (pontos).",
                          f"{nota}limiares calculados sobre {f0(mx26)} pontos.".capitalize()))
    else:
        out.append(par(f"O {TRIB} já obteve o selo mais alto da categoria; a folga sobre o limiar do Diamante foi de "
                       f"{fpt(round(pt26 - LIM['Diamante'] * mx26 / 100, 2))} pontos em {f0(mx26)}."))
    prox = proximo_selo()
    tit23 = ("2.3 Por que o selo não veio" if not SELO_ATUAL else
             f"2.3 Por que {ART[prox]} {prox} não veio" if prox else "2.3 Mensagens principais")
    out.append(h(2, "s2-3", tit23))
    out.append('<ol class="mensagens">' + "".join(f"<li><b>{a}</b> {b}</li>" for a, b in T.MENSAGENS) + "</ol>")
    out.append(h(2, "s2-4", "2.4 Onde estão os pontos não obtidos"))
    causa_tot = defaultdict(float)
    for p in T.PERDAS:
        causa_tot[p["causa"]] += p["perda"]
    gov_tot = defaultdict(float)
    for p in T.PERDAS:
        gov_tot[p["gov"]] += p["perda"]
    linhas = []
    for ec, nome, _ in EIXOS:
        a = eixo_tot[(ANO, TRIB, nome)]
        b = eixo_tot.get((ANT, TRIB, nome)) or [0, 0]
        vs = [100 * eixo_tot[(ANO, s, nome)][0] / eixo_tot[(ANO, s, nome)][1] for s in PARES if eixo_tot.get((ANO, s, nome), [0, 0])[1]]
        mp = statistics.mean(vs) if vs else 0
        if not a[1]:
            continue
        linhas.append([nome, f"{fpt(b[0])} / {fpt(b[1])}" if b[1] else "–", fp(100 * b[0] / b[1], 1) if b[1] else "–",
                       f"{fpt(a[0])} / {fpt(a[1])}",
                       fp(100 * a[0] / a[1], 1), fp(mp, 1), fpt(a[1] - a[0])])
    linhas.append(["<b>Total</b>", f"<b>{fpt(pt25)} / {fpt(mx25)}</b>", f"<b>{fp(PERC25, 2) if PERC25 is not None else '–'}</b>",
                   f"<b>{fpt(pt26)} / {fpt(mx26)}</b>", f"<b>{fp(PERC26, 2)}</b>",
                   f"<b>{fp(statistics.mean(num(SELO[(ANO, s)]['percentual']) for s in PARES), 2)}</b>",
                   f"<b>{fpt(mx26 - pt26)}</b>"])
    out.append(tabela(["Eixo", f"{TRIB} 2025 (pts)", "%", f"{TRIB} 2026 (pts)", "%", "Pares 2026", "Não obtidos 2026"],
                      linhas, larguras=["19%", "19%", "9%", "17%", "9%", "12%", "15%"], num_cols=(1, 2, 3, 4, 5, 6)))
    out.append(figura(graf_eixos(), "Figura 2 – Percentual obtido por eixo.",
                      f"Pares: média simples dos {EXTENSO.get(NP, NP)} outros {GRUPO_DESC} em 2026."))
    linhas = [[T.CAUSAS[k][0], fpt(causa_tot[k]), fp(100 * causa_tot[k] / max(mx26 - pt26, 1e-9), 0)]
              for k in sorted(causa_tot, key=lambda k: -causa_tot[k])]
    linhas2 = [[g, fpt(gov_tot[g]), fp(100 * gov_tot[g] / max(mx26 - pt26, 1e-9), 0)] for g in ("Alta", "Média", "Baixa")]
    out.append('<div class="duas">' +
               tabela(["Natureza da perda", "Pontos", "%"], linhas, num_cols=(1, 2), larguras=["60%", "20%", "20%"]) +
               tabela(["Governabilidade", "Pontos", "%"], linhas2, num_cols=(1, 2), larguras=["60%", "20%", "20%"]) +
               "</div>")
    out.append(h(2, "s2-5", "2.5 O que é recuperável em 2027"))
    out.append(par(f"Os {f0(mx26 - pt26)} pontos não obtidos foram distribuídos em três pacotes, segundo a governabilidade "
                   f"e o prazo de recuperação. Somado ao resultado de 2026, o pacote <b>Prata</b> ({f0(PAC['Prata'])} pontos: "
                   f"comprovação, capacitação e ajustes técnicos) leva o tribunal a {fp(100 * (pt26 + PAC['Prata']) / mx26, 1)}; "
                   f"com o pacote <b>Ouro</b> ({f0(PAC['Ouro'])} pontos: margens mínimas de desempenho e qualidade de dados), a "
                   f"{fp(100 * (pt26 + PAC['Prata'] + PAC['Ouro']) / mx26, 1)}; o pacote <b>Diamante</b> "
                   f"({f0(PAC['Diamante'])} pontos) reúne as lacunas estruturais. A recuperação pressupõe "
                   + ("retomar o acompanhamento centralizado com medições quinzenais adotado em 2025"
                      if tem_acomp() else "um acompanhamento centralizado com medições quinzenais")
                   + " (seção 9.2). O capítulo 9 detalha cada pacote."))
    acc, tiles = pt26, []
    for s_ in ("Prata", "Ouro", "Diamante"):
        acc += PAC[s_]
        tiles.append((f"+{f0(PAC[s_])} pts", f"Pacote {s_}", f"acumulado: {f0(acc)} pts ({fp(100 * acc / mx26, 1)})"))
    out.append('<div class="tiles t3">' + "".join(
        f'<div class="tile"><div class="tv{" tvs" if len(a) > 9 else ""}">{a}</div><div class="tl">{b}</div><div class="td">{c}</div></div>'
        for a, b, c in tiles) + "</div>")
    return "".join(out)


def nota_contexto():
    """resumo automático de como os selos foram distribuídos na categoria."""
    cont = {x: [g for g in grupo if g["selo"] == x] for x in ("Diamante", "Ouro", "Prata")}
    sem = [g["sigla"] for g in grupo if not g["selo"]]
    partes = []
    for x, lst in cont.items():
        if lst:
            vias_col = [g["sigla"] for g in lst if (g["regra"] or "").startswith("até")]
            partes.append(f"{EXTENSO.get(len(lst), len(lst))} {'tribunal recebeu' if len(lst) == 1 else 'tribunais receberam'} "
                          f"{ART[x]} {x}" + (f" ({lista_e(vias_col)} pela colocação)" if vias_col else ""))
    t = "Na categoria, " + "; ".join(partes) + "." if partes else ""
    if sem:
        t += f" Ficaram sem selo: {lista_e(sem)}."
    if not SELO_ATUAL:
        vc = [via_colocacao(x) for x in SELOS3 if via_colocacao(x)]
        if vc:
            alvo, sig = min(vc, key=lambda v: v[0])
            t += (f" O {TRIB} ({fp(PERC26)}) ficou a {f1(num(sig['percentual']) - PERC26, 2)} p.p. do {sig['colocacao']}º "
                  f"colocado ({sig['sigla']}).")
    return t


def cap_contexto():
    out = [h(1, "s3", f"3 Contexto: regras de premiação e trajetória do {TRIB}")]
    out.append(h(2, "s3-1", "3.1 Como os selos foram concedidos em 2026"))
    if PORTE:
        intro = (f"A partir de 2024, o Prêmio passou a separar a {RAMO_NOME} por porte, conforme o relatório Justiça em "
                 f"Números. O {TRIB} concorre entre os {EXTENSO.get(len(grupo), len(grupo))} {GRUPO_DESC}. ")
    else:
        intro = f"O {TRIB} concorre na categoria {CATEGORIA}, com {EXTENSO.get(len(grupo), len(grupo))} tribunais. "
    out.append(par(intro + "Cada selo é concedido por uma de duas vias: a pontuação acima do limiar, independentemente "
                   "da colocação, ou a colocação na categoria com um piso mínimo. Em 2026 não houve selo Excelência."))
    linhas = []
    for s in ("Diamante", "Ouro", "Prata"):
        f = FX[(ANO, s)]
        quem = [g["sigla"] for g in grupo if g["selo"] == s]
        linhas.append([tag_selo(s), f"acima de {f0(num(f['acima_de']))}%", f"até a {f['colocacao']}ª colocação, com "
                       f"{f0(num(f['piso']))}% ou mais", e(f["dispositivo"]), ", ".join(quem) or "–"])
    out.append(tabela(["Selo", "Via 1: limiar", "Via 2: colocação e piso", "Dispositivo", "Premiados na categoria"],
                      linhas, larguras=["11%", "16%", "28%", "15%", "30%"]))
    out.append(par(T.CONTEXTO_NOTA or nota_contexto()))
    out.append(figura(graf_ranking(), f"Figura 3 – Classificação dos {GRUPO_DESC} em 2026.",
                      f"Linhas verticais: limiares de {f0(LIM['Prata'])}%, {f0(LIM['Ouro'])}% e {f0(LIM['Diamante'])}%."))
    out.append(h(2, "s3-2", f"3.2 Trajetória do {TRIB} de 2020 a 2026"))
    if T.TRAJETORIA:
        out.append(par(T.TRAJETORIA))
    out.append(figura(graf_trajetoria(), f"Figura 4 – Pontuação final do {TRIB} e da média dos pares, 2020–2026.",
                      "Até 2023 os selos dependiam da colocação no ramo e de limiares diferentes (50%, 60% e 70%)."))
    linhas = []
    for a in ANOS:
        s = SELO.get((a, TRIB))
        if not s:
            continue
        vs = [num(SELO[(a, x)]["percentual"]) for x in PARES if (a, x) in SELO]
        linhas.append([str(a), fpt(total[(a, TRIB)][0]), fpt(total[(a, TRIB)][1]), fp(num(s["percentual"])),
                       fp(statistics.mean(vs)) if vs else "–", f"{s['colocacao']}º de {s['concorrentes']}",
                       e(s["categoria"]), s["selo"] or "sem selo"])
    out.append(tabela(["Edição", "Pontos", "Máximo", TRIB, "Média pares", "Colocação", "Categoria", "Selo"], linhas,
                      larguras=["8%", "11%", "9%", "9%", "10%", "11%", "28%", "14%"], num_cols=(1, 2, 3, 4)))
    return "".join(out)


def cap_perspectiva1():
    out = [h(1, "s4", "4 Perspectiva 1 – O que mudou de 2025 para 2026")]
    s25 = SELO.get((ANT, TRIB)) or {}
    rg = (s25.get("regra") or "").split(" (")[0].replace("acima de ", "acima do limiar de ")
    sel25 = (f"o selo {s25['selo']}, {rg}" if s25.get("selo") else "nenhum selo")
    out.append(par(f"Em 2025 o {TRIB} obteve {fpt(pt25)} de {fpt(mx25)} pontos ({fp(PERC25)}) e {sel25}. "
                   f"Em 2026 obteve {fpt(pt26)} de {fpt(mx26)} ({fp(PERC26)}). Os pontos "
                   f"não obtidos passaram de {fpt(mx25 - pt25)} para {fpt(mx26 - pt26)}. Como a estrutura do Prêmio "
                   f"mudou entre as edições, a comparação é feita requisito a requisito, pelo vínculo histórico."))
    out.append(h(2, "s4-1", "4.1 Decomposição da queda" if PERC26 < PERC25 else "4.1 Decomposição da variação"))
    ordem = ["doc", "regra", "novo", "piora", "melhora"]
    passos = [(CATEG[k], cat_tot[k]) for k in ordem]
    if EXT_PERDA > 0.001:
        passos.append(("Requisitos extintos em 2026", -EXT_PERDA))
    if AJUSTE:
        passos.append(("Penalidades", AJUSTE))
    out.append(figura(graf_cascata(passos, mx25 - pt25, mx26 - pt26),
                      f"Figura 5 – Pontos não obtidos pelo {TRIB}, de 2025 para 2026, por causa.",
                      "Em vermelho, aumentos de perda; em azul, reduções. Cada requisito foi classificado pela causa "
                      "dominante da variação (Apêndice C)."))
    linhas = []
    desc = {"doc": f"Requisitos que o {TRIB} cumpria em 2025 e perdeu por falta ou forma da evidência",
            "regra": f"Limiares elevados, faixas novas ou mudança de base de cálculo, com resultado do {TRIB} estável",
            "novo": "Itens incluídos em requisitos existentes e requisitos criados em 2026",
            "piora": f"Mesma regra, resultado do {TRIB} pior que em 2025",
            "melhora": f"Requisitos em que o {TRIB} perdeu menos pontos que em 2025"}
    for k in ordem:
        reqs_k = [c for c, lst in T.DELTA_CAUSA.items() if c in delta_req and any(kk == k and x for kk, x in lst)]
        linhas.append([f"<b>{CATEG[k]}</b><br><span class='muted'>{desc[k]}</span>",
                       ("+" if cat_tot[k] > 0 else "") + fpt(cat_tot[k]),
                       ", ".join(ref(c, RQ26[c]["referencia"]) for c in sorted(reqs_k, key=lambda c: list(ROT).index(c)))])
    out.append(tabela(["Causa", "Pontos", "Requisitos"], linhas, larguras=["40%", "10%", "50%"], num_cols=(1,)))
    if extintos25:
        ok_ext = sum(v[0] for _, v in extintos25)
        mx_ext = sum(v[1] for _, v in extintos25)
        qual = (f"todos com nota máxima do {TRIB} ({fpt(ok_ext)} pontos)" if abs(ok_ext - mx_ext) < 0.01
                else f"nos quais o {TRIB} obteve {fpt(ok_ext)} de {fpt(mx_ext)} pontos")
        out.append(par(f"Além dessas variações, {len(extintos25)} {'requisito' if len(extintos25) == 1 else 'requisitos'} "
                       f"de 2025 {'foi extinto' if len(extintos25) == 1 else 'foram extintos'} em 2026 — {qual}. "
                       f"Os {fpt(mx_ext - ok_ext)} pontos perdidos neles em 2025 saem da conta e aparecem na cascata "
                       f"como redução; o peso foi redistribuído para requisitos novos e mais exigentes."
                       if abs(ok_ext - mx_ext) >= 0.01 else
                       f"Além dessas variações, {len(extintos25)} requisitos de 2025 foram extintos em 2026 — {qual}. "
                       f"Esses pontos não entram na cascata porque não eram perda, mas sua saída reduziu a parcela de "
                       f"pontos “garantidos” do tribunal: o peso foi redistribuído para requisitos novos e mais exigentes."))
        out.append(tabela(["Requisito extinto (2025)", f"{TRIB} 2025"],
                          [[f"{e(r['referencia'])} – {e(r['titulo'])}", f"{fpt(v[0])} / {fpt(v[1])}"] for r, v in extintos25],
                          larguras=["80%", "20%"], num_cols=(1,)))
    if AJUSTE:
        out.append(par(f"A cascata inclui ainda a variação das penalidades aplicadas ao {TRIB} "
                       f"({('+' if AJUSTE > 0 else '') + fpt(AJUSTE)} pontos não obtidos)."))
    out.append(h(2, "s4-2", "4.2 Requisitos que mais pioraram e melhoraram"))
    itens = sorted([(f"{RQ26[c]['referencia']} – {curto(c, 34)}", d) for c, d in delta_req.items() if abs(d) > 0.001],
                   key=lambda x: -x[1])
    out.append(figura(graf_divergente(itens, "Variação dos pontos não obtidos por requisito, 2025→2026", "mais perda em 2026",
                                      "menos perda em 2026"),
                      "Figura 6 – Variação dos pontos não obtidos por requisito, de 2025 para 2026.",
                      "Requisitos novos em 2026 entram com a perda integral de 2026."))
    if T.MUDANCAS:
        out.append(h(2, "s4-3", f"4.3 Mudanças de regra que pesaram contra o {TRIB}"))
        out.append(par(f"A tabela reúne as alterações de regulamento que, com resultado do {TRIB} estável ou próximo do de "
                       f"2025, produziram perda de pontos." + (" " + e(T.MUDANCAS_INTRO) if T.MUDANCAS_INTRO else "")))
        out.append(tabela(["Requisito", "O que mudou", f"{TRIB} 2025", f"{TRIB} 2026", "Efeito"],
                          [[ref(m["req"]) if m["req"] in RQ26 else e(m["req"]), e(m["mudou"]), e(m["antes"]), e(m["depois"]),
                            fpt(m["efeito"])] for m in T.MUDANCAS],
                          larguras=["15%", "45%", "15%", "15%", "10%"], num_cols=(4,)))
    if T.MUDANCAS_NOTA:
        out.append(par(e(T.MUDANCAS_NOTA)))
    return "".join(out)


def cap_perspectiva2():
    out = [h(1, "s5", f"5 Perspectiva 2 – Comparação com os {GRUPO_DESC.replace('tribunais de justiça de ', 'tribunais de ')} em 2026")]
    media_par = statistics.mean(num(SELO[(ANO, s)]["percentual"]) for s in PARES)
    dif = media_par - PERC26
    out.append(par(f"A média dos {EXTENSO.get(NP, NP)} pares foi de {fp(media_par)}, {f1(abs(dif), 2)} p.p. "
                   f"{'acima' if dif >= 0 else 'abaixo'} do {TRIB}. O {TRIB} perdeu {fpt(mx26 - pt26)} pontos; os pares, em média, "
                   f"{fpt(statistics.mean(total[(ANO, s)][1] - total[(ANO, s)][0] for s in PARES))}."))
    out.append(h(2, "s5-1", "5.1 Resultado por eixo"))
    linhas = []
    for ec, nome, _ in EIXOS:
        vals = {s: 100 * eixo_tot[(ANO, s, nome)][0] / eixo_tot[(ANO, s, nome)][1] for s in SIGLAS
                if eixo_tot.get((ANO, s, nome), [0, 0])[1]}
        if TRIB not in vals:
            continue
        ordem = sorted(vals, key=lambda s: -vals[s])
        melhor = ordem[0]
        linhas.append([nome, fp(vals[TRIB], 1), fp(statistics.mean(vals[s] for s in PARES if s in vals), 1) if NP else "–",
                       f"{fp(vals[melhor], 1)} ({melhor})", f"{ordem.index(TRIB) + 1}º de {len(SIGLAS)}"])
    out.append(tabela(["Eixo", TRIB, "Média dos pares", "Melhor do grupo", f"Posição do {TRIB} no eixo"], linhas,
                      larguras=["24%", "14%", "18%", "24%", "20%"], num_cols=(1, 2, 3)))
    out.append(h(2, "s5-2", f"5.2 Onde o {TRIB} perdeu mais que os pares"))
    out.append(par(f"A figura compara, requisito a requisito, os pontos não obtidos pelo {TRIB} com a média de pontos não "
                   f"obtidos pelos pares. Barras vermelhas indicam requisitos em que o {TRIB} perdeu mais que o grupo — os "
                   "pontos sensíveis próprios do tribunal; barras azuis, requisitos em que perdeu menos."))
    itens = []
    for rq in REQS26:
        v, media, perdap, nmax, n = linha_req(rq["codigo"])
        if v and perdap is not None:
            d = (v[1] - v[0]) - perdap
            if abs(d) >= 2:
                itens.append((f"{rq['referencia']} – {curto(rq['codigo'], 34)}", round(d, 1)))
    itens.sort(key=lambda x: -x[1])
    out.append(figura(graf_divergente(itens, f"Pontos não obtidos pelo {TRIB} menos a média dos pares", f"{TRIB} perdeu mais",
                                      f"{TRIB} perdeu menos"),
                      f"Figura 7 – Pontos não obtidos pelo {TRIB} menos a média dos pares, por requisito (2026).",
                      "Omitidos os requisitos com diferença menor que 2 pontos."))
    out.append(h(2, "s5-3", "5.3 Mapa de desempenho por requisito"))
    out.append(par("Percentual da pontuação máxima obtido por cada tribunal em cada requisito em 2026. Os tribunais estão "
                   f"na ordem da classificação; a coluna do {TRIB} está destacada."))
    cab = ["Requisito"] + [f"{s}" for s in SIGLAS]
    linhas = []
    for rq in REQS26:
        c = rq["codigo"]
        cel = [f'<div class="hl">{e(rq["referencia"])} <a class="ref" href="#ap-{c}">[{ROT[c][0]}]</a> '
               f'<span class="muted">{e(curto(c, 30))}</span></div>']
        for s in SIGLAS:
            v = por_req.get((ANO, s, c))
            p = pct(*v) if v and v[1] else None
            bg, fg = cor_seq(p)
            cl = " tj" if s == TRIB else ""
            cel.append(f'<span class="hm{cl}" style="background:{bg};color:{fg}">{"–" if p is None else f0(p)}</span>')
        linhas.append(cel)
    nc = len(SIGLAS)
    lc = 37 if nc <= 9 else max(22, 100 - 5.2 * nc)
    out.append(tabela(cab, linhas, classe="heat", larguras=[f"{lc:.0f}%"] + [f"{(100 - lc) / nc:.1f}%"] * nc,
                      num_cols=tuple(range(1, nc + 1))))
    out.append(par("<span class='muted'>Escala: tons mais escuros indicam percentuais maiores da pontuação máxima.</span>"))
    out.append(h(2, "s5-4", "5.4 Pontos sensíveis próprios e dificuldades comuns"))
    proprios, comuns = [], []
    for rq in REQS26:
        v, media, perdap, nmax, n = linha_req(rq["codigo"])
        if not v or v[1] - v[0] < 0.001:
            continue
        linha = [ref(rq["codigo"]), e(rq["titulo"]), f"{fpt(v[0])}/{fpt(v[1])}", fp(media, 0), f"{nmax} de {n}"]
        (proprios if nmax >= NMIN else comuns).append(linha)
    out.append(par(f"<b>Pontos sensíveis próprios do {TRIB}</b> — requisitos em que o {TRIB} perdeu pontos e ao menos "
                   f"{NMIN} dos {NP} pares obtiveram a nota máxima. São as perdas mais difíceis de justificar e, em geral, "
                   f"as mais fáceis de recuperar."))
    out.append(tabela(["Requisito", "Título", TRIB, "Média pares", "Pares com nota máxima"], proprios,
                      larguras=["14%", "46%", "12%", "12%", "16%"], num_cols=(2, 3, 4)))
    out.append(par(f"<b>Dificuldades comuns ao grupo</b> — requisitos em que o {TRIB} perdeu pontos e a maioria dos pares "
                   "também. Nesses casos, recuperar pontos é uma oportunidade de diferenciação na categoria."))
    out.append(tabela(["Requisito", "Título", TRIB, "Média pares", "Pares com nota máxima"], comuns,
                      larguras=["14%", "46%", "12%", "12%", "16%"], num_cols=(2, 3, 4)))
    return "".join(out)


def cap_matriz():
    out = [h(1, "s6", "6 Matriz de pontos sensíveis")]
    out.append(par(f"A matriz consolida as duas perspectivas no nível do item. Cada linha é um item em que o {TRIB} não "
                   f"obteve a pontuação máxima em 2026 ({len(T.PERDAS)} itens, {fpt(mx26 - pt26)} pontos). A coluna "
                   f"“Pares” indica o percentual médio dos pares no requisito; o pacote indica o selo para o qual a "
                   f"recuperação do item foi planejada (capítulo 9)."))
    out.append(h(2, "s6-1", "6.1 Quase acertos: perdas por margem mínima"))
    comp = ""
    for s_ in SELOS3:
        falta = limiar_pts(LIM[s_]) - pt26
        if RANK[s_] > RANK.get(SELO_ATUAL, 0) and 0 < falta <= QUASE_PTS:
            comp = (f" — mais que a distância para {ART[s_]} {s_} pelo limiar de {f0(LIM[s_])}% ({f0(falta)} pontos)")
    out.append(par(f"Em {len(QUASE)} itens o {TRIB} ficou muito perto da faixa seguinte. Juntos, eles valem "
                   f"<b>{fpt(QUASE_PTS)} pontos</b> na faixa imediatamente superior{comp}."))
    linhas = []
    for p in sorted(QUASE, key=lambda p: -(p["pac"].get("Prata", 0) + p["pac"].get("Ouro", 0))):
        linhas.append([item_ref(p), e(p["rotulo"]), e(p["apurado"]), e(p["exigido"]), f"<b>{e(p['margem'])}</b>",
                       fpt(p["pac"].get("Prata", 0) + p["pac"].get("Ouro", 0))])
    out.append(tabela(["Item", "Descrição", "Apurado", "Exigido", "Faltou", "Pts"], linhas,
                      larguras=["14%", "28%", "16%", "20%", "14%", "8%"], num_cols=(5,)))
    out.append(h(2, "s6-2", "6.2 Matriz completa"))
    linhas = []
    for p in T.PERDAS:
        v, media, perdap, nmax, n = linha_req(p["req"])
        pac = " ".join(f"{tag_selo(s)}&nbsp;{fpt(x)}" for s, x in p["pac"].items())
        linhas.append([item_ref(p), e(p["rotulo"]), fpt(p["perda"]), e(T.CAUSAS[p["causa"]][0]), tag_gov(p["gov"]),
                       fp(media, 0) if media is not None else "–", pac])
    out.append(tabela(["Item", "Descrição", "Perda", "Natureza", "Govern.", "Pares", "Pacote"], linhas, classe="compacta",
                      larguras=["14%", "29%", "7%", "17%", "9%", "8%", "16%"], num_cols=(2, 5)))
    return "".join(out)


def card_requisito(rq):
    c = rq["codigo"]
    a_rot, s_rot = ROT[c]
    v, media, perdap, nmax, n = linha_req(c)
    ant, va = anterior(c)
    rq27 = RQ27_DE.get(c)
    p27 = pts27(rq27)
    titulo = f"{s_rot} {rq['referencia']} – {rq['titulo']}"
    out = [f'<div class="card"><div class="card-cab">', h(3, f"r-{c}", titulo)]
    stats = [
        ("2026", f"{fpt(v[0])} / {fpt(v[1])}" if v else "–", fp(pct(*v), 0) if v and v[1] else ""),
        ("2025", f"{fpt(va[0])} / {fpt(va[1])}" if va else "sem correspondente", fp(pct(*va), 0) if va and va[1] else ""),
        ("Pares 2026", fp(media, 0) if media is not None else "–", f"{nmax} de {n} com nota máxima"),
        ("Prêmio 2027", f"{p27} pts" if p27 else "–", rq27["codigo"] if rq27 else ""),
    ]
    out.append('<div class="stats">' + "".join(
        f'<div><span class="sl">{a}</span><span class="sv">{b}</span><span class="sd">{d}</span></div>' for a, b, d in stats)
        + f'<div class="apref">Critério: <a class="ref" href="#ap-{c}">[{a_rot}]</a></div></div>')
    lst = TM_REQ.get(REQ[c]["codigo_anterior"]) if TM and REQ[c]["codigo_anterior"] else None
    if lst:
        us = sorted({i["unidade"] for i in lst}, key=lambda u: -sum(i["maximo"] for i in lst if i["unidade"] == u))
        ef, res, mx = (sum(i[k] for i in lst) for k in ("ef", "res", "maximo"))
        acerto = sum(tm_ig(i["ef"], i["res"]) for i in lst)
        out.append(f'<p class="exec25"><b>Execução em {ANT}</b> · responsável: {e(", ".join(us))} · expectativa em '
                   f'{tm_data(TM["medicoes"][-1])}: {fpt(ef)} de {fpt(mx)} pts · resultado: {fpt(res)} pts · '
                   f'previsão correta em {acerto} de {len(lst)} {"item" if len(lst) == 1 else "itens"}</p>')
    g = graf_historico(c)
    perdas = [p for p in T.PERDAS if p["req"] == c]
    texto = T.REQ.get(c)
    corpo = ""
    if texto:
        corpo = f'<p><b>Diagnóstico.</b> {e(texto["diag"])}</p>'
    elif v and v[0] >= v[1] - 0.001:
        hs = hist_serie(c)
        anos_max = [a for a, (t, _) in hs.items() if t is not None and t >= 99.99]
        corpo = (f"<p><b>Nota máxima em 2026.</b> "
                 + (f"O {TRIB} obteve a pontuação máxima em {len(anos_max)} de {len(hs)} edições com correspondente "
                    f"({', '.join(map(str, anos_max))}). " if len(hs) > 1 else "Requisito sem correspondente em edições anteriores. ")
                 + (e(T.REQ_MAX[c]) if c in T.REQ_MAX else "Recomendação: manter a rotina e a guarda das evidências.")
                 + "</p>")
    if g:
        out.append(f'<div class="card-corpo"><div class="card-graf">{g}<div class="gleg">% da pontuação máxima, por edição</div></div>'
                   f'<div class="card-txt">{corpo}</div></div></div>')
    else:
        nota = ("" if "sem correspondente" in corpo else '<p class="muted">Sem série histórica: requisito sem '
                f'correspondente em edições anteriores com resultado do {TRIB}.</p>')
        out.append(f'<div class="card-txt solo">{corpo}{nota}</div></div>')
    if perdas:
        linhas = [[(p["item"] or "–").replace("m", "Meta "), e(p["rotulo"]), e(p["apurado"]), e(p["exigido"]),
                   fpt(p["perda"]), e(T.CAUSAS[p["causa"]][0]), tag_gov(p["gov"])] for p in perdas]
        out.append(tabela(["Item", "Descrição", "Apurado", "Exigido", "Perda", "Natureza", "Govern."], linhas,
                          classe="compacta", larguras=["7%", "25%", "17%", "20%", "7%", "15%", "9%"], num_cols=(4,)))
    if texto:
        pacs = defaultdict(float)
        for p in perdas:
            for s, x in p["pac"].items():
                pacs[s] += x
        tags = " ".join(f"{tag_selo(s)} {fpt(pacs[s])} pts" for s in ("Prata", "Ouro", "Diamante") if s in pacs)
        out.append(f'<p class="acao"><b>Ação para 2027.</b> {e(texto["acao"])} <span class="pacs">{tags}</span></p>')
    out.append("</div>")
    return "".join(out)


def tm_ig(a, b):
    return abs(a - b) < 0.01


def tm_data(d):
    return f"{int(d[8:10])}/{int(d[5:7])}"


def tm_agrega(itens):
    r = dict(n=len(itens), mx=sum(i["maximo"] for i in itens), res=sum(i["res"] for i in itens),
             ef=sum(i["ef"] for i in itens), ei=sum(i["ei"] for i in itens),
             full=sum(tm_ig(i["res"], i["maximo"]) for i in itens),
             ass=sum(tm_ig(i["ef"], i["res"]) for i in itens),
             ass_i=sum(tm_ig(i["ei"], i["res"]) for i in itens if i["ei_def"]), n_ei=sum(i["ei_def"] for i in itens),
             nprev=sum(max(0.0, i["ef"] - i["res"]) for i in itens), ganho=sum(max(0.0, i["res"] - i["ef"]) for i in itens),
             n_nprev=sum(1 for i in itens if i["ef"] - i["res"] > 0.01))
    r["suc"] = 100 * r["res"] / r["mx"] if r["mx"] else 0.0
    r["prevista"] = sum(i["maximo"] - max(i["ef"], i["res"]) for i in itens)   # perda assumida no planejamento
    return r


def tm_series():
    """pontos registrados e expectativa, por medição (valor anterior do item quando a medição está em branco)."""
    reg, esp = [], []
    ult = {i["id"]: (i["pontos_inicio"] or 0.0, i["ei"] or 0.0) for i in TM["itens"]}
    for k in range(len(TM["medicoes"])):
        for i in TM["itens"]:
            m = i["medicoes"][k]
            p0, e0 = ult[i["id"]]
            ult[i["id"]] = (m["pontos"] if m["pontos"] is not None else p0, m["expectativa"] if m["expectativa"] is not None else e0)
        reg.append(sum(v[0] for v in ult.values()))
        esp.append(sum(v[1] for v in ult.values()))
    return reg, esp


def tm_garantidos():
    """pontos finais de cada item contados na primeira medição a partir da qual não caíram mais."""
    acum = [0.0] * len(TM["medicoes"])
    for i in TM["itens"]:
        pts = [m["pontos"] if m["pontos"] is not None else 0.0 for m in i["medicoes"]]
        if not pts or pts[-1] <= 0:
            continue
        for k in range(len(pts)):
            if all(x >= pts[-1] - 0.01 for x in pts[k:]):
                for j in range(k, len(pts)):
                    acum[j] += pts[-1]
                break
    return acum


def tm_unidade(req26, item26):
    """unidade de referência de um item de 2026: a responsável pelo requisito correspondente no ciclo anterior."""
    ant = REQ[req26]["codigo_anterior"]
    lst = TM_REQ.get(ant) if ant else None
    if not lst:
        return None
    letra = (item26 or "")[:1]
    pool = [i for i in lst if letra and i["item"][:1] == letra] or lst
    peso = defaultdict(float)
    for i in pool:
        peso[i["unidade"]] += i["maximo"]
    return max(peso, key=peso.get)


def tm_rotulo(i):
    import re
    rq = REQ.get(i["requisito"])
    grau = re.search(r"\.(\d)G$", i["id"])
    item = re.sub(r"\.\d+g$", "", i["item"] or "")
    base = (rq["referencia"] if rq else i["requisito"]) + (f", {item}" if item else "")
    return base + (f" ({grau.group(1)}º grau)" if grau else "")


def graf_execucao(w=640, h=230):
    ml, mr, mt, mb = 44, 132, 26, 34
    pw, ph = w - ml - mr, h - mt - mb
    reg, esp = tm_series()
    tot = tm_agrega(TM["itens"])
    ini_reg = sum(i["pontos_inicio"] or 0.0 for i in TM["itens"])
    datas = ["início"] + [tm_data(d) for d in TM["medicoes"]] + ["CNJ"]
    regs = [ini_reg] + reg
    esps = [tot["ei"]] + esp
    lim = {s_: num(FX[(ANT, s_)]["acima_de"]) * tot["mx"] / 100 for s_ in SELOS3 if (ANT, s_) in FX}
    vals = regs + esps + [tot["res"]] + list(lim.values())
    lo = 100 * math.floor((min(vals) - 50) / 100)
    hi = max(tot["mx"], 100 * math.ceil(max(vals) / 100))
    n = len(datas)
    X = lambda k: ml + pw * k / (n - 1)
    Y = lambda v: mt + ph * (hi - v) / (hi - lo)
    b = []
    passo = 200 if hi - lo > 800 else 100
    g = lo
    while g <= hi:
        b.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{Y(g):.1f}" y2="{Y(g):.1f}" stroke="{C["grid"]}"/>')
        b.append(txt(ml - 6, Y(g) + 3, f0(g), 8.5, C["ink3"], "end"))
        g += passo
    for nome, v in [("máximo", tot["mx"])] + [(f"{s_} {ANT}", lim[s_]) for s_ in SELOS3 if s_ in lim]:
        b.append(f'<line x1="{ml}" x2="{ml + pw + 24}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="{C["ink3"]}" '
                 f'stroke-width="1" stroke-dasharray="{"0" if nome == "máximo" else "3 3"}"/>')
        b.append(txt(ml + pw + 28, Y(v) + 3, f"{nome}: {fpt(v)}", 8.5, C["ink2"]))
    for nome, serie, cor, tr in (("Expectativa de pontos na data-base", esps, C["navy"], "5 3"),
                                 ("Pontos registrados pelas unidades", regs, C["s1"], "0")):
        d = " ".join(f"{'M' if k == 0 else 'L'}{X(k):.1f},{Y(v):.1f}" for k, v in enumerate(serie))
        b.append(f'<path d="{d}" fill="none" stroke="{cor}" stroke-width="2" stroke-dasharray="{tr}" stroke-linejoin="round"/>')
        for k, v in enumerate(serie):
            b.append(f'<circle cx="{X(k):.1f}" cy="{Y(v):.1f}" r="2.6" fill="{cor}"><title>{nome}, {datas[k]}: {fpt(v)}</title></circle>')
        b.append(txt(X(len(serie) - 1) + 5, Y(serie[-1]) + (-4 if cor == C["navy"] else 11), fpt(serie[-1]), 8.5, cor, "start", 600))
    b.append(txt(X(0) + 4, Y(regs[0]) + 12, fpt(regs[0]), 8.5, C["s1"], "start", 600))
    b.append(txt(X(0) + 4, Y(esps[0]) - 6, fpt(esps[0]), 8.5, C["navy"], "start", 600))
    xr, yr = X(n - 1), Y(tot["res"])
    b.append(f'<rect x="{xr - 5:.1f}" y="{yr - 5:.1f}" width="10" height="10" transform="rotate(45 {xr:.1f} {yr:.1f})" '
             f'fill="{C["ouro"]}"><title>Resultado oficial: {fpt(tot["res"])}</title></rect>')
    b.append(txt(xr, yr - 10, fpt(tot["res"]), 8.5, C["ink"], "middle", 700))
    for k, d in enumerate(datas):
        b.append(txt(X(k), h - mb + 14, d, 8, C["ink3"], "middle"))
    lx = ml
    for nome, cor, tr in (("pontos registrados", C["s1"], "0"), ("expectativa na data-base", C["navy"], "5 3")):
        b.append(f'<line x1="{lx}" x2="{lx + 18}" y1="10" y2="10" stroke="{cor}" stroke-width="2" stroke-dasharray="{tr}"/>')
        b.append(txt(lx + 23, 13, nome, 9))
        lx += 23 + len(nome) * 5.2 + 16
    b.append(f'<rect x="{lx - 4}" y="6" width="8" height="8" transform="rotate(45 {lx} 10)" fill="{C["ouro"]}"/>'
             + txt(lx + 9, 13, "resultado oficial do CNJ (após recursos)", 9))
    return svg(w, h, "".join(b), f"Pontos registrados e expectativa das unidades nas medições de {ANT}")


def graf_unidades(linhas, w=640, passo=15):
    ml, mr, mt = 92, 52, 30
    pw = w - ml - mr
    h = mt + passo * len(linhas) + 8
    mx = max(r["mx"] for _, r in linhas)
    Xw = lambda v: pw * v / mx
    b = []
    lx = ml
    for nome, cor in (("pontos obtidos", C["s1"]), ("perda assumida no planejamento", C["par"]),
                      ("perda não prevista", C["neg"])):
        b.append(f'<rect x="{lx}" y="5" width="10" height="10" rx="2" fill="{cor}"/>' + txt(lx + 14, 14, nome, 9))
        lx += 14 + len(nome) * 5.1 + 18
    for k, (u, r) in enumerate(linhas):
        y = mt + k * passo
        b.append(txt(ml - 6, y + 9, u, 8.5, C["ink"], "end"))
        x = ml
        for v, cor in ((r["res"], C["s1"]), (r["prevista"], C["par"]), (r["nprev"], C["neg"])):
            if v > 0.001:
                b.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{Xw(v):.1f}" height="11" fill="{cor}">'
                         f'<title>{e(u)}: {fpt(v)} pts</title></rect>')
                x += Xw(v)
        b.append(txt(x + 5, y + 9, fp(r["suc"], 0), 8.5, C["ink2"]))
    return svg(w, h, "".join(b), f"Pontos em jogo por unidade responsável em {ANT}: obtidos, perdas assumidas e não previstas")


def cap_execucao():
    I = TM["itens"]
    tot = tm_agrega(I)
    meds = TM["medicoes"]
    unid = defaultdict(list)
    for i in I:
        unid[i["unidade"]].append(i)
    U = sorted(((u, tm_agrega(l)) for u, l in unid.items()), key=lambda x: (-x[1]["mx"], x[0]))
    reg, esp = tm_series()
    gar = tm_garantidos()
    meio = min(range(len(meds)), key=lambda k: abs((len(meds) - 1) / 2 - k))
    pts_fim = gar[-1] or 1.0
    ini_reg = sum(i["pontos_inicio"] or 0.0 for i in I)
    res_pre = sum(i["res_pre"] for i in I)
    rec = tot["res"] - res_pre
    lim = {s_: num(FX[(ANT, s_)]["acima_de"]) * tot["mx"] / 100 for s_ in SELOS3 if (ANT, s_) in FX}
    pico = max(esp + [tot["ei"]])
    sel25 = SELO.get((ANT, TRIB), {}).get("selo")
    out = [h(1, "sx", f"7 Execução em {ANT}: unidades responsáveis, sucesso e assertividade")]
    out.append(par(
        f"Este capítulo examina como o {TRIB} executou o ciclo de {ANT}, a partir da planilha mestre do acompanhamento: "
        f"{tot['n']} itens sob a responsabilidade de {len(U)} unidades, cada um com expectativa inicial de pontos, "
        f"stakeholders e {len(meds)} medições quinzenais entre {tm_data(meds[0])} e {tm_data(meds[-1])}/{ANT}, nas quais a "
        "unidade registrou os pontos já assegurados e a expectativa de pontos na data-base. O resultado de cada item foi "
        f"conferido com a ficha oficial do CNJ de {ANT}. A análise responde a três perguntas: quem respondia por cada "
        "ponto, quanto da expectativa virou resultado e quão precisas foram as previsões das unidades."))
    tiles = [
        (fp(100 * tot["ass"] / tot["n"], 1), "assertividade das previsões",
         f"{tot['ass']} de {tot['n']} itens: expectativa de {tm_data(meds[-1])} igual ao resultado"),
        (fp(tot["suc"], 1), "taxa de sucesso", f"{fpt(tot['res'])} de {fpt(tot['mx'])} pts; {tot['full']} itens com nota máxima"),
        (fp(100 * tot["res"] / tot["ef"], 1) if tot["ef"] else "–", "conversão da expectativa",
         f"expectativa final de {fpt(tot['ef'])} pts"),
        (fp(100 * gar[meio] / pts_fim, 0), f"dos pontos já garantidos em {tm_data(meds[meio])}",
         f"{fpt(gar[meio])} de {fpt(pts_fim)} pts registrados ao final"),
    ]
    out.append('<div class="tiles">' + "".join(
        f'<div class="tile"><div class="tv{" tvs" if len(a) > 9 else ""}">{a}</div><div class="tl">{b_}</div>'
        f'<div class="td">{c}</div></div>' for a, b_, c in tiles) + "</div>")

    # 7.1 -------------------------------------------------------------------------------------------
    out.append(h(2, "sx-1", "7.1 Da expectativa ao resultado"))
    frase_pico = ""
    if lim:
        alcance = [s_ for s_ in SELOS3 if s_ in lim and pico > lim[s_]]
        prox = [s_ for s_ in SELOS3 if s_ in lim and pico <= lim[s_]]
        if prox:
            frase_pico = (f" No ponto mais alto, a expectativa chegou a {fpt(pico)} pontos ({fp(100 * pico / tot['mx'], 1)}), "
                          f"abaixo do limiar do {prox[0]} de {ANT} ({fpt(lim[prox[0]])} pontos): o ciclo foi planejado para o "
                          f"selo {alcance[-1] if alcance else 'mínimo'}, sem rota declarada para o {prox[-1]}.")
    out.append(par(
        f"No início do ciclo, as unidades registravam {fpt(ini_reg)} pontos assegurados e esperavam {fpt(tot['ei'])} "
        f"({fp(100 * tot['ei'] / tot['mx'], 1)} da pontuação máxima). Ao longo das medições, os pontos registrados subiram "
        f"para {fpt(reg[-1])} e a expectativa fechou em {fpt(esp[-1])}. O CNJ apurou {fpt(res_pre)} pontos no resultado "
        f"preliminar e {fpt(tot['res'])} no resultado oficial"
        + (f", após recursos que acrescentaram {fpt(rec)} pontos" if rec > 0.01 else "")
        + f" — {fp(100 * tot['res'] / tot['ef'], 1)} da expectativa final"
        + (f", suficiente para o selo {sel25}" if sel25 else "") + "." + frase_pico))
    out.append(figura(graf_execucao(),
                      f"Figura 8 – Pontos registrados e expectativa das unidades em cada medição de {ANT}.",
                      "Fonte: planilha mestre do acompanhamento do Prêmio (TABELA_MESTRE) e ficha oficial do CNJ. As "
                      "linhas tracejadas horizontais são os limiares de selo da categoria em pontos."))
    exp_final = tot["ef"]
    linhas = [
        ["Pontuação máxima", "", fpt(tot["mx"])],
        ["(–) Perdas assumidas no planejamento", f"itens com expectativa final abaixo do máximo", "–" + fpt(tot["mx"] - exp_final)],
        [f"<b>(=) Expectativa em {tm_data(meds[-1])}</b>", "", f"<b>{fpt(exp_final)}</b>"],
        ["(–) Perdas não previstas", f"{tot['n_nprev']} itens com resultado abaixo da expectativa", "–" + fpt(tot["nprev"])],
        ["(+) Ganhos não previstos", f"{sum(1 for i in I if i['res'] - i['ef'] > 0.01)} itens com resultado acima da expectativa"
         + (", inclusive recursos" if rec > 0.01 else ""), "+" + fpt(tot["ganho"])],
        ["<b>(=) Resultado oficial do CNJ</b>", "", f"<b>{fpt(tot['res'])}</b>"],
    ]
    out.append(tabela(["Da pontuação máxima ao resultado", "Composição", "Pontos"], linhas, classe="inteira",
                      larguras=["38%", "47%", "15%"], num_cols=(2,)))
    out.append(par(
        f"A precisão agregada esconde erros que se compensam: {tot['n_nprev']} itens deixaram de render "
        f"{fpt(tot['nprev'])} pontos esperados, e outros renderam {fpt(tot['ganho'])} pontos não esperados. A maior parte da "
        f"perda de {ANT} ({fpt(tot['mx'] - tot['res'])} pontos) já estava assumida no planejamento: eram lacunas conhecidas, "
        "não surpresas da avaliação. O resultado, portanto, dependeu sobretudo do que as unidades decidiram — ou "
        "conseguiram — buscar."))

    # 7.2 -------------------------------------------------------------------------------------------
    out.append(h(2, "sx-2", "7.2 Desempenho por unidade responsável"))
    top = sorted(U, key=lambda x: -(x[1]["mx"] - x[1]["res"]))[:4]
    conc = sum(r["mx"] - r["res"] for _, r in top) / max(tot["mx"] - tot["res"], 1e-9)
    surp = [(u, r) for u, r in U if r["nprev"] > 0.01]
    out.append(par(
        f"As {len(U)} unidades respondiam por parcelas muito desiguais do Prêmio: as três maiores "
        f"({', '.join(u for u, _ in U[:3])}) concentravam {fp(100 * sum(r['mx'] for _, r in U[:3]) / tot['mx'], 0)} dos "
        f"pontos. Quatro unidades responderam por {fp(100 * conc, 0)} dos pontos não obtidos: "
        + "; ".join(f"{u} ({fpt(r['mx'] - r['res'])} pts, sucesso de {fp(r['suc'], 0)})" for u, r in top) + ". "
        + (f"Perdas não previstas ocorreram em {len(surp)} unidades — "
           + ", ".join(f"{u} ({fpt(r['nprev'])} pts)" for u, r in sorted(surp, key=lambda x: -x[1]['nprev'])) + "."
           if surp else "Nenhuma unidade teve perda não prevista.")))
    out.append(figura(graf_unidades(U), f"Figura 9 – Pontos em jogo por unidade responsável em {ANT}.",
                      "Fonte: planilha mestre do acompanhamento e ficha oficial do CNJ. À direita de cada barra, a taxa de "
                      "sucesso (resultado ÷ pontos em jogo)."))
    linhas = [[f"<b>{e(u)}</b>", f0(r["n"]), fpt(r["mx"]), fpt(r["ef"]), fpt(r["res"]), fp(r["suc"], 0),
               f"{r['full']}/{r['n']}", fp(100 * r["ass"] / r["n"], 0), fpt(r["nprev"]) if r["nprev"] > 0.01 else "–"]
              for u, r in U]
    linhas.append(["<b>Total</b>", f0(tot["n"]), fpt(tot["mx"]), fpt(tot["ef"]), fpt(tot["res"]), fp(tot["suc"], 1),
                   f"{tot['full']}/{tot['n']}", fp(100 * tot["ass"] / tot["n"], 1), fpt(tot["nprev"])])
    out.append(tabela(["Unidade", "Itens", "Pts em jogo", f"Expect. {tm_data(meds[-1])}", "Resultado", "Sucesso",
                       "Nota máx.", "Assertiv.", "Perda não prevista"], linhas, classe="compacta",
                      larguras=["17%", "7%", "11%", "11%", "11%", "9%", "10%", "10%", "14%"],
                      num_cols=(1, 2, 3, 4, 5, 6, 7, 8)))

    # 7.3 -------------------------------------------------------------------------------------------
    out.append(h(2, "sx-3", "7.3 Assertividade das previsões"))
    erro = sorted([i for i in I if not tm_ig(i["ef"], i["res"])], key=lambda i: i["res"] - i["ef"])
    out.append(par(
        f"A expectativa inicial coincidiu com o resultado em {tot['ass_i']} dos {tot['n_ei']} itens em que foi definida "
        f"({fp(100 * tot['ass_i'] / max(tot['n_ei'], 1), 1)}); a expectativa informada na última medição, em {tot['ass']} de "
        f"{tot['n']} itens ({fp(100 * tot['ass'] / tot['n'], 1)}). O ganho de "
        f"{fp(100 * tot['ass'] / tot['n'] - 100 * tot['ass_i'] / max(tot['n_ei'], 1), 1).replace('%', ' pontos percentuais')} mostra o valor das medições "
        "quinzenais: cada rodada corrigiu previsões e antecipou riscos. Os itens em que a previsão final errou estão abaixo, "
        "dos maiores aos menores desvios; os negativos são as perdas não previstas, que pedem revisão do critério de "
        "aferição usado pela unidade."))
    linhas = [[e(tm_rotulo(i)), e(i["apelido"]), e(i["unidade"]), fpt(i["maximo"]), fpt(i["ef"]), fpt(i["res"]),
               ("+" if i["res"] > i["ef"] else "–") + fpt(abs(i["res"] - i["ef"]))] for i in erro]
    out.append(tabela(["Item (Portaria de " + str(ANT) + ")", "Tema", "Unidade", "Máx.", f"Expect. {tm_data(meds[-1])}",
                       "Resultado", "Desvio"], linhas, classe="compacta",
                      larguras=["20%", "28%", "13%", "8%", "11%", "10%", "10%"], num_cols=(3, 4, 5, 6)))

    # 7.4 -------------------------------------------------------------------------------------------
    out.append(h(2, "sx-4", "7.4 Eixos, dependência entre unidades e ritmo de entrega"))
    ex = defaultdict(list)
    for i in I:
        ex[i["eixo"]].append(i)
    linhas = []
    for _, nome, _ in EIXOS:
        if nome in ex:
            r = tm_agrega(ex[nome])
            linhas.append([nome, f0(r["n"]), fpt(r["mx"]), fpt(r["res"]), fp(r["suc"], 1), fp(100 * r["ass"] / r["n"], 1),
                           fpt(r["nprev"]) if r["nprev"] > 0.01 else "–"])
    out.append(tabela(["Eixo", "Itens", "Pts em jogo", "Resultado", "Sucesso", "Assertividade", "Perda não prevista"],
                      linhas, larguras=["24%", "10%", "14%", "13%", "12%", "13%", "14%"], num_cols=(1, 2, 3, 4, 5, 6)))
    sem = tm_agrega([i for i in I if not i["stakeholders"]])
    com = tm_agrega([i for i in I if i["stakeholders"]])
    linhas = [[nome, f0(r["n"]), fpt(r["mx"]), fp(r["suc"], 1), fp(100 * r["ass"] / r["n"], 1) if r["n"] else "–",
               fpt(r["nprev"]) if r["nprev"] > 0.01 else "–"]
              for nome, r in (("Só a unidade responsável", sem), ("Com outras unidades envolvidas (stakeholders)", com)) if r["n"]]
    out.append(tabela(["Execução do item", "Itens", "Pts em jogo", "Sucesso", "Assertividade", "Perda não prevista"],
                      linhas, larguras=["40%", "10%", "14%", "12%", "12%", "12%"], num_cols=(1, 2, 3, 4, 5)))
    ultima = gar[-1] - gar[-2] if len(gar) > 1 else 0.0
    tres = gar[-1] - gar[-4] if len(gar) > 3 else 0.0
    rep_todas = sum(1 for i in I if all(m["report"] for m in i["medicoes"]))
    pior = min(((nome, tm_agrega(l)) for nome, l in ex.items()), key=lambda x: x[1]["suc"])
    out.append(par(
        f"Por eixo, o menor sucesso esteve em {pior[0]} ({fp(pior[1]['suc'], 1)}). Itens que dependiam de outras unidades "
        f"tiveram sucesso de {fp(com['suc'], 1)}, contra {fp(sem['suc'], 1)} nos executados só pela unidade responsável"
        + (" — a coordenação entre unidades é, em si, um fator de risco a acompanhar." if com["suc"] < sem["suc"] else ".")
        + f" Quanto ao ritmo, {fp(100 * gar[meio] / pts_fim, 0)} dos pontos registrados ao final já estavam garantidos em "
        f"{tm_data(meds[meio])}, mas {fpt(tres)} pontos ({fp(100 * tres / pts_fim, 0)}) só se firmaram nas três últimas "
        f"medições e {fpt(ultima)} ({fp(100 * ultima / pts_fim, 0)}) na última, em {tm_data(meds[-1])}: a véspera da data-base "
        f"concentra risco. {rep_todas} de {tot['n']} itens tiveram report em todas as {len(meds)} medições."))

    # 7.5 -------------------------------------------------------------------------------------------
    out.append(h(2, "sx-5", f"7.5 Unidades de referência para as perdas de {ANO}"))
    por_u = defaultdict(lambda: defaultdict(float))
    nitens = defaultdict(int)
    for pp in T.PERDAS:
        u = tm_unidade(pp["req"], pp["item"]) or f"Requisito novo em {ANO} (sem responsável em {ANT})"
        por_u[u]["perda"] += pp["perda"]
        nitens[u] += 1
        for s_, x in pp["pac"].items():
            por_u[u][s_] += x
    ordem = sorted(por_u, key=lambda u: (u.startswith("Requisito novo"), -por_u[u]["perda"]))
    sucesso = dict(U)
    linhas = [[f"<b>{e(u)}</b>" if not u.startswith("Requisito novo") else f"<i>{e(u)}</i>", f0(nitens[u]),
               fpt(por_u[u]["perda"]), fpt(por_u[u]["Prata"]), fpt(por_u[u]["Ouro"]), fpt(por_u[u]["Diamante"]),
               fp(sucesso[u]["suc"], 0) if u in sucesso else "–"] for u in ordem]
    novos = next((por_u[u]["perda"] for u in ordem if u.startswith("Requisito novo")), 0.0)
    out.append(par(
        f"Para orientar a designação de responsáveis em {PROX}, cada perda de {ANO} foi associada à unidade que respondia "
        f"pelo requisito correspondente em {ANT} (pelo item de mesma letra, quando existe). "
        f"{', '.join(ordem[:3])} concentram {fp(100 * sum(por_u[u]['perda'] for u in ordem[:3]) / max(mx26 - pt26, 1e-9), 0)} "
        f"dos {fpt(mx26 - pt26)} pontos não obtidos em {ANO}."
        + (f" Outros {fpt(novos)} pontos estão em requisitos criados em {ANO}, sem unidade designada no ciclo anterior: "
           "a primeira providência é nomear o responsável por cada um." if novos > 0.01 else "")))
    out.append(tabela(["Unidade de referência (" + str(ANT) + ")", "Itens", f"Perda {ANO}", "Pacote Prata", "Pacote Ouro",
                       "Pacote Diamante", f"Sucesso {ANT}"], linhas, classe="compacta",
                      larguras=["30%", "8%", "12%", "12%", "12%", "13%", "13%"], num_cols=(1, 2, 3, 4, 5, 6)))
    return "".join(out)


def cap_indicadores():
    out = [h(1, "s7", "7 Análise por indicador")]
    out.append(par(f"Cada requisito do Prêmio 2026 aplicável {('à ' + RAMO_NOME) if RAMO != 'superiores' else 'ao ' + TRIB} "
                   f"é apresentado com o resultado do {TRIB} em "
                   "2026 e 2025, o desempenho médio dos pares, a pontuação prevista para 2027 e, quando há "
                   f"correspondentes em edições anteriores, o histórico do {TRIB} desde 2020 em percentual da pontuação "
                   "máxima de cada edição. Nos requisitos com perda, a tabela detalha os itens, o valor apurado pelo CNJ e "
                   "o valor exigido, seguida da ação proposta para 2027 e do pacote de selo correspondente."))
    for i, (ec, nome, art) in enumerate(EIXOS, 1):
        a = eixo_tot[(ANO, TRIB, nome)]
        out.append(h(2, f"s7-{i}", f"7.{i} {nome} ({art})", "" if i == 1 else "nova-pag"))
        out.append(par(f"{TRIB}: {fpt(a[0])} de {fpt(a[1])} pontos ({fp(100 * a[0] / a[1], 1)}); "
                       f"{fpt(a[1] - a[0])} pontos não obtidos."))
        for rq in REQS26:
            if rq["eixo_codigo"] == ec:
                out.append(card_requisito(rq))
    return "".join(out)


def cap_conclusao():
    out = [h(1, "s8", "8 Conclusão")]
    out += [par(t) for t in T.CONCLUSAO]
    return "".join(out)


def cap_recomendacoes():
    mx27 = P27["totais"].get(TKEY, {}).get("total") or sum(pts27(RQ27_DE.get(c)) or 0 for c in RQ26)
    onde = f"na {RAMO_NOME}" if RAMO != "superiores" else f"para o {TRIB}"
    out = [h(1, "s9", "9 Recomendações para o Prêmio 2027")]
    out.append(par(f"O Prêmio 2027 (Portaria CNJ 471/2025, Anexos V a VIII, acrescidos pela Portaria 554/2026) mantém a "
                   f"estrutura de 2026 — {f0(mx27)} pontos {onde} — e as mesmas regras de selo{' por porte' if PORTE else ''}. Por isso, "
                   "os pontos não obtidos em 2026 são, quase todos, recuperáveis em 2027. A primeira recomendação é o "
                   "modelo de acompanhamento do ciclo (9.2), que sustenta as demais; as ações estão organizadas em três "
                   "pacotes cumulativos, em que cada selo pressupõe o anterior (9.3 a 9.5)."))
    out.append(h(2, "s9-1", "9.1 Metas de pontuação"))
    linhas = []
    for s in SELOS3:
        f = FX.get((PROX, s)) or FX[(ANO, s)]
        perc = num(f["acima_de"])
        folga = min(perc + (3 if s == "Prata" else 2), 99)
        alvo = round(folga * mx27 / 100)
        linhas.append([tag_selo(s), f"acima de {f0(perc)}% ({f0(limiar_pts(perc, mx27))} pts)",
                       f"{f['colocacao']}ª colocação com {f0(num(f['piso']))}%", f"{f0(folga)}% ({f0(alvo)} pts)",
                       (f"+{f0(alvo - pt26)} pts" if alvo > pt26 else "já superada")])
    out.append(tabela(["Selo", "Limiar 2027", "Via da colocação", "Meta com folga", "Acréscimo sobre 2026"], linhas,
                      larguras=["12%", "26%", "24%", "20%", "18%"]))
    exemplo = ""
    if len(grupo) >= COL["Diamante"] and len(grupo) >= COL["Ouro"]:
        exemplo = (f": em 2026 o {COL['Ouro']}º colocado {'do ' + PORTE_TXT if PORTE else 'da categoria'} teve {fp(num(grupo[COL['Ouro'] - 1]['percentual']))} "
                   f"e o {COL['Diamante']}º, {fp(num(grupo[COL['Diamante'] - 1]['percentual']))}")
    out.append(par("A meta com folga acrescenta cerca de 2 p.p. ao limiar para absorver riscos: perdas em requisitos "
                   "hoje com nota máxima, mudanças de regra de 2027 e decisões da Comissão Avaliadora. A via da colocação "
                   f"não é recomendada como estratégia{exemplo}."))
    out.append(figura(graf_escada(), f"Figura {8 + 2 * DESLOC} – Potencial acumulado dos pacotes de recomendação.",
                      f"Percentuais sobre {f0(mx26)} pontos, mantidos os requisitos com nota máxima em 2026."))
    out.append(cap_acompanhamento())
    padrao = {
        "Prata": "Itens de governabilidade alta, que não dependem de mudança de desempenho: evidências enviadas na forma "
                 "exigida, capacitações concluídas e ajustes técnicos pontuais.",
        "Ouro": f"Itens em que o {TRIB} ficou perto da faixa seguinte e itens de qualidade de dados com correção conhecida.",
        "Diamante": "Itens que exigem mudanças estruturais ou ganhos consistentes de desempenho — horizonte de dois "
                    "ciclos (2027–2028), com início imediato.",
    }
    subt = {"Prata": "recuperar o que depende só do tribunal", "Ouro": "converter os quase acertos",
            "Diamante": "atacar as lacunas estruturais"}
    prazo = {"Prata": "curto prazo", "Ouro": "médio prazo", "Diamante": "longo prazo"}
    acc = pt26
    for i, s in enumerate(SELOS3, 3):
        intro = T.PACOTES.get(s) or padrao[s]
        tit = (f"9.{i} Selo {s} – {subt[s]}" if RANK[s] > RANK.get(SELO_ATUAL, 0)
               else f"9.{i} Pacote de {prazo[s]} – {subt[s]}")
        acc += PAC[s]
        out.append(h(2, f"s9-{i}", tit))
        out.append(par(e(intro) + f" Potencial: <b>{fpt(PAC[s])} pontos</b>; acumulado: {fpt(acc)} pontos "
                                  f"({fp(100 * acc / mx26, 1)})."))
        linhas = []
        for p in T.PERDAS:
            if s in p["pac"]:
                linhas.append([item_ref(p), e(p["rotulo"]), e(T.ACAO_ITEM[(p["req"], p["item"])]), fpt(p["pac"][s]),
                               tag_gov(p["gov"])])
        if linhas:
            out.append(tabela(["Item", "Descrição", "Ação", "Pts", "Govern."], linhas, classe="compacta",
                              larguras=["15%", "27%", "42%", "6%", "10%"], num_cols=(3,)))
    out.append(h(2, "s9-6", "9.6 Ações prioritárias por horizonte"))
    acoes = T.HORIZONTES
    for prazo, lista in acoes:
        out.append(f'<div class="horizonte"><div class="hz-prazo">{prazo}</div><ul>' +
                   "".join(f"<li>{linkar_refs(x)}</li>" for x in lista) + "</ul></div>")
    return "".join(out)


def cap_acompanhamento():
    A = T.ACOMPANHAMENTO
    mes = lambda d: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro",
                     "outubro", "novembro", "dezembro"][int(d[5:7]) - 1] + " de " + d[:4]
    out = [h(2, "s9-2", "9.2 Acompanhamento centralizado com medições quinzenais")]
    out.append(par(T.ACOMP_TXT.get("recomendacao") or A["recomendacao"]))
    if tem_acomp() and T.ACOMP_TXT.get("evidencia"):
        a25 = ACOMP[ANT]
        out.append(par(T.ACOMP_TXT["evidencia"].format(
            itens=a25["itens"], diagnosticos=a25["diagnosticos"], planos=a25["planos"], unidades=a25["unidades"],
            medicoes=f0(a25["medicoes"]), inicio=mes(a25["inicio"]), fim=mes(a25["fim"]))))
        linhas = []
        for ano in (ANT, ANO):
            r = ACOMP.get(ano, {})
            sl = SELO[(ano, TRIB)]
            linhas.append([f"{ano}", f0(r.get("itens", 0)), f0(r.get("diagnosticos", 0)), f0(r.get("planos", 0)),
                           f0(r.get("medicoes", 0)), fp(num(sl["percentual"])), sl["selo"] or "sem selo"])
        out.append(tabela(["Ciclo", "Itens acompanhados", "Com diagnóstico", "Com plano de ação", "Medições registradas",
                           "Resultado", "Selo"], linhas, classe="inteira",
                          larguras=["10%", "16%", "15%", "16%", "17%", "13%", "13%"], num_cols=(1, 2, 3, 4, 5)))
        out.append(par(f"<span class='muted'>Fonte: plataforma de acompanhamento do Prêmio (registros do {TRIB}) e fichas "
                       "oficiais do CNJ. Em 2025, os reports quinzenais foram consolidados em uma medição por mês.</span>"))
    out.append(par("<b>Como o modelo funciona</b>"))
    out.append(tabela(["Componente", "Funcionamento"], [[f"<b>{a}</b>", b] for a, b in A["componentes"]],
                      larguras=["24%", "76%"]))
    out.append(par("<b>Rotinas do ciclo</b>"))
    out.append('<ul class="lista">' + "".join(f"<li>{x}</li>" for x in (T.ROTINAS or A["rotinas"])) + "</ul>")
    out.append(par("<b>Fundamentação teórica.</b> " + A["teoria"][0]))
    out.append('<ul class="lista">' + "".join(f"<li><b>{t}.</b> {x}</li>" for t, x in A["teoria"][1:]) + "</ul>")
    return "".join(out)


def cap_referencias():
    out = [h(1, "ref", "Referências", "sem-num")]
    out.append('<ul class="refs">' + "".join(f"<li>{r}</li>" for r in T.REFERENCIAS) + "</ul>")
    return "".join(out)


def linkar_refs(t):
    """[GOV.09.VI, DAT.12.I] -> links para o apêndice com os rótulos [A.1.6, A.4.1]."""
    import re

    def rep(m):
        cods = [f"{ANO}.{x.strip()}" for x in m.group(1).split(",")]
        return "[" + ", ".join(f'<a class="ref" href="#ap-{c}">{ROT[c][0]}</a>' if c in ROT else c.split(".", 1)[1]
                               for c in cods) + "]"
    return re.sub(r"\[((?:GOV|PRO|TRA|DAT)\.[0-9]{2}\.[IVXL]+(?:, *(?:GOV|PRO|TRA|DAT)\.[0-9]{2}\.[IVXL]+)*)\]", rep, e(t))


def apendice_a():
    rotulo = RAMO_NOME if RAMO != "superiores" else TRIB
    out = [h(1, "ap-a", f"Apêndice A – Requisitos e itens do Prêmio 2026 ({rotulo})", "apendice")]
    out.append(par("Descrição dos requisitos e itens do Prêmio CNJ de Qualidade 2026 aplicáveis aos tribunais de justiça "
                   f"(Portaria CNJ 471/2025, Anexos I a IV), com a pontuação {'da ' + RAMO_NOME if RAMO != 'superiores' else 'aplicável ao ' + TRIB} e a correspondência no "
                   "Prêmio 2027 (Anexos V a VIII). As referências entre colchetes usadas no relatório, como [A.1.6], "
                   "remetem às entradas deste apêndice. Textos resumidos a partir da Portaria; em caso de dúvida, "
                   "prevalece o texto oficial."))
    for i, (ec, nome, art) in enumerate(EIXOS, 1):
        out.append(h(2, f"ap-a{i}", f"A.{i} {nome} ({art})"))
        for rq in REQS26:
            if rq["eixo_codigo"] != ec:
                continue
            c = rq["codigo"]
            rq27 = RQ27_DE.get(c)
            tot = sum((pts_item(it) or 0) for it in rq["itens"])
            out.append(f'<div class="ap" id="ap-{c}">')
            out.append(f'<h4>{ROT[c][0]}. {e(rq["referencia"])} – {e(rq["titulo"])}</h4>')
            meta = [f"Código: {c}", f"Pontuação ({rotulo}): {tot}", f"Normas: {e(rq.get('normas') or '–')}"]
            if rq27:
                meta.append(f"2027: {rq27['codigo']} ({pts27(rq27)} pts)")
            meta.append(f'Análise: <a href="#r-{c}">{ROT[c][1]}</a>')
            out.append('<div class="ap-meta">' + " · ".join(meta) + "</div>")
            linhas = []
            for it in rq["itens"]:
                pe = pts_item(it)
                if not pe:
                    continue
                i27 = IT27_DE.get(it["codigo"])
                obs27 = ""
                if i27:
                    p27 = pts_item(i27)
                    if p27 != pe:
                        obs27 = f"{p27} pts em 2027. "
                    if (i27.get("regras") or "") != (it.get("regras") or ""):
                        obs27 += "Texto da regra ajustado em 2027."
                else:
                    obs27 = "Sem correspondente em 2027."
                desc = f"<b>{e(it['titulo'])}</b><br>{e(it.get('regras') or it.get('descricao') or '')}"
                if it.get("comprovacao"):
                    desc += f"<br><span class='muted'>Comprovação: {e(it['comprovacao'][:400])}</span>"
                linhas.append([e(it["item"] or "–"), desc, str(pe), e(obs27) or "–"])
            out.append(tabela(["Item", "Descrição e regra de pontuação", "Pts", "2027"], linhas, classe="compacta ap-tab",
                              larguras=["6%", "70%", "6%", "18%"], num_cols=(2,)))
            out.append("</div>")
    return "".join(out)


def apendice_b():
    out = [h(1, "ap-b", f"Apêndice B – Resultado do {TRIB} em 2026 por linha da ficha", "apendice")]
    out.append(par(f"Cada linha da ficha avaliativa oficial do {TRIB} em 2026, com a pontuação obtida e o número de pares "
                   f"{'de ' + PORTE_TXT + ' ' if PORTE else ''}que obtiveram a pontuação máxima na mesma linha."))
    linhas = []
    vistos = set()
    for r in sorted(rows_trib, key=lambda r: (r["ordem"] or 0, r["alinea"] or "")):
        if r["ano"] != ANO or r["sigla"] != TRIB or r["tipo"] != "criterio":
            continue
        k = (r["req"], r["alinea"])
        if k in vistos:
            continue
        vistos.add(k)
        pares = [por_linha.get((ANO, s, r["req"], r["alinea"])) for s in PARES]
        nmax = sum(1 for p in pares if p and p[0] >= p[1] - 0.001)
        pt, mx = num(r["pt"]), num(r["mx"])
        linhas.append([ref(r["req"], r["inciso"] + ("" if r["alinea"] in ("-", None) else " " + r["alinea"])),
                       e(r["d"][:80]), f"{fpt(pt)} / {fpt(mx)}", f"{nmax} de {NP}",
                       "" if pt >= mx else '<span class="perda">perda</span>'])
    out.append(tabela(["Linha da ficha", "Descrição", TRIB, "Pares com máximo", ""], linhas, classe="compacta",
                      larguras=["20%", "52%", "12%", "10%", "6%"], num_cols=(2, 3)))
    return "".join(out)


def apendice_c():
    out = [h(1, "ap-c", "Apêndice C – Nota metodológica", "apendice")]
    itens = [
        "<b>Base de dados.</b> Fichas avaliativas oficiais do CNJ (resultado final, após recursos), importadas na "
        "plataforma de acompanhamento do Prêmio: 2020 e 2021 a partir das planilhas consolidadas; 2022 a 2024 a partir "
        "das planilhas de resultado; 2025 e 2026 a partir das fichas por tribunal. Os percentuais e selos conferem com "
        "as listas oficiais de premiados.",
        "<b>Vínculo histórico.</b> Cada requisito de uma edição aponta para o requisito equivalente da edição anterior; a "
        "série histórica agrega, em cada ano, todos os requisitos da mesma série. Requisitos divididos ou fundidos "
        "entre edições são somados. Os gráficos usam o percentual da pontuação máxima de cada edição, porque pesos e "
        "regras mudam; variações no histórico refletem também essas mudanças.",
        f"<b>Grupo de comparação.</b> Os {EXTENSO.get(len(grupo), len(grupo))} {GRUPO_DESC} de 2026"
        + (" (Justiça em Números 2026)" if PORTE else "") + ". Nos gráficos históricos, a média dos pares é calculada "
        f"sempre sobre os mesmos {EXTENSO.get(NP, NP)} tribunais" + (", inclusive nas edições anteriores à divisão por porte."
                                                                      if PORTE else "."),
        "<b>Perdas por item.</b> O desdobramento das perdas por item usa os comentários das fichas, que informam o valor "
        "apurado e a faixa de cada item. A soma das perdas por requisito confere com a ficha.",
        "<b>Decomposição 2025→2026.</b> Para cada requisito de 2026 com correspondente em 2025, a variação dos pontos não "
        "obtidos foi atribuída à causa dominante, com divisão por item quando houve mais de uma (por exemplo, no DataJud: "
        "itens novos e piora de itens existentes). Requisitos novos entram com a perda integral.",
        "<b>Pacotes de recomendação.</b> A recuperação de cada item foi atribuída a um pacote de selo pela governabilidade "
        "e pelo prazo. O potencial é calculado com os pesos de 2026; as diferenças de peso em 2027 estão indicadas. A "
        "simulação supõe a manutenção dos requisitos com nota máxima em 2026.",
    ]
    if TM:
        itens.append(
            f"<b>Execução de {ANT}.</b> Dados da planilha mestre do acompanhamento do {TRIB} (aba TABELA_MESTRE): unidade "
            "responsável, stakeholders, expectativa inicial e medições quinzenais de cada item. O resultado por item é o "
            "preliminar do CNJ, ajustado ao resultado oficial de cada requisito após recursos. <i>Taxa de sucesso</i>: "
            "resultado ÷ pontos em jogo. <i>Assertividade</i>: itens em que a expectativa informada na última medição "
            "coincidiu com o resultado. <i>Perda assumida</i>: pontos que a própria unidade não esperava obter; <i>perda não "
            "prevista</i>: expectativa acima do resultado. A unidade de referência de uma perda de "
            f"{ANO} é a responsável pelo requisito correspondente em {ANT} (pelo item de mesma letra, quando existe).")
    itens += [
        "<b>Reprodutibilidade.</b> O relatório é gerado por <code>scripts/extrair-dados-relatorio.py</code> e "
        "<code>scripts/gerar-relatorio-premio.py</code>; os textos gerais estão em "
        f"<code>scripts/relatorio_textos.py</code> e o conteúdo analítico do {TRIB}, em "
        f"<code>docs/relatorios/premio-2026/conteudo/{TRIB}.json</code>, conferido automaticamente com as fichas.",
    ]
    out.append('<ul class="lista">' + "".join(f"<li>{x}</li>" for x in itens) + "</ul>")
    return "".join(out)


CSS = """
@page { size: A4; margin: 18mm 17mm 18mm 17mm;
  @bottom-left { content: "Prêmio CNJ de Qualidade 2026 · Resultados do @@TRIB@@"; font: 7.5pt Inter, sans-serif; color: #8a8a8a; }
  @bottom-right { content: counter(page); font: 8pt Inter, sans-serif; color: #5c5c5c; } }
@page capa { margin: 0; @bottom-left { content: none; } @bottom-right { content: none; } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: Inter, "Helvetica Neue", Arial, sans-serif; color: #191919; font-size: 9.2pt; line-height: 1.46;
  margin: 0; font-feature-settings: "tnum" 1, "cv11" 1; }
a { color: #1757ac; text-decoration: none; }
a.ref { font-size: .86em; font-weight: 600; white-space: nowrap; }
p { margin: 0 0 7pt; text-align: justify; hyphens: auto; }
h1, h2, h3, h4 { font-family: "Inter Display", Inter, sans-serif; color: #0e3d7e; line-height: 1.22; }
h1 { font-size: 21pt; font-weight: 700; margin: 0 0 12pt; padding-bottom: 6pt; border-bottom: 2px solid #0e3d7e;
  break-before: page; }
h2 { font-size: 13pt; font-weight: 650; margin: 15pt 0 6pt; break-after: avoid; }
h3 { font-size: 10.6pt; font-weight: 650; margin: 0 0 5pt; color: #191919; break-after: avoid; }
h4 { font-size: 9.8pt; font-weight: 650; margin: 0 0 3pt; color: #191919; }
.muted { color: #6b6b6b; }
code { font-size: .9em; background: #f1f3f6; padding: 0 3px; border-radius: 3px; }
/* capa */
.capa { page: capa; height: 297mm; width: 210mm; background: #0e3d7e; color: #fff; display: flex; flex-direction: column;
  padding: 22mm 20mm 16mm; position: relative; }
.capa-topo { font-size: 9.5pt; letter-spacing: .04em; color: #cfe0f7; text-transform: uppercase; }
.capa-corpo { margin-top: 42mm; flex: 1; }
.capa-sobre { font-size: 13pt; color: #9dc8f7; font-weight: 500; margin-bottom: 6pt; }
.capa-titulo { font-family: 'Inter Display', Inter, sans-serif; font-weight: 700; font-size: 32pt; color: #fff; margin: 0 0 14pt; line-height: 1.12; }
.capa-sub { font-size: 11.5pt; color: #e3edfb; max-width: 150mm; text-align: left; line-height: 1.5; }
.capa-numeros { display: flex; gap: 10mm; margin-top: 16mm; }
.capa-numeros div { font-size: 9pt; color: #cfe0f7; border-left: 2px solid #6aabf1; padding-left: 4mm; }
.capa-numeros span { display: block; font-size: 19pt; color: #fff; font-weight: 700; margin-bottom: 2pt; }
.capa-arte { margin-top: 20mm; }
.capa-arte-leg { font-size: 8pt; color: #9dc8f7; margin-top: 2mm; }
.capa-rodape { font-size: 8.5pt; color: #cfe0f7; border-top: 1px solid #3a6bb0; padding-top: 4mm; }
/* sumário */
.sumario h2 { font-size: 21pt; margin: 0 0 12pt; padding-bottom: 6pt; border-bottom: 2px solid #0e3d7e; }
.toc { list-style: none; padding: 0; margin: 0; }
.toc li { display: flex; align-items: baseline; gap: 4pt; margin: 0; }
.toc li a { color: #191919; }
.toc li .pont { flex: 1; border-bottom: 1px dotted #b9b9b9; transform: translateY(-3pt); }
.toc li .pg { min-width: 18pt; text-align: right; font-variant-numeric: tabular-nums; }
.toc .n1 { font-weight: 650; margin-top: 4pt; font-size: 9.6pt; }
.toc .n2 { padding-left: 14pt; font-size: 8.6pt; line-height: 1.36; }
.toc .n3 { padding-left: 28pt; font-size: 8.2pt; color: #444; }
/* tabelas */
table { width: 100%; border-collapse: collapse; margin: 4pt 0 10pt; font-size: 8.4pt; table-layout: fixed; }
thead { display: table-header-group; }
th { text-align: left; font-weight: 650; color: #5c5c5c; border-bottom: 1.5px solid #0e3d7e; padding: 4pt 5pt;
  font-size: 7.8pt; vertical-align: bottom; }
td { border-bottom: 1px solid #e6e6e6; padding: 3.5pt 5pt; vertical-align: top; overflow-wrap: anywhere; }
tr { break-inside: avoid; }
th.n, td.n { text-align: right; }
table.compacta { font-size: 7.9pt; }
table.compacta td { padding: 2.6pt 4pt; }
table.heat { font-size: 7.6pt; }
table.heat td { padding: 1pt 2pt; vertical-align: middle; }
.hl { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
table.heat td.n { text-align: center; }
table.heat th.n { text-align: center; }
.hm { display: block; border-radius: 3px; padding: 1pt 0; text-align: center; font-weight: 600; }
.hm.tj { outline: 2px solid #191919; outline-offset: -1px; }
.duas { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; align-items: start; }
/* figuras */
figure { margin: 6pt 0 12pt; break-inside: avoid; }
figure svg { display: block; max-width: 100%; height: auto; }
figcaption { font-size: 7.8pt; color: #6b6b6b; margin-top: 3pt; }
figcaption b { color: #191919; font-weight: 600; }
/* síntese */
.tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; margin: 4pt 0 10pt; }
.tiles.t3 { grid-template-columns: repeat(3, 1fr); }
.tile { background: #f4f6f9; border-radius: 6px; padding: 8pt 9pt; }
.tv { font-size: 17pt; font-weight: 700; color: #0e3d7e; line-height: 1.1; }
.tvs { font-size: 14pt; white-space: nowrap; }
.tl { font-size: 8.2pt; font-weight: 600; margin-top: 3pt; }
.td { font-size: 7.6pt; color: #6b6b6b; margin-top: 2pt; }
.mensagens { padding-left: 16pt; margin: 2pt 0 8pt; }
.mensagens li { margin-bottom: 6pt; text-align: justify; }
.tag { display: inline-block; font-size: 7pt; font-weight: 700; padding: 1pt 5pt; border-radius: 8pt; color: #191919;
  white-space: nowrap; }
.t-prata { background: #e4e7ea; } .t-ouro { background: #f4e2b4; } .t-diamante { background: #d6e8f8; }
.gov { font-size: 7.4pt; font-weight: 600; white-space: nowrap; }
.gov::before { content: ""; display: inline-block; width: 6pt; height: 6pt; border-radius: 50%; margin-right: 3pt;
  vertical-align: 0; }
.g-alta::before { background: #0aac23; } .g-média::before { background: #fbb315; } .g-baixa::before { background: #dc3c3d; }
/* cartões dos requisitos */
.card { border-top: 1px solid #c9d3e0; padding-top: 7pt; margin-top: 10pt; }
.card h3 { break-after: avoid; }
.card-cab { break-inside: avoid; }
h2.nova-pag { break-before: page; margin-top: 0; }
.stats { display: flex; gap: 5mm; align-items: flex-end; margin-bottom: 5pt; break-after: avoid; flex-wrap: wrap; }
.stats > div { display: flex; flex-direction: column; min-width: 26mm; }
.sl { font-size: 7pt; color: #6b6b6b; text-transform: uppercase; letter-spacing: .03em; }
.sv { font-size: 10.5pt; font-weight: 700; color: #191919; }
.sd { font-size: 7.4pt; color: #6b6b6b; }
.exec25 { font-size: 8pt; color: #5c5c5c; margin: -2pt 0 5pt; }
.stats .apref { margin-left: auto; font-size: 8pt; color: #6b6b6b; }
.card-corpo { display: grid; grid-template-columns: 88mm 1fr; gap: 5mm; break-inside: avoid; }
.card-graf .gleg { font-size: 7pt; color: #8a8a8a; }
.card-txt p { font-size: 8.8pt; text-align: left; hyphens: manual; }
.card-txt.solo { break-inside: avoid; }
.acao { background: #f4f6f9; border-left: 3px solid #257de0; padding: 5pt 7pt; font-size: 8.8pt; border-radius: 0 4px 4px 0;
  break-inside: avoid; }
.pacs { display: block; margin-top: 3pt; font-size: 7.8pt; color: #5c5c5c; }
.perda { color: #b3261e; font-weight: 600; font-size: 7.4pt; }
/* recomendações */
.horizonte { display: grid; grid-template-columns: 34mm 1fr; gap: 4mm; border-top: 1px solid #e6e6e6; padding: 6pt 0;
  break-inside: avoid; }
.hz-prazo { font-weight: 700; color: #0e3d7e; font-size: 9pt; }
.horizonte ul, .lista { margin: 0; padding-left: 13pt; }
.refs { list-style: none; padding: 0; margin: 0; }
table.inteira { break-inside: avoid; }
.refs li { margin-bottom: 7pt; text-align: left; padding-left: 14pt; text-indent: -14pt; }
.horizonte li, .lista li { margin-bottom: 4pt; text-align: justify; }
/* apêndice */
.apendice { font-size: 19pt; }
.ap { margin-top: 9pt; }
.ap h4 { color: #0e3d7e; break-after: avoid; }
.ap-meta { font-size: 7.6pt; color: #6b6b6b; margin-bottom: 2pt; break-after: avoid; }
table.ap-tab { font-size: 7.6pt; }
@media screen {
  body { background: #e9edf2; }
  main { max-width: 210mm; margin: 0 auto; background: #fff; padding: 0 17mm 20mm; box-shadow: 0 2px 16px rgba(0,0,0,.12); }
  .capa { margin: 0 -17mm 10mm; width: auto; height: auto; min-height: 297mm; }
  h1 { padding-top: 14mm; }
}
@media screen and (max-width: 720px) {
  main { padding: 0 4mm 12mm; }
  .capa { margin: 0 -4mm 8mm; padding: 14mm 6mm; }
  .capa-corpo { margin-top: 14mm; }
  .capa-titulo { font-size: 24pt; }
  .capa-numeros { flex-wrap: wrap; gap: 5mm; }
  .capa-arte svg { max-width: 100%; height: auto; }
  .tiles, .tiles.t3, .duas, .card-corpo, .horizonte { grid-template-columns: minmax(0, 1fr); }
  table { font-size: 7.4pt; }
}
"""


def montar(pg=None, web=False):
    TOC.clear()
    corpo = [capa(), sumario(), cap_introducao(), cap_sintese(), cap_contexto(), cap_perspectiva1(),
             cap_perspectiva2(), cap_matriz()] + ([cap_execucao()] if TM else []) + [
             cap_indicadores(), cap_conclusao(), cap_recomendacoes(),
             cap_referencias(), apendice_a(), apendice_b(), apendice_c()]
    if DESLOC:   # referências textuais a capítulos e seções a partir do 7 (exceto no capítulo novo)
        import re

        def _sh(m):
            n = int(m.group(2))
            return m.group(1) + str(n + DESLOC if n >= 7 else n)
        for k, x in enumerate(corpo):
            if x.startswith('<h1 id="sx"'):
                continue
            x = re.sub(r"(capítulos? |seç(?:ão|ões) )(\d+)", _sh, x)
            x = re.sub(r"(capítulos \d+ e )(\d+)", _sh, x)
            corpo[k] = x.replace("numa matriz; o capítulo 8 examina",
                                 f"numa matriz; o capítulo 7 analisa a execução do ciclo de {ANT} por unidade responsável, "
                                 "com taxas de sucesso e de assertividade; o capítulo 8 examina")
    toc = ['<ul class="toc">']
    for nivel, ident, titulo in TOC:
        if nivel > 2 and not ident.startswith("r-"):
            continue
        if ident.startswith("r-"):
            continue   # os cartões dos requisitos ficam fora do sumário (estão nos capítulos 7.x)
        num_pg = pagina(pg, titulo) if pg else ""
        toc.append(f'<li class="n{nivel}"><a href="#{ident}">{e(titulo)}</a><span class="pont"></span>'
                   f'<span class="pg">{num_pg}</span></li>')
    toc.append("</ul>")
    doc = "".join(corpo).replace("{{TOC}}", "".join(toc))
    extra = ""
    if web:   # versão para navegador: fonte pela rede e descrição para busca (o PDF usa a fonte instalada)
        extra = ('<meta name="claude:search" content="Relatório analítico, em formato de documento A4 com capa, sumário, '
                 f'gráficos e apêndice, sobre os resultados do {TRIB} no Prêmio CNJ de Qualidade 2026: pontos sensíveis, '
                 f'comparação com 2025 e com os {GRUPO_DESC}, e recomendações para os selos '
                 'Prata, Ouro e Diamante em 2027.">'
                 '<link rel="preconnect" href="https://fonts.googleapis.com">'
                 '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" '
                 'rel="stylesheet">')
    return (f'<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">'
            f"<title>Prêmio CNJ de Qualidade 2026 – Resultados do {TRIB}</title>{extra}"
            f'<meta name="viewport" content="width=device-width, initial-scale=1"><style>{CSS.replace("@@TRIB@@", TRIB)}</style></head>'
            f"<body><main>{doc}</main></body></html>")


IMPRIMIR = r"""
const { chromium } = require('playwright');
(async () => {
  const [,, entrada, saida] = process.argv;
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto('file://' + entrada, { waitUntil: 'load' });
  await p.emulateMedia({ media: 'print' });
  await p.pdf({ path: saida, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
  await b.close();
})();
"""


def imprimir(html_path, pdf_path):
    js = SAIDA / ".imprimir.cjs"
    js.write_text(IMPRIMIR)
    try:
        subprocess.run(["node", str(js), str(html_path), str(pdf_path)], check=True)
    finally:
        js.unlink()


def paginas_dos_titulos(pdf_path):
    from pypdf import PdfReader
    r = PdfReader(str(pdf_path))
    out = {}

    def andar(itens):
        for it in itens:
            if isinstance(it, list):
                andar(it)
            else:
                out.setdefault(it.title.strip(), r.get_destination_page_number(it) + 1)
    andar(r.outline)
    return out, len(r.pages)


def chave(t):
    import re
    return re.sub(r"\s+", "", t)


def pagina(pg, titulo):
    """o sumário do PDF perde espaços nas quebras de linha dos títulos: compara sem espaços."""
    k = chave(titulo)[:36]
    for t, n in pg.items():
        if chave(t).startswith(k):
            return n
    return ""



def gerar_dossie():
    """dados do tribunal para redigir docs/relatorios/premio-2026/conteudo/<SIGLA>.json (lido pelos redatores)."""
    L = []
    w = L.append
    sel25 = SELO.get((ANT, TRIB))
    w(f"# Dossiê {TRIB} – {NOME} – Prêmio CNJ de Qualidade {ANO}\n")
    w(f"Ramo: {RAMO_NOME}. Categoria: {CATEGORIA}. Grupo de comparação: {len(grupo)} {GRUPO_DESC}.")
    w(f"Resultado {ANO}: {fpt(pt26)} de {fpt(mx26)} pontos ({fp(PERC26)}), {S_ANO['colocacao']}º de {S_ANO['concorrentes']}, "
      f"selo: {SELO_ATUAL or 'sem selo'} ({S_ANO['regra'] or '-'}).")
    if sel25:
        w(f"Resultado {ANT}: {fpt(pt25)} de {fpt(mx25)} ({fp(PERC25)}), {sel25['colocacao']}º de {sel25['concorrentes']} "
          f"({sel25['categoria']}), selo: {sel25['selo'] or 'sem selo'}.")
    w("\n## Regras de selo da categoria em 2026 (iguais em 2027)")
    for s_ in SELOS3:
        w(f"- {s_}: acima de {f0(LIM[s_])}% (= {f0(limiar_pts(LIM[s_]))} pts de {f0(mx26)}) OU até a {COL[s_]}ª colocação com "
          f"{f0(PISO[s_])}% ou mais. Distância: {f0(limiar_pts(LIM[s_]) - pt26)} pts pelo limiar"
          + (f"; {f0(via_colocacao(s_)[0] - pt26)} pts pela colocação (superar {via_colocacao(s_)[1]['sigla']})" if via_colocacao(s_) else ""))
    w("\n## Classificação do grupo em 2026")
    for g in grupo:
        w(f"- {g['colocacao']}º {g['sigla']}: {fp(num(g['percentual']))} – {g['selo'] or 'sem selo'}")
    w("\n## Histórico do tribunal")
    for a in ANOS:
        sl = SELO.get((a, TRIB))
        if sl:
            w(f"- {a}: {fp(num(sl['percentual']))}, {sl['colocacao']}º de {sl['concorrentes']} ({sl['categoria']}), {sl['selo'] or 'sem selo'}")
    w("\n## Eixos (pontos obtidos / máximo)")
    for _, nome, _ in EIXOS:
        a = eixo_tot.get((ANO, TRIB, nome)); b = eixo_tot.get((ANT, TRIB, nome))
        vs = [100 * eixo_tot[(ANO, s_, nome)][0] / eixo_tot[(ANO, s_, nome)][1] for s_ in PARES if eixo_tot.get((ANO, s_, nome), [0, 0])[1]]
        w(f"- {nome}: {ANO} {fpt(a[0])}/{fpt(a[1])}; {ANT} " + (f"{fpt(b[0])}/{fpt(b[1])}" if b and b[1] else "-")
          + (f"; média dos pares {f1(statistics.mean(vs), 1)}%" if vs else ""))
    w("\n## Requisitos 2026 (perda = máximo − obtido; delta = perda 2026 − perda 2025 no requisito equivalente)")
    w("| requisito | título | 2026 | perda | equivalente 2025 | 2025 | delta | pares % | pares c/ máx | 2027 |")
    w("|---|---|---|---|---|---|---|---|---|---|")
    for rq in REQS26:
        c = rq["codigo"]; v = por_req[(ANO, TRIB, c)]; ant, va = anterior(c)
        _, media, _, nmax, n = linha_req(c)
        rq27 = RQ27_DE.get(c)
        w(f"| {c} | {rq['titulo'][:60]} | {fpt(v[0])}/{fpt(v[1])} | {fpt(v[1] - v[0])} | {ant or 'novo'} | "
          + (f"{fpt(va[0])}/{fpt(va[1])}" if va else "-") + f" | {fpt(delta_req.get(c, 0))}"
          + f" | {f1(media, 0) if media is not None else '-'} | {nmax}/{n} | {(rq27['codigo'] + ' ' + str(pts27(rq27))) if rq27 else '-'} |")
    if extintos25:
        w("\nRequisitos de 2025 extintos em 2026: " + "; ".join(f"{r['codigo']} {fpt(v[0])}/{fpt(v[1])}" for r, v in extintos25))
    w("\n## Linhas da ficha 2026 com perda, regras dos itens e comentário de 2025 do requisito equivalente")
    for rq in REQS26:
        c = rq["codigo"]; v = por_req[(ANO, TRIB, c)]
        if v[1] - v[0] < 0.001 and abs(delta_req.get(c, 0)) < 0.001:
            continue
        w(f"\n### {c} – {rq['referencia']} – {rq['titulo']} (2026: {fpt(v[0])}/{fpt(v[1])}; delta {fpt(delta_req.get(c, 0))})")
        w("Itens do regulamento 2026 (pontos do tribunal):")
        for it in rq["itens"]:
            pi = pts_item(it)
            if pi:
                i27 = IT27_DE.get(it["codigo"])
                mud = ""
                if i27:
                    p27 = pts_item(i27)
                    if p27 != pi:
                        mud += f" [2027: {p27} pts]"
                    if (i27.get("regras") or "") != (it.get("regras") or ""):
                        mud += f" [regra 2027: {(i27.get('regras') or '')[:300]}]"
                w(f"- item {it['item'] or '-'} ({pi} pts): {it['titulo']}. Regra: {(it.get('regras') or '')[:450]}{mud}")
        for r in rows_trib:
            if r["ano"] == ANO and r["req"] == c and r["tipo"] == "criterio" and num(r["pt"]) < num(r["mx"]) - 0.001:
                w(f"- FICHA 2026 linha {r['inciso']} {r['alinea']}: {fpt(num(r['pt']))}/{fpt(num(r['mx']))} – {r['d'][:90]}")
                w("  Comentário: " + " ".join((r["com"] or "").split())[:2500])
        ant, va = anterior(c)
        if ant and va:
            cm = " | ".join(" ".join((r["com"] or "").split())[:500] for r in rows_trib
                            if r["ano"] == ANT and r["req"] == ant and r["tipo"] == "criterio" and num(r["pt"]) < num(r["mx"]) - 0.001)
            w(f"- 2025 ({ant}): {fpt(va[0])}/{fpt(va[1])}. Linhas com perda em 2025: {cm[:1500] or 'nenhuma'}")
    pen = [r for r in rows_trib if r["ano"] == ANO and r["tipo"] != "criterio"]
    if pen:
        w("\nPenalidades/bônus 2026: " + "; ".join(f"{r['tipo']} {r['pt']}: {' '.join((r['com'] or '').split())[:300]}" for r in pen))
    a25 = ACOMP.get(ANT)
    if a25 and a25.get("diagnosticos"):
        w(f"\nAcompanhamento na plataforma em {ANT}: {a25}")
    destino = DADOS / "dossies"
    destino.mkdir(exist_ok=True)
    (destino / f"{TRIB}.md").write_text("\n".join(L), encoding="utf-8")
    print(destino / f"{TRIB}.md")


def main():
    if ARGS.dossie:
        gerar_dossie()
        return
    SAIDA.mkdir(parents=True, exist_ok=True)
    arq_html = SAIDA / f"relatorio-premio-2026-{TRIB.lower()}.html"
    arq_pdf = SAIDA / f"relatorio-premio-2026-{TRIB.lower()}.pdf"
    arq_html.write_text(montar(), encoding="utf-8")
    imprimir(arq_html, arq_pdf)
    pg, n = paginas_dos_titulos(arq_pdf)
    faltam = [t for nv, i, t in TOC if nv <= 2 and pagina(pg, t) == "" and i != "sumario"]
    if faltam:
        print("Aviso: títulos sem página no sumário do PDF:", faltam[:5])
    arq_html.write_text(montar(pg), encoding="utf-8")
    imprimir(arq_html, arq_pdf)
    pg2, n2 = paginas_dos_titulos(arq_pdf)
    mud = [t for nv, i, t in TOC if nv <= 2 and pagina(pg, t) != pagina(pg2, t)]
    if mud:
        arq_html.write_text(montar(pg2), encoding="utf-8")
        imprimir(arq_html, arq_pdf)
        pg = pg2
    arq_html.write_text(montar(pg, web=True), encoding="utf-8")
    print(f"HTML: {arq_html.relative_to(RAIZ)}\nPDF:  {arq_pdf.relative_to(RAIZ)} ({n2} páginas)")
    print(f"Pacotes: {PAC}  quase acertos: {len(QUASE)} itens, {QUASE_PTS} pts")
    print("Decomposição 2025→2026:", {CATEG[k]: round(v, 2) for k, v in cat_tot.items()})


if __name__ == "__main__":
    main()
