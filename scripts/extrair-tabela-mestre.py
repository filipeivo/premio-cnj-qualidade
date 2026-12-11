#!/usr/bin/env python3
"""Extrai a aba TABELA_MESTRE da PLANILHA_MESTRE do tribunal para o relatório do Prêmio.

Uso:
    python3 scripts/extrair-tabela-mestre.py <PLANILHA_MESTRE.xlsx> --tribunal TJSC [--ano 2025]

Lê, item a item, a unidade responsável, os stakeholders, a expectativa inicial, as medições
quinzenais (pontos registrados e expectativa de pontos na data-base) e o resultado apurado pelo
CNJ (coluna RESULTADO, da aba "TABELA_MESTRE (2)" quando existir). Grava
supabase/data/acompanhamentos/<SIGLA>/tabela_mestre_<ano>.json, fora do controle de versão
(dados internos do tribunal). Os textos dos reports não são copiados: só se conta quantas
medições tiveram report.
"""
import argparse
import collections
import json
import re
from pathlib import Path

import openpyxl

RAIZ = Path(__file__).resolve().parent.parent
EIXO_ART = {"09": "GOV", "10": "PRO", "11": "TRA", "12": "DAT"}


def num(v):
    if v is None:
        return None
    s = str(v).strip().replace(",", ".")
    if s in ("", "-", "—"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def cab(c):
    return re.sub(r"\s+", " ", str(c or "")).strip()


def linhas(ws):
    r = list(ws.iter_rows(values_only=True))
    h = [cab(x) for x in r[0]]
    return h, [x for x in r[1:] if x and x[0]]


def separar(txt):
    if not txt:
        return []
    partes = re.split(r"[;,/]| e ", str(txt))
    return [p.strip() for p in partes if p and p.strip() and p.strip() not in ("-", "—")]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("planilha")
    ap.add_argument("--tribunal", required=True)
    ap.add_argument("--ano", type=int, default=2025)
    a = ap.parse_args()

    wb = openpyxl.load_workbook(a.planilha, read_only=True, data_only=True)
    h, rows = linhas(wb["TABELA_MESTRE"])
    ix = {k: i for i, k in enumerate(h)}
    resultado = {}
    if "TABELA_MESTRE (2)" in wb.sheetnames:
        h2, rows2 = linhas(wb["TABELA_MESTRE (2)"])
        j = {k: i for i, k in enumerate(h2)}
        if "RESULTADO" in j:
            resultado = {r[0]: num(r[j["RESULTADO"]]) for r in rows2}

    # medições: "PONTOS EM dd/mm/aaaa", seguida da expectativa e do report
    med = []
    for i, k in enumerate(h):
        m = re.match(r"PONTOS EM (\d{2})/(\d{2})/(\d{4})", k)
        if m:
            med.append((f"{m.group(3)}-{m.group(2)}-{m.group(1)}", i))

    # grafia das unidades: a mais frequente, sem diferenciar maiúsculas
    cont = collections.Counter(cab(r[ix["Unidade Resp (revisada)"]]) for r in rows)
    grafia = {}
    for u, _ in cont.most_common():
        grafia.setdefault(u.upper(), u)

    itens = []
    for r in rows:
        art = re.sub(r"\D", "", str(r[ix["Art"]] or "")).zfill(2)
        inciso = cab(r[ix["Inciso"]]).upper()
        unid = grafia.get(cab(r[ix["Unidade Resp (revisada)"]]).upper(), "") or "sem unidade"
        stk = [s for s in separar(r[ix["Stakeholders (E)"]] or r[ix["Stakeholders Formatado"]])
               if s.upper() != unid.upper()]
        medicoes = []
        for data, i in med:
            medicoes.append({"data": data, "pontos": num(r[i]), "expectativa": num(r[i + 1]),
                             "report": bool(cab(r[i + 2])) and cab(r[i + 2]) not in ("-", "—")})
        itens.append({
            "id": r[0], "eixo": cab(r[ix["Eixo"]]), "requisito": f"{a.ano}.{EIXO_ART.get(art, '?')}.{art}.{inciso}",
            "item": cab(r[ix["Item"]]).lower(), "apelido": cab(r[ix["APELIDO"]]),
            "maximo": num(r[ix["Pontuação 2025"]]) or 0.0,
            "unidade": unid, "stakeholders": stk,
            "pontos_inicio": num(r[ix["Pontuação Atual 2025 (A)"]]),
            "expectativa_inicio": num(r[ix["Expectativa Final 2025 (B)"]]),
            "medicoes": medicoes,
            "resultado": resultado.get(r[0]),
        })
    destino = RAIZ / "supabase" / "data" / "acompanhamentos" / a.tribunal / f"tabela_mestre_{a.ano}.json"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps({"tribunal": a.tribunal, "ano": a.ano, "medicoes": [d for d, _ in med],
                                   "itens": itens}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(itens)} itens, {len(med)} medições, {len(grafia)} unidades -> {destino.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
