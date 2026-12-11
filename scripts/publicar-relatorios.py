#!/usr/bin/env python3
"""Publica os relatórios gerados (docs/relatorios/premio-<ano>/<SIGLA>/) no Supabase, para o botão "Baixar relatório".

Uso (Mac/Linux):
    export SUPABASE_URL=https://<ref>.supabase.co
    export SUPABASE_SERVICE_ROLE_KEY=<chave secreta>
    python3 scripts/publicar-relatorios.py 2026 [SIGLA ...]

Uso (Windows, PowerShell):
    $env:SUPABASE_URL = "https://<ref>.supabase.co"
    $env:SUPABASE_SERVICE_ROLE_KEY = "<chave secreta>"
    python scripts\\publicar-relatorios.py 2026 [SIGLA ...]

Sobe o PDF e o HTML de cada tribunal para o bucket privado "relatorios" (caminho <certame_id>/<SIGLA>.pdf) e grava a
linha em relatorios_premio (migração 041). Sem siglas, publica todos os relatórios gerados para o ano; rodar de novo
substitui os arquivos. Aceita a chave service_role (JWT, "eyJ...") ou a chave secreta nova ("sb_secret_..."). A chave
ignora a RLS: use só no seu computador, nunca a grave em arquivo do repositório nem no front-end.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from pypdf import PdfReader
except ImportError:
    sys.exit("Falta a biblioteca pypdf. Instale com:  pip install pypdf   (ou  python -m pip install pypdf)")

RAIZ = Path(__file__).resolve().parent.parent


class ErroApi(Exception):
    pass


def chamada(metodo, url, chave, corpo=None, tipo="application/json", extra=None):
    req = urllib.request.Request(url, data=corpo, method=metodo)
    req.add_header("apikey", chave)
    if chave.startswith("eyJ"):            # chave service_role (JWT); a chave secreta nova vai só no cabeçalho apikey
        req.add_header("Authorization", f"Bearer {chave}")
    req.add_header("Content-Type", tipo)
    for k, v in (extra or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            dado = r.read()
            return json.loads(dado) if dado and r.headers.get_content_type() == "application/json" else dado
    except urllib.error.HTTPError as e:
        detalhe = e.read().decode("utf-8", "replace")[:300]
        raise ErroApi(f"HTTP {e.code} em {metodo} {url.split('.co', 1)[-1][:60]}: {detalhe}") from None
    except urllib.error.URLError as e:
        raise ErroApi(f"sem conexão com {url.split('/')[2]}: {e.reason}") from None


def main():
    ano = int(sys.argv[1]) if len(sys.argv) > 1 else 2026
    siglas = [s.upper() for s in sys.argv[2:]]
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    chave = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url.startswith("https://") or not chave:
        sys.exit("Defina SUPABASE_URL (https://<ref>.supabase.co) e SUPABASE_SERVICE_ROLE_KEY antes de rodar "
                 "(veja as instruções no início deste arquivo).")
    try:
        certames = chamada("GET", f"{url}/rest/v1/certames?ano=eq.{ano}&select=id", chave)
        tribunais = {t["sigla"]: t["id"] for t in chamada("GET", f"{url}/rest/v1/tribunais?select=id,sigla", chave)}
        chamada("GET", f"{url}/rest/v1/relatorios_premio?select=tribunal_id&limit=1", chave)
    except ErroApi as e:
        sys.exit(f"Não foi possível acessar o banco: {e}\n"
                 "Confira a URL do projeto, se a chave é a secreta (service_role) e se a migração 041 foi aplicada.")
    if not certames:
        sys.exit(f"Não há certame de {ano} no banco.")
    certame = certames[0]["id"]
    base = RAIZ / "docs/relatorios" / f"premio-{ano}"
    if not base.is_dir():
        sys.exit(f"Pasta {base} não encontrada: rode o script na pasta do repositório, no branch com os relatórios.")
    pastas = [p for p in sorted(base.iterdir()) if p.is_dir() and p.name in tribunais and (not siglas or p.name in siglas)]
    if siglas and len(pastas) < len(siglas):
        print("Aviso: sem relatório para", ", ".join(sorted(set(siglas) - {p.name for p in pastas})))
    ok, falhas = 0, []
    for k, pasta in enumerate(pastas, 1):
        sigla = pasta.name
        pdf = pasta / f"relatorio-premio-{ano}-{sigla.lower()}.pdf"
        html = pasta / f"relatorio-premio-{ano}-{sigla.lower()}.html"
        if not pdf.exists():
            continue
        try:
            caminhos = {}
            for arq, tipo in ((pdf, "application/pdf"), (html, "text/html; charset=utf-8")):
                if arq.exists():
                    destino = f"{certame}/{sigla}{arq.suffix}"
                    chamada("POST", f"{url}/storage/v1/object/relatorios/{urllib.parse.quote(destino)}", chave,
                            arq.read_bytes(), tipo, {"x-upsert": "true"})
                    caminhos[arq.suffix] = destino
            linha = {"certame_id": certame, "tribunal_id": tribunais[sigla], "arquivo_pdf": caminhos[".pdf"],
                     "arquivo_html": caminhos.get(".html"), "paginas": len(PdfReader(str(pdf)).pages)}
            chamada("POST", f"{url}/rest/v1/relatorios_premio?on_conflict=certame_id,tribunal_id", chave,
                    json.dumps(linha).encode(), extra={"Prefer": "resolution=merge-duplicates,return=minimal"})
            ok += 1
            print(f"[{k}/{len(pastas)}] {sigla}: publicado ({linha['paginas']} páginas)")
        except ErroApi as e:
            falhas.append(sigla)
            print(f"[{k}/{len(pastas)}] {sigla}: FALHOU — {e}")
    print(f"\n{ok} relatório(s) publicado(s)" + (f"; falharam: {', '.join(falhas)} (rode de novo só com essas siglas)"
                                                 if falhas else "."))
    sys.exit(1 if falhas else 0)


if __name__ == "__main__":
    main()
