#!/usr/bin/env python3
"""Gera o relatório "Prêmio CNJ de Qualidade 2026 – resultados do TJSC" (HTML e PDF).

Uso:
    python3 scripts/extrair-dados-relatorio.py      # dados do banco (fora do controle de versão)
    python3 scripts/gerar-relatorio-premio.py       # HTML + PDF em docs/relatorios/premio-2026-tjsc/

Entradas: supabase/data/resultados_oficiais/relatorio/*.jsonl (fichas oficiais, selos, portes),
supabase/data/premio_2026.json e premio_2027.json (regulamentos) e o conteúdo analítico em
scripts/relatorio_tjsc_2026_textos.py. O PDF é impresso pelo Chromium do Playwright, em duas passagens:
a primeira lê do sumário do PDF a página de cada título e a segunda preenche o sumário.
"""
import html
import json
import statistics
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import relatorio_tjsc_2026_textos as T  # noqa: E402

DADOS = RAIZ / "supabase/data/resultados_oficiais/relatorio"
SAIDA = RAIZ / "docs/relatorios/premio-2026-tjsc"
ANO, ANT, PROX, TRIB, PORTE = 2026, 2025, 2027, "TJSC", "medio"
ANOS = list(range(2020, ANO + 1))
EIXOS = [("GOV", "Governança", "Art. 9º"), ("PRO", "Produtividade", "Art. 10"),
         ("TRA", "Transparência", "Art. 11"), ("DAT", "Dados e Tecnologia", "Art. 12")]
EIXO_NOME = {c: n for c, n, _ in EIXOS}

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


rows = jl("resultados_estadual")
reqs = jl("requisitos")
selos = jl("selos")
faixas = jl("selo_faixas")
itens_tjsc = jl("itens_tjsc")
ACOMP = {r["ano"]: r for r in jl("acompanhamento")}
REQ = {r["codigo"]: r for r in reqs}
P26 = json.load(open(RAIZ / "supabase/data/premio_2026.json", encoding="utf-8"))
P27 = json.load(open(RAIZ / "supabase/data/premio_2027.json", encoding="utf-8"))

grupo = [s for s in selos if s["ano"] == ANO and s["porte"] == PORTE]
grupo.sort(key=lambda s: s["colocacao"])
SIGLAS = [s["sigla"] for s in grupo]
PARES = [s for s in SIGLAS if s != TRIB]
SELO = {(s["ano"], s["sigla"]): s for s in selos}

# pontuação por requisito, por linha da ficha e total
por_req = defaultdict(lambda: [0.0, 0.0])        # (ano, sigla, req) -> [pt, mx]
por_linha = {}                                   # (ano, sigla, req, alinea) -> (pt, mx)
total = defaultdict(lambda: [0.0, 0.0])          # (ano, sigla) -> [pt (com penalidades), mx]
coment = {}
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

eixo_tot = defaultdict(lambda: [0.0, 0.0])        # (ano, sigla, eixo) -> [pt, mx]
for r in jl("totais_eixo"):
    if r["eixo"]:
        eixo_tot[(r["ano"], r["sigla"], r["eixo"])] = [num(r["pt"]), num(r["mx"])]

pt26, mx26 = total[(ANO, TRIB)]
pt25, mx25 = total[(ANT, TRIB)]
PERC26 = num(SELO[(ANO, TRIB)]["percentual"])   # percentual oficial (arredondamento do CNJ)
PERC25 = num(SELO[(ANT, TRIB)]["percentual"])
assert abs(pt26 - 1755) < 0.01 and mx26 == 2400, (pt26, mx26)

# requisitos de 2026 aplicáveis à Justiça Estadual, na ordem da Portaria
REQS26 = [rq for rq in P26["requisitos"]
          if sum((it["pontos"].get("estadual") or 0) for it in rq["itens"]) > 0]
ROT = {}   # código 2026 -> rótulo do apêndice (A.1.6) e da análise (7.1.6)
for i, (ec, _, _) in enumerate(EIXOS, 1):
    n = 0
    for rq in REQS26:
        if rq["eixo_codigo"] == ec:
            n += 1
            ROT[rq["codigo"]] = (f"A.{i}.{n}", f"7.{i}.{n}")
RQ26 = {rq["codigo"]: rq for rq in REQS26}
IT26 = {it["codigo"]: it for rq in REQS26 for it in rq["itens"]}
RQ27_DE = {rq["codigo_anterior"]: rq for rq in P27["requisitos"] if rq.get("codigo_anterior")}
IT27_DE = {it["codigo_anterior"]: it for rq in P27["requisitos"] for it in rq["itens"] if it.get("codigo_anterior")}


def pts27(rq27):
    return sum((it["pontos"].get("estadual") or 0) for it in rq27["itens"]) if rq27 else None


def pct(pt, mx):
    return 100.0 * pt / mx if mx else None


def hist_serie(cod26):
    """% da pontuação máxima por ano: TJSC e média dos pares, pela série histórica do requisito."""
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


# ------------------------------------------------------------------------------- conferências
perda_req = defaultdict(float)
for p in T.PERDAS:
    perda_req[p["req"]] += p["perda"]
    assert sum(p["pac"].values()) == p["perda"], p
for rq in REQS26:
    v = por_req.get((ANO, TRIB, rq["codigo"]))
    if v:
        assert abs((v[1] - v[0]) - perda_req.get(rq["codigo"], 0)) < 0.01, (rq["codigo"], v, perda_req.get(rq["codigo"]))
assert abs(sum(perda_req.values()) - (mx26 - pt26)) < 0.01

PAC = {s: sum(p["pac"].get(s, 0) for p in T.PERDAS) for s in ("Prata", "Ouro", "Diamante")}
QUASE = [p for p in T.PERDAS if p.get("quase")]
QUASE_PTS = sum(p["pac"].get("Prata", 0) + p["pac"].get("Ouro", 0) for p in QUASE)


def limiar_pts(perc, mx=mx26):
    """menor pontuação inteira estritamente acima de perc% (regra 'acima de')."""
    alvo = perc * mx / 100
    return int(alvo) + 1


FX = {(f["ano"], f["selo"]): f for f in faixas if f["porte"] == PORTE}
SETIMO = grupo[6]   # 7º colocado (Prata pela colocação)
QUINTO = grupo[4]
SEGUNDO = grupo[1]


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
    b.append(f'<circle cx="{ml + 50}" cy="9" r="3" fill="{C["par"]}"/>' + txt(ml + 57, 12, "média dos 8 pares de médio porte", 8.5))
    return svg(w, h, "".join(b), f"Histórico do requisito {RQ26[cod26]['referencia']}: TJSC e média dos pares, % da pontuação máxima")


def graf_trajetoria(w=640, h=182):
    ml, mr, mt, mb = 36, 120, 30, 40
    pw, ph = w - ml - mr, h - mt - mb
    X = lambda a: ml + pw * (a - ANOS[0]) / (ANOS[-1] - ANOS[0])
    Y = lambda v: mt + ph * (90 - v) / (90 - 55)
    b = []
    for g in (60, 70, 80, 90):
        b.append(f'<line x1="{ml}" x2="{ml + pw}" y1="{Y(g):.1f}" y2="{Y(g):.1f}" stroke="{C["grid"]}"/>')
        b.append(txt(ml - 6, Y(g) + 3, f"{g}%", 8.5, C["ink3"], "end"))
    # limiares dos selos (regra de 2024 em diante)
    for nome, v in (("Prata > 75%", 75), ("Ouro > 80%", 80), ("Diamante > 85%", 85)):
        x0 = X(2023.6)
        b.append(f'<line x1="{x0:.1f}" x2="{ml + pw + 6:.1f}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="{C["ink3"]}" stroke-width="1"/>')
        b.append(txt(ml + pw + 10, Y(v) + 3, nome, 8.5, C["ink2"]))
    b.append(txt(X(2023.6), mt - 8, "limiares por porte (2024–2026)", 8, C["ink3"]))
    seriesv = []
    for s in SIGLAS:
        pts = [(a, num(SELO[(a, s)]["percentual"])) for a in ANOS if (a, s) in SELO]
        seriesv.append((s, pts))
    media = []
    for a in ANOS:
        vs = [num(SELO[(a, s)]["percentual"]) for s in PARES if (a, s) in SELO]
        media.append((a, statistics.mean(vs)))
    for nome, pts, cor, r in (("Média dos pares", media, C["par"], 3),
                              (TRIB, [p for s, p in seriesv if s == TRIB][0], C["s1"], 4.5)):
        d = " ".join(f"{'M' if i == 0 else 'L'}{X(a):.1f},{Y(v):.1f}" for i, (a, v) in enumerate(pts))
        b.append(f'<path d="{d}" fill="none" stroke="{cor}" stroke-width="2" stroke-linejoin="round"/>')
        for a, v in pts:
            b.append(f'<circle cx="{X(a):.1f}" cy="{Y(v):.1f}" r="{r}" fill="{cor}" stroke="#fff" stroke-width="2">'
                     f'<title>{nome} {a}: {f1(v, 2)}%</title></circle>')
            if nome == TRIB:
                b.append(txt(X(a), Y(v) - 10, f"{f1(v, 1)}%", 8.5, C["ink"], "middle", 600))
    for a in ANOS:
        b.append(txt(X(a), h - 20, str(a), 8.5, C["ink3"], "middle"))
        b.append(txt(X(a), h - 6, SELO[(a, TRIB)]["selo"] or "sem selo", 8.5, C["ink"], "middle", 600))
    b.append(f'<circle cx="{ml + 4}" cy="10" r="4.5" fill="{C["s1"]}"/>' + txt(ml + 13, 13, "TJSC (abaixo do ano: selo obtido)", 9, C["ink"]))
    b.append(f'<circle cx="{ml + 202}" cy="10" r="3" fill="{C["par"]}"/>' + txt(ml + 210, 13, "média dos 8 pares de médio porte de 2026", 9))
    return svg(w, h, "".join(b), "Pontuação final do TJSC e da média dos pares, 2020–2026 (% da pontuação máxima)")


def graf_ranking(w=640, h=195):
    ml, mr, mt, mb = 120, 60, 26, 22
    pw = w - ml - mr
    n = len(grupo)
    bh = min(18, (h - mt - mb) / n - 6)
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
    for nome, v in (("75", 75), ("80", 80), ("85", 85)):
        b.append(f'<line x1="{X(v):.1f}" x2="{X(v):.1f}" y1="{mt - 8}" y2="{h - mb}" stroke="{C["ink2"]}" stroke-width="1"/>')
    b.append(txt(X(75), mt - 12, "Prata", 8, C["ink2"], "end"))
    b.append(txt(X(80), mt - 12, "Ouro", 8, C["ink2"], "middle"))
    b.append(txt(X(85), mt - 12, "Diamante", 8, C["ink2"], "start"))
    return svg(w, h, "".join(b), "Classificação dos tribunais de justiça de médio porte no Prêmio 2026")


def graf_distancia(w=640, h=170):
    """quanto faltou, em pontos, para cada via de selo."""
    marcos = [
        (limiar_pts(num(SETIMO["percentual"])), f"Prata pela colocação (superar o 7º, {SETIMO['sigla']})", "Prata"),
        (limiar_pts(75), "Prata pelo limiar (acima de 75%)", "Prata"),
        (limiar_pts(80), "Ouro pelo limiar (acima de 80%)", "Ouro"),
        (limiar_pts(85), "Diamante pelo limiar (acima de 85%)", "Diamante"),
    ]
    ml, mr, mt, mb = 230, 120, 14, 22
    pw = w - ml - mr
    vmax = 300
    X = lambda v: ml + pw * v / vmax
    passo = (h - mt - mb) / len(marcos)
    bh = 14
    b = []
    for g in range(0, vmax + 1, 50):
        b.append(f'<line x1="{X(g):.1f}" x2="{X(g):.1f}" y1="{mt - 4}" y2="{h - mb}" stroke="{C["grid"]}"/>')
        b.append(txt(X(g), h - 6, f0(g), 8, C["ink3"], "middle"))
    for i, (alvo, rot, selo) in enumerate(marcos):
        y = mt + i * passo + (passo - bh) / 2
        falta = alvo - pt26
        b.append(bar_h(X(0), y, X(falta) - X(0), bh, SELO_COR[selo], tip=f"{rot}: faltaram {f0(falta)} pontos"))
        b.append(txt(ml - 8, y + bh - 3, rot, 9, C["ink"], "end"))
        b.append(txt(X(falta) + 5, y + bh - 3, f"+{f0(falta)} pts", 9, C["ink"], weight=600))
        b.append(txt(X(falta) + 56, y + bh - 3, f"({f0(alvo)} de 2.400)", 8, C["ink3"]))
    return svg(w, h, "".join(b), "Pontos que faltaram ao TJSC, em 2026, para cada via de selo")


def graf_eixos(w=640, h=200):
    series = [("TJSC 2025", C["s1d"], lambda ex: eixo_tot.get((ANT, TRIB, ex))),
              ("TJSC 2026", C["s1"], lambda ex: eixo_tot.get((ANO, TRIB, ex))),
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
    return svg(w, h, "".join(b), "Percentual obtido por eixo: TJSC 2025, TJSC 2026 e média dos pares de médio porte em 2026")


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
    return svg(w, h, "".join(b), "Pontos não obtidos pelo TJSC: de 2025 para 2026, por causa")


def graf_escada(w=640, h=205):
    ml, mr, mt, mb = 40, 150, 20, 42
    pw, ph = w - ml - mr, h - mt - mb
    passos = [("Resultado 2026", pt26, C["s1d"])]
    acc = pt26
    for s in ("Prata", "Ouro", "Diamante"):
        acc += PAC[s]
        passos.append((f"+ pacote {s}", acc, SELO_COR[s]))
    lo = 50
    Y = lambda v: mt + ph * (100 - v) / (100 - lo)
    cw = pw / len(passos)
    bw = min(70, cw * 0.6)
    b = []
    for g in (50, 60, 70, 80, 90, 100):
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
    for nome, v in (("Prata: acima de 75%", 75), ("Ouro: acima de 80%", 80), ("Diamante: acima de 85%", 85)):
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
DELTA_CAUSA = {   # requisito 2026 -> [(categoria, pontos)]; a soma é conferida com as fichas
    "2026.DAT.12.I": [("novo", 15), ("piora", 30)],
    "2026.DAT.12.V": [("regra", 30)],
    "2026.DAT.12.VII": [("regra", 20), ("piora", 15)],
    "2026.DAT.12.VI": [("novo", 15)],
    "2026.DAT.12.III": [("regra", 5)],
    "2026.PRO.10.XI": [("regra", 25)],
    "2026.PRO.10.II": [("regra", 5)],
    "2026.GOV.09.XII": [("regra", 10)],
    "2026.PRO.10.VII": [("novo", 20)],
    "2026.PRO.10.IV": [("piora", 25)],
    "2026.PRO.10.XV": [("piora", 10)],
    "2026.GOV.09.XX": [("piora", 5.34)],
    "2026.GOV.09.VI": [("doc", 20)],
    "2026.GOV.09.XV": [("doc", 20)],
    "2026.GOV.09.XVI": [("doc", 20)],
    "2026.PRO.10.I": [("melhora", -20)],
    "2026.GOV.09.III": [("melhora", -20)],
    "2026.PRO.10.XIII": [("melhora", -40)],
    "2026.PRO.10.VI": [("melhora", -30)],
    "2026.GOV.09.IV": [("melhora", -10)],
}
delta_req = {}
novos26, extintos25 = [], []
for rq in REQS26:
    c = rq["codigo"]
    v = por_req.get((ANO, TRIB, c))
    ant, va = anterior(c)
    if not v:
        continue
    if va:
        delta_req[c] = (v[1] - v[0]) - (va[1] - va[0])
    else:
        novos26.append(c)
        delta_req[c] = v[1] - v[0]
        DELTA_CAUSA.setdefault(c, [("novo", v[1] - v[0])] if v[1] - v[0] else [])
for c, d in delta_req.items():
    s = sum(x for _, x in DELTA_CAUSA.get(c, []))
    assert abs(s - d) < 0.01, (c, d, s)
usados25 = {REQ[c]["codigo_anterior"] for c in delta_req if c not in novos26}
for r in reqs:
    if r["ano"] == ANT and r["codigo"] not in usados25:
        v = por_req.get((ANT, TRIB, r["codigo"]))
        if v and v[1] > 0:
            extintos25.append((r, v))
cat_tot = defaultdict(float)
for c, lst in DELTA_CAUSA.items():
    if c in delta_req:
        for k, x in lst:
            cat_tot[k] += x
assert abs((mx25 - pt25) + sum(cat_tot.values()) - (mx26 - pt26)) < 0.01


# ------------------------------------------------------------------------------------- HTML
TOC = []   # (nível, id, título)


def h(nivel, ident, titulo, classe=""):
    import re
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


CAPA_IMG = SAIDA / "capa.jpg"   # arte da capa (Higgsfield, a partir de foto do Complexo TJSC no Flickr oficial)
CAPA_CREDITO = ("Capa: ilustração em giz de cera gerada com IA (Higgsfield) a partir de foto de Cristiano Estrela/DCOM TJSC "
                "(Complexo TJSC, 27/10/2026), nas cores da bandeira de Santa Catarina")


def capa():
    """capa nas faixas da bandeira de SC: vermelho (título), branco (ilustração), vermelho (números)."""
    import base64
    arte = ""
    if CAPA_IMG.exists():
        b64 = base64.b64encode(CAPA_IMG.read_bytes()).decode()
        arte = f' style="background-image:url(data:image/jpeg;base64,{b64})"'
    return f"""
<section class="capa">
  <div class="capa-faixa capa-alto">
    <div class="capa-topo">Tribunal de Justiça de Santa Catarina · Relatório à Alta Administração</div>
    <div class="capa-sobre">Prêmio CNJ de Qualidade</div>
    <div class="capa-titulo" role="heading" aria-level="1">Resultados de 2026 e caminho para os selos em 2027</div>
    <p class="capa-sub">Pontos sensíveis para a não obtenção do selo, sob duas perspectivas — a evolução em relação a 2025
    e a comparação com os tribunais de justiça de médio porte —, com recomendações para os selos Prata, Ouro e Diamante.</p>
  </div>
  <div class="capa-faixa capa-arte"{arte} role="img" aria-label="Ilustração em giz de cera do Complexo TJSC"></div>
  <div class="capa-faixa capa-baixo">
    <div class="capa-numeros">
      <div><span>{fp(num(SELO[(ANO, TRIB)]['percentual']))}</span>pontuação final</div>
      <div><span>{SELO[(ANO, TRIB)]['colocacao']}º de {SELO[(ANO, TRIB)]['concorrentes']}</span>Justiça Estadual · médio porte</div>
      <div><span>sem selo</span>primeira vez desde 2020</div>
    </div>
    <div class="capa-rodape">Dezembro de 2026 · Base: fichas avaliativas oficiais do CNJ (resultado final, após recursos) ·
    Uso interno<br><span class="capa-credito">{e(CAPA_CREDITO) if arte else ""}</span></div>
  </div>
</section>"""


def sumario():
    return '<section class="sumario">' + '<h2 class="sem-num" id="sumario">Sumário</h2>' + "{{TOC}}" + "</section>"


def cap_introducao():
    out = [h(1, "s1", "1 Introdução")]
    out.append(h(2, "s1-1", "1.1 Objetivo"))
    out.append(par(T.INTRO["objetivo"]))
    out.append(h(2, "s1-2", "1.2 Fontes de dados"))
    out.append(par(T.INTRO["fontes"]))
    out.append(h(2, "s1-3", "1.3 Método de análise"))
    out.append(par(T.INTRO["metodo"]))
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
    out = [h(1, "s2", "2 Síntese executiva")]
    out.append(h(2, "s2-1", "2.1 Resultado em números"))
    tiles = [
        (fp(num(s26["percentual"])), f"{f0(pt26)} de {f0(mx26)} pontos", f"{f1(num(s26['percentual']) - num(SELO[(ANT, TRIB)]['percentual']), 2)} p.p. sobre 2025 (Ouro, 81,08%)"),
        (f"{s26['colocacao']}º de {s26['concorrentes']}", "Justiça Estadual · médio porte", f"6º em 2025"),
        (f"+{limiar_pts(num(SETIMO['percentual'])) - int(pt26)} pts", "para a Prata pela colocação",
         f"superar o 7º colocado ({SETIMO['sigla']}, {fp(num(SETIMO['percentual']))})"),
        (f"{f0(mx26 - pt26)} pts", "não obtidos", f"{f0(PAC['Prata'])} recuperáveis no curto prazo"),
    ]
    out.append('<div class="tiles">' + "".join(
        f'<div class="tile"><div class="tv">{a}</div><div class="tl">{b}</div><div class="td">{c}</div></div>'
        for a, b, c in tiles) + "</div>")
    out.append(h(2, "s2-2", "2.2 Distância para cada selo"))
    out.append(par(f"Na categoria Justiça Estadual – médio porte, o Prêmio 2026 concedeu a Prata a quem passou de 75% "
                   f"ou ficou até a 7ª colocação com pelo menos 60%; o Ouro, acima de 80% ou até a 5ª com 65%; e o "
                   f"Diamante, acima de 85% ou até a 2ª com 70% (art. 14, I a III, alínea b, da Portaria CNJ 471/2025). Com 73,13%, o TJSC não atingiu nenhum "
                   f"limiar e ficou em 9º lugar."))
    out.append(figura(graf_distancia(), "Figura 1 – Distância para cada selo em 2026 (pontos).",
                      "Prata pela colocação: pontuação acima da do 7º colocado; limiares calculados sobre 2.400 pontos."))
    out.append(h(2, "s2-3", "2.3 Por que o selo não veio"))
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
        b = eixo_tot[(ANT, TRIB, nome)]
        mp = statistics.mean(100 * eixo_tot[(ANO, s, nome)][0] / eixo_tot[(ANO, s, nome)][1] for s in PARES)
        linhas.append([nome, f"{fpt(b[0])} / {fpt(b[1])}", fp(100 * b[0] / b[1], 1), f"{fpt(a[0])} / {fpt(a[1])}",
                       fp(100 * a[0] / a[1], 1), fp(mp, 1), fpt(a[1] - a[0])])
    linhas.append(["<b>Total</b>", f"<b>{fpt(pt25)} / {fpt(mx25)}</b>", f"<b>{fp(PERC25, 2)}</b>",
                   f"<b>{fpt(pt26)} / {fpt(mx26)}</b>", f"<b>{fp(PERC26, 2)}</b>",
                   f"<b>{fp(statistics.mean(num(SELO[(ANO, s)]['percentual']) for s in PARES), 2)}</b>",
                   f"<b>{fpt(mx26 - pt26)}</b>"])
    out.append(tabela(["Eixo", "TJSC 2025 (pts)", "%", "TJSC 2026 (pts)", "%", "Pares 2026", "Não obtidos 2026"],
                      linhas, larguras=["19%", "19%", "9%", "17%", "9%", "12%", "15%"], num_cols=(1, 2, 3, 4, 5, 6)))
    out.append(figura(graf_eixos(), "Figura 2 – Percentual obtido por eixo.",
                      "Pares: média simples dos oito outros tribunais de justiça de médio porte em 2026."))
    linhas = [[T.CAUSAS[k][0], fpt(causa_tot[k]), fp(100 * causa_tot[k] / (mx26 - pt26), 0)]
              for k in sorted(causa_tot, key=lambda k: -causa_tot[k])]
    linhas2 = [[g, fpt(gov_tot[g]), fp(100 * gov_tot[g] / (mx26 - pt26), 0)] for g in ("Alta", "Média", "Baixa")]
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
                   f"({f0(PAC['Diamante'])} pontos) reúne as lacunas estruturais. A recuperação pressupõe retomar o "
                   f"acompanhamento centralizado com medições quinzenais adotado em 2025 (seção 9.2). O capítulo 9 "
                   f"detalha cada pacote."))
    acc, tiles = pt26, []
    for s_ in ("Prata", "Ouro", "Diamante"):
        acc += PAC[s_]
        tiles.append((f"+{f0(PAC[s_])} pts", f"Pacote {s_}", f"acumulado: {f0(acc)} pts ({fp(100 * acc / mx26, 1)})"))
    out.append('<div class="tiles t3">' + "".join(
        f'<div class="tile"><div class="tv">{a}</div><div class="tl">{b}</div><div class="td">{c}</div></div>'
        for a, b, c in tiles) + "</div>")
    return "".join(out)


def cap_contexto():
    out = [h(1, "s3", "3 Contexto: regras de premiação e trajetória do TJSC")]
    out.append(h(2, "s3-1", "3.1 Como os selos foram concedidos em 2026"))
    out.append(par("A partir de 2024, o Prêmio passou a separar a Justiça Estadual por porte, conforme o relatório "
                   "Justiça em Números. O TJSC concorre entre os nove tribunais de médio porte. Cada selo é concedido por "
                   "uma de duas vias: a pontuação acima do limiar, independentemente da colocação, ou a colocação na "
                   "categoria com um piso mínimo. Em 2026 não houve selo Excelência."))
    linhas = []
    for s in ("Diamante", "Ouro", "Prata"):
        f = FX[(ANO, s)]
        quem = [g["sigla"] for g in grupo if g["selo"] == s]
        linhas.append([tag_selo(s), f"acima de {f0(num(f['acima_de']))}%", f"até a {f['colocacao']}ª colocação, com "
                       f"{f0(num(f['piso']))}% ou mais", e(f["dispositivo"]), ", ".join(quem)])
    out.append(tabela(["Selo", "Via 1: limiar", "Via 2: colocação e piso", "Dispositivo", "Premiados no médio porte"],
                      linhas, larguras=["11%", "16%", "28%", "15%", "30%"]))
    out.append(par(f"Seis tribunais passaram de 85% e receberam o Diamante pelo limiar; nenhum ficou entre 75% e 85%. "
                   f"O {SETIMO['sigla']} ({fp(num(SETIMO['percentual']))}) recebeu a Prata pela 7ª colocação. "
                   f"O TJCE ({fp(num(grupo[7]['percentual']))}) e o TJSC ({fp(PERC26)}) ficaram sem selo, "
                   f"separados do 7º colocado por menos de 1 p.p."))
    out.append(figura(graf_ranking(), "Figura 3 – Classificação dos tribunais de justiça de médio porte em 2026.",
                      "Linhas verticais: limiares de 75%, 80% e 85%."))
    out.append(h(2, "s3-2", "3.2 Trajetória do TJSC de 2020 a 2026"))
    out.append(par("O TJSC obteve selo em todas as edições de 2020 a 2025 — Ouro em quatro delas e Prata em duas. "
                   "A pontuação oscilou entre 62% e 81%, com melhora consistente entre 2022 e 2025. Em 2026, o tribunal "
                   "voltou ao patamar de 2024, enquanto a média dos pares continuou subindo, o que ampliou a distância "
                   "para os selos na categoria."))
    out.append(figura(graf_trajetoria(), "Figura 4 – Pontuação final do TJSC e da média dos pares, 2020–2026.",
                      "Até 2023 os selos dependiam da colocação no ramo e de limiares diferentes (50%, 60% e 70%)."))
    linhas = []
    for a in ANOS:
        s = SELO[(a, TRIB)]
        mp = statistics.mean(num(SELO[(a, x)]["percentual"]) for x in PARES if (a, x) in SELO)
        linhas.append([str(a), fpt(total[(a, TRIB)][0]), fpt(total[(a, TRIB)][1]), fp(num(s["percentual"])),
                       fp(mp), f"{s['colocacao']}º de {s['concorrentes']}", e(s["categoria"]), s["selo"] or "sem selo"])
    out.append(tabela(["Edição", "Pontos", "Máximo", "TJSC", "Média pares", "Colocação", "Categoria", "Selo"], linhas,
                      larguras=["8%", "11%", "9%", "9%", "10%", "11%", "28%", "14%"], num_cols=(1, 2, 3, 4)))
    return "".join(out)


def cap_perspectiva1():
    out = [h(1, "s4", "4 Perspectiva 1 – O que mudou de 2025 para 2026")]
    out.append(par(f"Em 2025 o TJSC obteve {fpt(pt25)} de {fpt(mx25)} pontos ({fp(PERC25)}) e o selo Ouro, "
                   f"acima do limiar de 80%. Em 2026 obteve {fpt(pt26)} de {fpt(mx26)} ({fp(PERC26)}). Os pontos "
                   f"não obtidos passaram de {fpt(mx25 - pt25)} para {fpt(mx26 - pt26)}. Como a estrutura do Prêmio "
                   f"mudou entre as edições, a comparação é feita requisito a requisito, pelo vínculo histórico."))
    out.append(h(2, "s4-1", "4.1 Decomposição da queda"))
    ordem = ["doc", "regra", "novo", "piora", "melhora"]
    passos = [(CATEG[k], cat_tot[k]) for k in ordem]
    out.append(figura(graf_cascata(passos, mx25 - pt25, mx26 - pt26),
                      "Figura 5 – Pontos não obtidos pelo TJSC, de 2025 para 2026, por causa.",
                      "Em vermelho, aumentos de perda; em azul, reduções. Cada requisito foi classificado pela causa "
                      "dominante da variação (Apêndice C)."))
    linhas = []
    desc = {"doc": "Requisitos que o TJSC cumpria em 2025 e perdeu por falta ou forma da evidência",
            "regra": "Limiares elevados, faixas novas ou mudança de base de cálculo, com resultado do TJSC estável",
            "novo": "Itens incluídos em requisitos existentes e requisitos criados em 2026",
            "piora": "Mesma regra, resultado do TJSC pior que em 2025",
            "melhora": "Requisitos em que o TJSC perdeu menos pontos que em 2025"}
    for k in ordem:
        reqs_k = [c for c, lst in DELTA_CAUSA.items() if c in delta_req and any(kk == k and x for kk, x in lst)]
        linhas.append([f"<b>{CATEG[k]}</b><br><span class='muted'>{desc[k]}</span>",
                       ("+" if cat_tot[k] > 0 else "") + fpt(cat_tot[k]),
                       ", ".join(ref(c, RQ26[c]["referencia"]) for c in sorted(reqs_k, key=lambda c: list(ROT).index(c)))])
    out.append(tabela(["Causa", "Pontos", "Requisitos"], linhas, larguras=["40%", "10%", "50%"], num_cols=(1,)))
    out.append(par(f"Além dessas variações, {len(extintos25)} requisitos de 2025 foram extintos em 2026 — todos com nota "
                   f"máxima do TJSC ({fpt(sum(v[0] for _, v in extintos25))} pontos). Esses pontos não entram na cascata "
                   f"porque não eram perda, mas sua saída reduziu a parcela de pontos “garantidos” do tribunal: o peso "
                   f"foi redistribuído para requisitos novos e mais exigentes."))
    out.append(tabela(["Requisito extinto (2025)", "TJSC 2025"],
                      [[f"{e(r['referencia'])} – {e(r['titulo'])}", f"{fpt(v[0])} / {fpt(v[1])}"] for r, v in extintos25],
                      larguras=["80%", "20%"], num_cols=(1,)))
    out.append(h(2, "s4-2", "4.2 Requisitos que mais pioraram e melhoraram"))
    itens = sorted([(f"{RQ26[c]['referencia']} – {curto(c, 34)}", d) for c, d in delta_req.items() if abs(d) > 0.001],
                   key=lambda x: -x[1])
    out.append(figura(graf_divergente(itens, "Variação dos pontos não obtidos por requisito, 2025→2026", "mais perda em 2026",
                                      "menos perda em 2026"),
                      "Figura 6 – Variação dos pontos não obtidos por requisito, de 2025 para 2026.",
                      "Requisitos novos em 2026 entram com a perda integral de 2026."))
    out.append(h(2, "s4-3", "4.3 Mudanças de regra que pesaram contra o TJSC"))
    out.append(par("A tabela reúne as alterações de regulamento que, com resultado do TJSC estável ou próximo do de 2025, "
                   "produziram perda de pontos. Elas explicam por que requisitos tradicionalmente fortes — Dados e "
                   "Tecnologia em especial — caíram em 2026."))
    mud = [
        ("2026.DAT.12.V", "Quadro permanente de TIC: mínimo passou de 60% para 70% do referencial da ENTIC-JUD",
         "60,48% → 30 pts", "61,08% → 0 pts", -30),
        ("2026.DAT.12.VII", "Aderência Codex × DataJud: 25 pts passaram a exigir ≥ 98% (antes, 95% a 105%)",
         "97,88% e 97,10% → 50 pts", "95,10% e 90,51% → 30 pts", -20),
        ("2026.PRO.10.XI", "IAD do 2º grau: base restrita às classificações do MPM do Anexo II; critério IAD ≥ 100% "
         "ou ≥ 90% com TCL < 25%", "86,11% → 20 pts", "5,47% → 0 pts", -20),
        ("2026.DAT.12.VI", "PDPJ-Br: saem as autenticações no SSO (30 pts); entra a integração às remessas digitais (15 pts)",
         "50/50", "15/30", -15),
        ("2026.GOV.09.XII", "Acessibilidade: requisito reorganizado; capacitação de 7% dos magistrados(as) com 12 h-aula",
         "45/45 (11,15% de magistrados)", "15/25 (2,6%)", -10),
        ("2026.PRO.10.III", "Conciliação no 1º grau: mínimo passou de 18% para 19%", "18,8% → 10 pts", "18,0% → 0 pts", -10),
        ("2026.DAT.12.III", "Saneamento por unidade: documento das partes em > 98% dos processos (antes > 95%)",
         "95% das unidades → 5 pts", "90% das unidades → 0 pts", -5),
        ("2026.DAT.12.I", "DataJud: itens novos de raça/cor das partes (10) e documento geoespacial (5)", "—", "72% e 1% → 0 pts", -15),
        ("2026.PRO.10.VII", "Saúde: novos índices de conciliação em saúde pública e suplementar (20 pts)", "—", "0,08% e 2,7% → 0 pts", -20),
    ]
    out.append(tabela(["Requisito", "O que mudou", "TJSC 2025", "TJSC 2026", "Efeito"],
                      [[ref(c), m, a, b, fpt(x)] for c, m, a, b, x in mud],
                      larguras=["15%", "45%", "15%", "15%", "10%"], num_cols=(4,)))
    out.append(par("Duas perdas de 2026 não decorrem de regra nova, mas de piora operacional em critérios que o TJSC "
                   "dominava: a latência média de envio ao Codex passou de 18 segundos para 5 min 04 s (15 pontos) e "
                   "três itens de qualidade do DataJud com nota máxima em 2025 ficaram abaixo do limiar (30 pontos)."))
    return "".join(out)


def cap_perspectiva2():
    out = [h(1, "s5", "5 Perspectiva 2 – Comparação com os tribunais de médio porte em 2026")]
    media_par = statistics.mean(num(SELO[(ANO, s)]["percentual"]) for s in PARES)
    out.append(par(f"A média dos oito pares foi de {fp(media_par)}, {f1(media_par - PERC26, 2)} p.p. acima do "
                   f"TJSC. O TJSC perdeu {fpt(mx26 - pt26)} pontos; os pares, em média, "
                   f"{fpt(statistics.mean(total[(ANO, s)][1] - total[(ANO, s)][0] for s in PARES))}."))
    out.append(h(2, "s5-1", "5.1 Resultado por eixo"))
    linhas = []
    for ec, nome, _ in EIXOS:
        vals = {s: 100 * eixo_tot[(ANO, s, nome)][0] / eixo_tot[(ANO, s, nome)][1] for s in SIGLAS}
        ordem = sorted(SIGLAS, key=lambda s: -vals[s])
        melhor = ordem[0]
        linhas.append([nome, fp(vals[TRIB], 1), fp(statistics.mean(vals[s] for s in PARES), 1),
                       f"{fp(vals[melhor], 1)} ({melhor})", f"{ordem.index(TRIB) + 1}º de 9"])
    out.append(tabela(["Eixo", "TJSC", "Média dos pares", "Melhor do grupo", "Posição do TJSC no eixo"], linhas,
                      larguras=["24%", "14%", "18%", "24%", "20%"], num_cols=(1, 2, 3)))
    out.append(h(2, "s5-2", "5.2 Onde o TJSC perdeu mais que os pares"))
    out.append(par("A figura compara, requisito a requisito, os pontos não obtidos pelo TJSC com a média de pontos não "
                   "obtidos pelos pares. Barras vermelhas indicam requisitos em que o TJSC perdeu mais que o grupo — os "
                   "pontos sensíveis próprios do tribunal; barras azuis, requisitos em que perdeu menos."))
    itens = []
    for rq in REQS26:
        v, media, perdap, nmax, n = linha_req(rq["codigo"])
        if v and perdap is not None:
            d = (v[1] - v[0]) - perdap
            if abs(d) >= 2:
                itens.append((f"{rq['referencia']} – {curto(rq['codigo'], 34)}", round(d, 1)))
    itens.sort(key=lambda x: -x[1])
    out.append(figura(graf_divergente(itens, "Pontos não obtidos pelo TJSC menos a média dos pares", "TJSC perdeu mais",
                                      "TJSC perdeu menos"),
                      "Figura 7 – Pontos não obtidos pelo TJSC menos a média dos pares, por requisito (2026).",
                      "Omitidos os requisitos com diferença menor que 2 pontos."))
    out.append(h(2, "s5-3", "5.3 Mapa de desempenho por requisito"))
    out.append(par("Percentual da pontuação máxima obtido por cada tribunal em cada requisito em 2026. Os tribunais estão "
                   "na ordem da classificação; a coluna do TJSC está destacada."))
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
    out.append(tabela(cab, linhas, classe="heat", larguras=["37%"] + ["7%"] * 9, num_cols=tuple(range(1, 10))))
    out.append(par("<span class='muted'>Escala: tons mais escuros indicam percentuais maiores da pontuação máxima.</span>"))
    out.append(h(2, "s5-4", "5.4 Pontos sensíveis próprios e dificuldades comuns"))
    proprios, comuns = [], []
    for rq in REQS26:
        v, media, perdap, nmax, n = linha_req(rq["codigo"])
        if not v or v[1] - v[0] < 0.001:
            continue
        linha = [ref(rq["codigo"]), e(rq["titulo"]), f"{fpt(v[0])}/{fpt(v[1])}", fp(media, 0), f"{nmax} de {n}"]
        (proprios if nmax >= 5 else comuns).append(linha)
    out.append(par("<b>Pontos sensíveis próprios do TJSC</b> — requisitos em que o TJSC perdeu pontos e ao menos 5 dos "
                   "8 pares obtiveram a nota máxima. São as perdas mais difíceis de justificar e, em geral, as mais "
                   "fáceis de recuperar."))
    out.append(tabela(["Requisito", "Título", "TJSC", "Média pares", "Pares com nota máxima"], proprios,
                      larguras=["14%", "46%", "12%", "12%", "16%"], num_cols=(2, 3, 4)))
    out.append(par("<b>Dificuldades comuns ao grupo</b> — requisitos em que o TJSC perdeu pontos e a maioria dos pares "
                   "também. Nesses casos, recuperar pontos é uma oportunidade de diferenciação na categoria."))
    out.append(tabela(["Requisito", "Título", "TJSC", "Média pares", "Pares com nota máxima"], comuns,
                      larguras=["14%", "46%", "12%", "12%", "16%"], num_cols=(2, 3, 4)))
    return "".join(out)


def cap_matriz():
    out = [h(1, "s6", "6 Matriz de pontos sensíveis")]
    out.append(par(f"A matriz consolida as duas perspectivas no nível do item. Cada linha é um item em que o TJSC não "
                   f"obteve a pontuação máxima em 2026 ({len(T.PERDAS)} itens, {fpt(mx26 - pt26)} pontos). A coluna "
                   f"“Pares” indica o percentual médio dos pares no requisito; o pacote indica o selo para o qual a "
                   f"recuperação do item foi planejada (capítulo 9)."))
    out.append(h(2, "s6-1", "6.1 Quase acertos: perdas por margem mínima"))
    out.append(par(f"Em {len(QUASE)} itens o TJSC ficou muito perto da faixa seguinte. Juntos, eles valem "
                   f"<b>{f0(QUASE_PTS)} pontos</b> na faixa imediatamente superior — mais que a distância para o Ouro "
                   f"pelo limiar de 80% ({f0(limiar_pts(80) - pt26)} pontos)."))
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
                 + (f"O TJSC obteve a pontuação máxima em {len(anos_max)} de {len(hs)} edições com correspondente "
                    f"({', '.join(map(str, anos_max))}). " if len(hs) > 1 else "Requisito sem correspondente em edições anteriores. ")
                 + (e(T.REQ_MAX[c]) if c in T.REQ_MAX else "Recomendação: manter a rotina e a guarda das evidências.")
                 + "</p>")
    if g:
        out.append(f'<div class="card-corpo"><div class="card-graf">{g}<div class="gleg">% da pontuação máxima, por edição</div></div>'
                   f'<div class="card-txt">{corpo}</div></div></div>')
    else:
        nota = ("" if "sem correspondente" in corpo else '<p class="muted">Sem série histórica: requisito sem '
                'correspondente em edições anteriores com resultado do TJSC.</p>')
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


def cap_indicadores():
    out = [h(1, "s7", "7 Análise por indicador")]
    out.append(par("Cada requisito do Prêmio 2026 aplicável à Justiça Estadual é apresentado com o resultado do TJSC em "
                   "2026 e 2025, o desempenho médio dos pares, a pontuação prevista para 2027 e, quando há "
                   "correspondentes em edições anteriores, o histórico do TJSC desde 2020 em percentual da pontuação "
                   "máxima de cada edição. Nos requisitos com perda, a tabela detalha os itens, o valor apurado pelo CNJ e "
                   "o valor exigido, seguida da ação proposta para 2027 e do pacote de selo correspondente."))
    for i, (ec, nome, art) in enumerate(EIXOS, 1):
        a = eixo_tot[(ANO, TRIB, nome)]
        out.append(h(2, f"s7-{i}", f"7.{i} {nome} ({art})", "" if i == 1 else "nova-pag"))
        out.append(par(f"TJSC: {fpt(a[0])} de {fpt(a[1])} pontos ({fp(100 * a[0] / a[1], 1)}); "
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
    out = [h(1, "s9", "9 Recomendações para o Prêmio 2027")]
    out.append(par("O Prêmio 2027 (Portaria CNJ 471/2025, Anexos V a VIII, acrescidos pela Portaria 554/2026) mantém a "
                   "estrutura de 2026 — 2.405 pontos na Justiça Estadual — e as mesmas regras de selo por porte. Por isso, "
                   "os pontos não obtidos em 2026 são, quase todos, recuperáveis em 2027. A primeira recomendação é o "
                   "modelo de acompanhamento do ciclo (9.2), que sustenta as demais; as ações estão organizadas em três "
                   "pacotes cumulativos, em que cada selo pressupõe o anterior (9.3 a 9.5)."))
    out.append(h(2, "s9-1", "9.1 Metas de pontuação"))
    linhas = []
    mx27 = P27["totais"]["estadual"]["total"]
    for s, perc, folga in (("Prata", 75, 78), ("Ouro", 80, 82), ("Diamante", 85, 87)):
        f = FX.get((PROX, s)) or FX[(ANO, s)]
        linhas.append([tag_selo(s), f"acima de {perc}% ({f0(limiar_pts(perc, mx27))} pts)",
                       f"{f['colocacao']}ª colocação com {f0(num(f['piso']))}%", f"{folga}% ({f0(round(folga * mx27 / 100))} pts)",
                       f"+{f0(round(folga * mx27 / 100) - pt26)} pts"])
    out.append(tabela(["Selo", "Limiar 2027", "Via da colocação", "Meta com folga", "Acréscimo sobre 2026"], linhas,
                      larguras=["12%", "26%", "24%", "20%", "18%"]))
    out.append(par("A meta com folga acrescenta cerca de 2 p.p. ao limiar para absorver riscos: perdas em requisitos "
                   "hoje com nota máxima, mudanças de regra de 2027 e decisões da Comissão Avaliadora. A via da colocação "
                   "não é recomendada como estratégia: em 2026 o 5º colocado do médio porte teve 87,35% e o 2º, 90,40%."))
    out.append(figura(graf_escada(), "Figura 8 – Potencial acumulado dos pacotes de recomendação.",
                      "Percentuais sobre 2.400 pontos, mantidos os requisitos com nota máxima em 2026."))
    out.append(cap_acompanhamento())
    textos_pac = {
        "Prata": ("9.3 Selo Prata – recuperar o que depende só do tribunal",
                  "Itens de governabilidade alta, que não dependem de mudança de desempenho: evidências enviadas na "
                  "forma exigida, capacitações concluídas e ajustes técnicos pontuais. O pacote, sozinho, supera o "
                  "limiar da Prata com folga, e a Meta 8 de 2026 deve ser assegurada ainda em dezembro de 2026."),
        "Ouro": ("9.4 Selo Ouro – converter os quase acertos",
                 "Itens em que o TJSC ficou perto da faixa seguinte e itens de qualidade de dados com correção conhecida. "
                 "Para o Ouro com folga (82%), basta converter cerca de metade do potencial do pacote."),
        "Diamante": ("9.5 Selo Diamante – atacar as lacunas estruturais",
                     "Itens que exigem mudanças estruturais ou ganhos consistentes de desempenho. O Diamante com folga "
                     "(87%) exige, além dos pacotes Prata e Ouro integrais, cerca de metade deste pacote — horizonte "
                     "realista de dois ciclos (2027–2028), com início imediato."),
    }
    acc = pt26
    for i, s in enumerate(("Prata", "Ouro", "Diamante"), 3):
        tit, intro = textos_pac[s]
        acc += PAC[s]
        out.append(h(2, f"s9-{i}", tit))
        out.append(par(intro + f" Potencial: <b>{fpt(PAC[s])} pontos</b>; acumulado: {fpt(acc)} pontos "
                               f"({fp(100 * acc / mx26, 1)})."))
        linhas = []
        for p in T.PERDAS:
            if s in p["pac"]:
                linhas.append([item_ref(p), e(p["rotulo"]), e(T.ACAO_ITEM[(p["req"], p["item"])]), fpt(p["pac"][s]),
                               tag_gov(p["gov"])])
        out.append(tabela(["Item", "Descrição", "Ação", "Pts", "Govern."], linhas, classe="compacta",
                          larguras=["15%", "27%", "42%", "6%", "10%"], num_cols=(3,)))
    out.append(h(2, "s9-6", "9.6 Ações prioritárias por horizonte"))
    acoes = [
        ("Até 31/12/2026", [
            "Instituir o acompanhamento centralizado do ciclo 2027 nos moldes de 2025: pontos focais designados, "
            "diagnóstico e plano de ação por requisito e medição quinzenal configurada na plataforma (seção 9.2).",
            "Esforço concentrado nas Metas Nacionais 3 e 8 de 2026, que serão usadas no Prêmio 2027 [PRO.10.IV]; cada meta "
            "é tudo ou nada.",
            "Conferir o envio integral dos dados do Balanço da Sustentabilidade (ano-base 2026) pelo PLS-Jud [GOV.09.III].",
            "Designar, por requisito, um responsável pela evidência e um revisor independente (gestão do Prêmio).",
            "Primeiro report consolidado à Administração, com a pontuação esperada para 2027 e a distância para cada selo.",
        ]),
        ("1º trimestre de 2027", [
            "Montar os dossiês dos requisitos perdidos por forma: listagens de eliminação assinadas [GOV.09.VI], estrutura "
            "dos juizados de violência doméstica [GOV.09.XV], página dos contratos com reserva de vagas [GOV.09.XVI].",
            "Ofertar as capacitações pendentes: acessibilidade para magistrados(as) [GOV.09.XII], temáticas do Pena Justa "
            "nos cursos regulares [GOV.09.XXV], letramento racial (Iper) [GOV.09.XX] e IPopRuaJud [GOV.09.XXIII].",
            "Revisar a classificação das unidades de 2º grau no MPM [PRO.10.XI] e iniciar a força-tarefa de saneamento do "
            "DataJud com o fornecedor do SAJ [DAT.12.I, DAT.12.III].",
            "Ajustar a rotina de envio ao Codex (latência abaixo de 5 minutos) e a conciliação Codex × DataJud [DAT.12.VII].",
        ]),
        ("Até 30/6/2027 (data-base)", [
            "Plano de lotação para o 1º grau [GOV.09.I] e designações observando a paridade de gênero [GOV.09.X].",
            "Reduzir o tempo médio dos pendentes líquidos abaixo de 500 dias [PRO.10.II] e do júri abaixo de 1.000 dias "
            "[PRO.10.IX]; rotina semanal no SEEU para término de pena [PRO.10.XIII].",
            "Elevar a conciliação no 1º grau e nos juizados, que passam a valer 15 pontos cada [PRO.10.III].",
            "Integrar o SAJ às remessas digitais da PDPJ-Br [DAT.12.VI] e revisar a lista do Ranking da Transparência [TRA.11.I].",
        ]),
        ("Até 15/9/2027 e ciclo 2028", [
            "Quadro permanente de TIC em 70% do referencial (117 servidores(as)) até a data do iGov-TIC-JUD [DAT.12.V].",
            "Plano plurianual de redistribuição de FC/CJ para o 1º grau [GOV.09.I], política de conciliação em saúde e na "
            "execução fiscal [PRO.10.VII, PRO.10.III] e metas de sustentabilidade (IDS ≥ 70%) [GOV.09.III].",
        ]),
    ]
    for prazo, lista in acoes:
        out.append(f'<div class="horizonte"><div class="hz-prazo">{prazo}</div><ul>' +
                   "".join(f"<li>{linkar_refs(x)}</li>" for x in lista) + "</ul></div>")
    return "".join(out)


def cap_acompanhamento():
    A = T.ACOMPANHAMENTO
    a25 = ACOMP[ANT]
    mes = lambda d: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro",
                     "outubro", "novembro", "dezembro"][int(d[5:7]) - 1] + " de " + d[:4]
    out = [h(2, "s9-2", "9.2 Acompanhamento centralizado com medições quinzenais")]
    out.append(par(A["recomendacao"]))
    out.append(par(A["evidencia"].format(itens=a25["itens"], diagnosticos=a25["diagnosticos"], planos=a25["planos"],
                                         unidades=a25["unidades"], medicoes=f0(a25["medicoes"]),
                                         inicio=mes(a25["inicio"]), fim=mes(a25["fim"]))))
    linhas = []
    for ano in (ANT, ANO):
        r = ACOMP.get(ano, {})
        sl = SELO[(ano, TRIB)]
        linhas.append([f"{ano}", f0(r.get("itens", 0)), f0(r.get("diagnosticos", 0)), f0(r.get("planos", 0)),
                       f0(r.get("medicoes", 0)), fp(num(sl["percentual"])), sl["selo"] or "sem selo"])
    out.append(tabela(["Ciclo", "Itens acompanhados", "Com diagnóstico", "Com plano de ação", "Medições registradas",
                       "Resultado", "Selo"], linhas, classe="inteira", larguras=["10%", "16%", "15%", "16%", "17%", "13%", "13%"],
                      num_cols=(1, 2, 3, 4, 5)))
    out.append(par("<span class='muted'>Fonte: plataforma de acompanhamento do Prêmio (registros do TJSC) e fichas "
                   "oficiais do CNJ. Em 2025, os reports quinzenais foram consolidados em uma medição por mês.</span>"))
    out.append(par("<b>Como o modelo funciona</b>"))
    out.append(tabela(["Componente", "Funcionamento"], [[f"<b>{a}</b>", b] for a, b in A["componentes"]],
                      larguras=["24%", "76%"]))
    out.append(par("<b>Rotinas do ciclo</b>"))
    out.append('<ul class="lista">' + "".join(f"<li>{x}</li>" for x in A["rotinas"]) + "</ul>")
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
        return "[" + ", ".join(f'<a class="ref" href="#ap-{c}">{ROT[c][0]}</a>' for c in cods) + "]"
    return re.sub(r"\[((?:GOV|PRO|TRA|DAT)\.[0-9]{2}\.[IVXL]+(?:, *(?:GOV|PRO|TRA|DAT)\.[0-9]{2}\.[IVXL]+)*)\]", rep, e(t))


def apendice_a():
    out = [h(1, "ap-a", "Apêndice A – Requisitos e itens do Prêmio 2026 (Justiça Estadual)", "apendice")]
    out.append(par("Descrição dos requisitos e itens do Prêmio CNJ de Qualidade 2026 aplicáveis aos tribunais de justiça "
                   "(Portaria CNJ 471/2025, Anexos I a IV), com a pontuação da Justiça Estadual e a correspondência no "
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
            tot = sum((it["pontos"].get("estadual") or 0) for it in rq["itens"])
            out.append(f'<div class="ap" id="ap-{c}">')
            out.append(f'<h4>{ROT[c][0]}. {e(rq["referencia"])} – {e(rq["titulo"])}</h4>')
            meta = [f"Código: {c}", f"Pontuação (Justiça Estadual): {tot}", f"Normas: {e(rq.get('normas') or '–')}"]
            if rq27:
                meta.append(f"2027: {rq27['codigo']} ({pts27(rq27)} pts)")
            meta.append(f'Análise: <a href="#r-{c}">{ROT[c][1]}</a>')
            out.append('<div class="ap-meta">' + " · ".join(meta) + "</div>")
            linhas = []
            for it in rq["itens"]:
                pe = it["pontos"].get("estadual")
                if not pe:
                    continue
                i27 = IT27_DE.get(it["codigo"])
                obs27 = ""
                if i27:
                    p27 = i27["pontos"].get("estadual")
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
    out = [h(1, "ap-b", "Apêndice B – Resultado do TJSC em 2026 por linha da ficha", "apendice")]
    out.append(par("Cada linha da ficha avaliativa oficial do TJSC em 2026, com a pontuação obtida e o número de pares de "
                   "médio porte que obtiveram a pontuação máxima na mesma linha."))
    linhas = []
    vistos = set()
    for r in rows:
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
                       e(r["d"][:80]), f"{fpt(pt)} / {fpt(mx)}", f"{nmax} de 8",
                       "" if pt >= mx else '<span class="perda">perda</span>'])
    out.append(tabela(["Linha da ficha", "Descrição", "TJSC", "Pares com máximo", ""], linhas, classe="compacta",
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
        "<b>Grupo de comparação.</b> Os nove tribunais de justiça de médio porte de 2026 (Justiça em Números 2026). Nos "
        "gráficos históricos, a média dos pares é calculada sempre sobre os mesmos oito tribunais, inclusive nas "
        "edições anteriores à divisão por porte.",
        "<b>Perdas por item.</b> O desdobramento das perdas por item usa os comentários das fichas, que informam o valor "
        "apurado e a faixa de cada item. A soma das perdas por requisito confere com a ficha.",
        "<b>Decomposição 2025→2026.</b> Para cada requisito de 2026 com correspondente em 2025, a variação dos pontos não "
        "obtidos foi atribuída à causa dominante, com divisão por item quando houve mais de uma (por exemplo, no DataJud: "
        "itens novos e piora de itens existentes). Requisitos novos entram com a perda integral.",
        "<b>Pacotes de recomendação.</b> A recuperação de cada item foi atribuída a um pacote de selo pela governabilidade "
        "e pelo prazo. O potencial é calculado com os pesos de 2026; as diferenças de peso em 2027 estão indicadas. A "
        "simulação supõe a manutenção dos requisitos com nota máxima em 2026.",
        "<b>Reprodutibilidade.</b> O relatório é gerado por <code>scripts/extrair-dados-relatorio.py</code> e "
        "<code>scripts/gerar-relatorio-premio.py</code>; o conteúdo analítico está em "
        "<code>scripts/relatorio_tjsc_2026_textos.py</code>.",
    ]
    out.append('<ul class="lista">' + "".join(f"<li>{x}</li>" for x in itens) + "</ul>")
    return "".join(out)


CSS = """
@page { size: A4; margin: 18mm 17mm 18mm 17mm;
  @bottom-left { content: "Prêmio CNJ de Qualidade 2026 · Resultados do TJSC"; font: 7.5pt Inter, sans-serif; color: #8a8a8a; }
  @bottom-right { content: counter(page); font: 8pt Inter, sans-serif; color: #5c5c5c; } }
@page capa { margin: 0; background: #c8102e; @bottom-left { content: none; } @bottom-right { content: none; } }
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
/* capa: faixas da bandeira de Santa Catarina */
.capa { page: capa; height: 297mm; width: 210mm; display: flex; flex-direction: column; background: #c8102e; color: #fff;
  overflow: hidden; }
.capa-faixa { flex: none; }
.capa-alto { height: 94mm; background: #c8102e; padding: 17mm 20mm 0; }
.capa-arte { height: 138mm; background: #fff center / auto 94% no-repeat; }
.capa-baixo { height: 65mm; background: #c8102e; padding: 9mm 20mm 0; display: flex; flex-direction: column;
  justify-content: space-between; padding-bottom: 9mm; }
.capa-topo { font-size: 9pt; letter-spacing: .04em; color: #fde3e6; text-transform: uppercase; margin-bottom: 9mm; }
.capa-sobre { font-size: 12.5pt; color: #ffd6db; font-weight: 500; margin-bottom: 4pt; }
.capa-titulo { font-family: 'Inter Display', Inter, sans-serif; font-weight: 700; font-size: 29pt; color: #fff; margin: 0 0 9pt;
  line-height: 1.1; max-width: 168mm; }
.capa-sub { font-size: 10.4pt; color: #fff3f4; max-width: 160mm; text-align: left; line-height: 1.45; margin: 0; }
.capa-numeros { display: flex; gap: 10mm; }
.capa-numeros div { font-size: 9pt; color: #fff3f4; border-left: 2px solid #ffffff; padding-left: 4mm; }
.capa-numeros span { display: block; font-size: 19pt; color: #fff; font-weight: 700; margin-bottom: 2pt; }
.capa-rodape { font-size: 8.3pt; color: #fde3e6; border-top: 1px solid rgba(255,255,255,.5); padding-top: 3.5mm; }
.capa-credito { font-size: 6.8pt; color: #ffd0d6; }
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
  .capa { margin: 0 -4mm 8mm; height: auto; }
  .capa-alto, .capa-baixo { height: auto; padding: 10mm 6mm; }
  .capa-arte { height: 300px; }
  .capa-titulo { font-size: 24pt; }
  .capa-numeros { flex-wrap: wrap; gap: 5mm; }
  .tiles, .tiles.t3, .duas, .card-corpo, .horizonte { grid-template-columns: minmax(0, 1fr); }
  table { font-size: 7.4pt; }
}
"""


def montar(pg=None, web=False):
    TOC.clear()
    corpo = [capa(), sumario(), cap_introducao(), cap_sintese(), cap_contexto(), cap_perspectiva1(),
             cap_perspectiva2(), cap_matriz(), cap_indicadores(), cap_conclusao(), cap_recomendacoes(),
             cap_referencias(), apendice_a(), apendice_b(), apendice_c()]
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
                 'gráficos e apêndice, sobre os resultados do TJSC no Prêmio CNJ de Qualidade 2026: por que o selo não '
                 'foi obtido, comparação com 2025 e com os tribunais de médio porte, e recomendações para os selos '
                 'Prata, Ouro e Diamante em 2027.">'
                 '<link rel="preconnect" href="https://fonts.googleapis.com">'
                 '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" '
                 'rel="stylesheet">')
    return (f'<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">'
            f"<title>Prêmio CNJ de Qualidade 2026 – Resultados do TJSC</title>{extra}"
            f'<meta name="viewport" content="width=device-width, initial-scale=1"><style>{CSS}</style></head>'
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


def main():
    SAIDA.mkdir(parents=True, exist_ok=True)
    arq_html = SAIDA / "relatorio-premio-2026-tjsc.html"
    arq_pdf = SAIDA / "relatorio-premio-2026-tjsc.pdf"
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
