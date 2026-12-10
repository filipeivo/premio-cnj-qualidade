#!/usr/bin/env python3
"""Extrai do banco os dados usados pelo relatório de resultados do Prêmio (scripts/gerar-relatorio-premio.py).

Uso:
    python3 scripts/extrair-dados-relatorio.py [ANO_INICIAL] [ANO_FINAL]   (padrão: 2020 2026)

Lê pela API de gestão do Supabase (POST /v1/projects/<ref>/database/query, somente leitura).
Variáveis: SUPABASE_PROJECT_REF (padrão: o projeto do Prêmio) e SUPABASE_ACCESS_TOKEN
(opcional quando um proxy autenticado injeta a credencial).

Grava JSON Lines em supabase/data/resultados_oficiais/relatorio/ — fora do controle de versão,
como os demais resultados oficiais (dados de terceiros; ver .gitignore).
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "supabase/data/resultados_oficiais/relatorio"
REF = os.environ.get("SUPABASE_PROJECT_REF", "jscakgmkobijagaxqhis")
URL = f"https://api.supabase.com/v1/projects/{REF}/database/query"


def consultar(sql: str) -> list:
    corpo = json.dumps({"query": sql, "read_only": True}).encode()
    cmd = ["curl", "-s", "-w", "\n%{http_code}", "-X", "POST", URL,
           "-H", "Content-Type: application/json", "--data-binary", "@-"]
    token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if token:
        cmd += ["-H", f"Authorization: Bearer {token}"]
    for tentativa in range(6):
        r = subprocess.run(cmd, input=corpo, capture_output=True)
        texto, codigo = r.stdout.decode().rsplit("\n", 1)
        if codigo.startswith("2"):
            return json.loads(texto)
        sys.stderr.write(f"HTTP {codigo} (tentativa {tentativa + 1}): {texto[:200]}\n")
        time.sleep(3 * (tentativa + 1))
    raise SystemExit("Consulta falhou: " + sql[:120])


def main() -> None:
    a0 = int(sys.argv[1]) if len(sys.argv) > 1 else 2020
    a1 = int(sys.argv[2]) if len(sys.argv) > 2 else 2026
    consultas = {
        # estrutura de cada edição, com o vínculo histórico (serie) entre requisitos
        "requisitos": f"""
            select c.ano, r.codigo, r.serie, r.codigo_anterior, r.referencia, r.titulo, e.nome eixo,
                   r.teto, r.tribunais_texto
              from requisitos r join certames c on c.id = r.certame_id left join eixos e on e.id = r.eixo_id
             where c.ano between {a0} and {a1 + 1}
             order by c.ano, r.ordem""",
        # linhas das fichas de todos os Tribunais de Justiça (comentário completo só do TJSC e da última edição)
        "resultados_estadual": f"""
            select c.ano, t.sigla, r.codigo req, ro.inciso, ro.alinea, ro.tipo, ro.ordem,
                   ro.pontuacao_maxima mx, ro.pontuacao pt, ro.descricao d,
                   case when t.sigla = 'TJSC' or c.ano = {a1} then ro.comentario end com
              from resultados_oficiais ro
              join certames c on c.id = ro.certame_id
              join tribunais t on t.id = ro.tribunal_id
              left join requisitos r on r.id = ro.requisito_id
             where t.ramo = 'estadual' and c.ano between {a0} and {a1}
             order by c.ano, t.sigla, ro.ordem""",
        # desdobramento das linhas do TJSC por item
        "itens_tjsc": f"""
            select c.ano, ro.ordem, r.codigo req, ro.alinea, cr.codigo item, cr.serie item_serie,
                   cr.codigo_anterior item_ant, cr.apelido, cr.titulo item_titulo,
                   roi.pontuacao pt, roi.pontuacao_maxima mx, roi.origem
              from resultados_oficiais_itens roi
              join resultados_oficiais ro on ro.id = roi.resultado_id
              join certames c on c.id = ro.certame_id
              join tribunais t on t.id = ro.tribunal_id
              join criterios cr on cr.id = roi.criterio_id
              left join requisitos r on r.id = ro.requisito_id
             where t.sigla = 'TJSC' and c.ano between {a0} and {a1}
             order by c.ano, ro.ordem, cr.ordem""",
        # selo concedido, colocação e porte de cada Tribunal de Justiça
        "selos": f"""
            select c.ano, t.sigla, tp.porte, s.nome selo, sc.percentual, sc.colocacao, sc.concorrentes,
                   sc.categoria, sc.regra
              from selos_concedidos sc
              join certames c on c.id = sc.certame_id
              join tribunais t on t.id = sc.tribunal_id
              left join selos s on s.id = sc.selo_id
              left join tribunal_portes tp on tp.certame_id = sc.certame_id and tp.tribunal_id = sc.tribunal_id
             where t.ramo = 'estadual' and c.ano between {a0} and {a1}
             order by c.ano, tp.porte, sc.colocacao""",
        # faixas dos selos (Justiça Estadual)
        "selo_faixas": f"""
            select c.ano, s.nome selo, s.ordem, sf.porte, sf.acima_de, sf.colocacao, sf.piso, sf.dispositivo, sf.escopo
              from selo_faixas sf join selos s on s.id = sf.selo_id join certames c on c.id = s.certame_id
             where c.ano between {a0} and {a1 + 1} and sf.ramo = 'estadual'
             order by c.ano, sf.porte, s.ordem""",
        # acompanhamento interno registrado na plataforma (diagnóstico, plano de ação e medições) por edição
        "acompanhamento": f"""
            with a as (
              select c.ano, count(*) itens, count(a.diagnostico) diagnosticos, count(a.plano_acao) planos,
                     count(distinct a.unidade_criterio_id) unidades
                from acompanhamentos a join criterios cr on cr.id = a.criterio_id
                join certames c on c.id = cr.certame_id join tribunais t on t.id = a.tribunal_id
               where t.sigla = 'TJSC' group by c.ano),
            m as (
              select c.ano, count(*) medicoes, count(distinct m.criterio_id) itens_medidos,
                     min(m.competencia) inicio, max(m.competencia) fim
                from medicoes m join criterios cr on cr.id = m.criterio_id
                join certames c on c.id = cr.certame_id join tribunais t on t.id = m.tribunal_id
               where t.sigla = 'TJSC' group by c.ano)
            select a.*, coalesce(m.medicoes, 0) medicoes, coalesce(m.itens_medidos, 0) itens_medidos, m.inicio, m.fim
              from a left join m using (ano)
             where a.ano between {a0} and {a1 + 1} order by a.ano""",
        # totais por eixo
        "totais_eixo": f"""
            select ano, sigla, eixo, eixo_ordem, pontuacao_maxima mx, pontuacao pt, percentual
              from vw_resultados_oficiais_totais
             where ramo = 'estadual' and ano between {a0} and {a1}
             order by ano, sigla, eixo_ordem""",
    }
    SAIDA.mkdir(parents=True, exist_ok=True)
    for nome, sql in consultas.items():
        linhas = consultar(sql)
        with open(SAIDA / f"{nome}.jsonl", "w", encoding="utf-8") as f:
            for linha in linhas:
                f.write(json.dumps(linha, ensure_ascii=False) + "\n")
        print(f"{nome}: {len(linhas)} linhas")


if __name__ == "__main__":
    main()
