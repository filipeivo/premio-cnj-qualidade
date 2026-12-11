#!/usr/bin/env python3
"""Publica os relatórios gerados (docs/relatorios/premio-<ano>/<SIGLA>/) no Supabase, para o botão "Gerar relatório".

Uso:
    SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=... \\
        python3 scripts/publicar-relatorios.py 2026 [SIGLA ...]

Sobe o PDF e o HTML de cada tribunal para o bucket privado "relatorios" (caminho <certame_id>/<SIGLA>.pdf) e grava a
linha em relatorios_premio (migração 039). Sem siglas, publica todos os relatórios gerados para o ano. A chave de
serviço ignora a RLS: rode só em ambiente confiável e nunca a coloque no front-end.
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from pypdf import PdfReader

RAIZ = Path(__file__).resolve().parent.parent


def chamada(metodo, url, chave, corpo=None, tipo="application/json", extra=None):
    req = urllib.request.Request(url, data=corpo, method=metodo)
    req.add_header("Authorization", f"Bearer {chave}")
    req.add_header("apikey", chave)
    req.add_header("Content-Type", tipo)
    for k, v in (extra or {}).items():
        req.add_header(k, v)
    with urllib.request.urlopen(req) as r:
        dado = r.read()
        return json.loads(dado) if dado and r.headers.get_content_type() == "application/json" else dado


def main():
    ano = int(sys.argv[1]) if len(sys.argv) > 1 else 2026
    siglas = [s.upper() for s in sys.argv[2:]]
    url, chave = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    certame = chamada("GET", f"{url}/rest/v1/certames?ano=eq.{ano}&select=id", chave)[0]["id"]
    tribunais = {t["sigla"]: t["id"] for t in chamada("GET", f"{url}/rest/v1/tribunais?select=id,sigla", chave)}
    base = RAIZ / "docs/relatorios" / f"premio-{ano}"
    pastas = [p for p in sorted(base.iterdir()) if p.is_dir() and p.name in tribunais and (not siglas or p.name in siglas)]
    for pasta in pastas:
        sigla = pasta.name
        pdf = pasta / f"relatorio-premio-{ano}-{sigla.lower()}.pdf"
        html = pasta / f"relatorio-premio-{ano}-{sigla.lower()}.html"
        if not pdf.exists():
            continue
        caminhos = {}
        for arq, tipo in ((pdf, "application/pdf"), (html, "text/html; charset=utf-8")):
            if arq.exists():
                destino = f"{certame}/{sigla}{arq.suffix}"
                chamada("POST", f"{url}/storage/v1/object/relatorios/{urllib.parse.quote(destino)}", chave,
                        arq.read_bytes(), tipo, {"x-upsert": "true"})
                caminhos[arq.suffix] = destino
        linha = {"certame_id": certame, "tribunal_id": tribunais[sigla], "arquivo_pdf": caminhos[".pdf"],
                 "arquivo_html": caminhos.get(".html"), "paginas": len(PdfReader(str(pdf)).pages)}
        chamada("POST", f"{url}/rest/v1/relatorios_premio", chave, json.dumps(linha).encode(),
                extra={"Prefer": "resolution=merge-duplicates,return=minimal"})
        print(f"{sigla}: publicado ({linha['paginas']} páginas)")


if __name__ == "__main__":
    main()
