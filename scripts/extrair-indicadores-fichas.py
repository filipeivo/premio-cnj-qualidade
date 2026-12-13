#!/usr/bin/env python3
"""Extrai das fichas avaliativas do CNJ (resultados_oficiais.comentario) o valor do indicador de cada item, por tribunal e edição.

Uso:
    python3 scripts/extrair-indicadores-fichas.py            # lê o banco, gera os arquivos e o relatório
    python3 scripts/extrair-indicadores-fichas.py --aplicar  # idem e grava no banco (tabela resultados_indicadores, 045)

Lê pela API de gestão do Supabase (POST /v1/projects/<ref>/database/query), como scripts/extrair-dados-relatorio.py.
Variáveis: SUPABASE_PROJECT_REF (padrão: o projeto do Prêmio) e SUPABASE_ACCESS_TOKEN (opcional com proxy autenticado).

Quais itens: os das edições já apuradas (com ficha) que estão na cadeia histórica (codigo_anterior) de um item da edição
mais recente cujo indicador é por faixas (criterio_indicadores, 025/026). O valor é procurado só no trecho do comentário
que trata do item (linhas que cobrem vários itens são cortadas pelos marcadores "a)", "b.1)", "Meta 3" etc.).

Como o valor é achado:
  * padrão geral: o primeiro número com a unidade do indicador (%, dias, minutos) que não seja limiar da regra
    ("valor superior a 98%", "entre 501 e 700 dias", "abaixo de 30%"…); se a unidade do ano for outra (o item mudou de
    % para dias entre edições), tenta as demais;
  * regras próprias (ESPECIAL): iGovTIC-JUD (índice sem %), Ranking da Transparência em pontos (2021), PIDs por nível,
    IRDR + IAC julgados, e três valores calculados das contagens publicadas na ficha (inspeções ÷ estabelecimentos×6 ou ×12
    em 2021; citações no Domicílio ÷ casos novos em 2025) — esses ficam com metodo = 'calculado'.

Conferência (coerente): dentro de cada item, edição e ramo, a ordem dos valores tem de acompanhar a ordem dos pontos do
item (sentido escolhido pelos próprios dados: o que gera menos contradições). Linha que contradiz ao menos 20% das demais
(mínimo 2) fica coerente = false; sem pontuação do item para comparar, coerente = null. Fase 'preliminar' quando a ficha
tem "[Comentário após a fase de recurso]" e o valor veio da parte preliminar (a pontuação final pode refletir o recurso).

Saída (fora do controle de versão, como os demais resultados oficiais):
  supabase/data/resultados_oficiais/indicadores/indicadores_fichas.jsonl e indicadores_fichas.sql
Relatório versionado só com a cobertura (sem valores): docs/indicadores-fichas.md
"""
import collections
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "supabase/data/resultados_oficiais/indicadores"
RELATORIO = RAIZ / "docs/indicadores-fichas.md"
REF = os.environ.get("SUPABASE_PROJECT_REF", "jscakgmkobijagaxqhis")
URL = f"https://api.supabase.com/v1/projects/{REF}/database/query"


def consultar(sql: str, ler: bool = True) -> list:
    corpo = json.dumps({"query": sql, "read_only": ler}).encode()
    cmd = ["curl", "-s", "-w", "\n%{http_code}", "-X", "POST", URL,
           "-H", "Content-Type: application/json", "--data-binary", "@-"]
    token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if token:
        cmd += ["-H", f"Authorization: Bearer {token}"]
    for tentativa in range(6):
        r = subprocess.run(cmd, input=corpo, capture_output=True)
        texto, codigo = r.stdout.decode().rsplit("\n", 1)
        if codigo.startswith("2"):
            return json.loads(texto) if texto.strip() else []
        sys.stderr.write(f"HTTP {codigo} (tentativa {tentativa + 1}): {texto[:300]}\n")
        time.sleep(3 * (tentativa + 1))
    raise SystemExit("Consulta falhou: " + sql[:120])


# ---------------------------------------------------------------- números e limiares
NUM = r"(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[,.]\d+)?)"
UNIDADES = {"%": r"\s?%", "dias": r"\s?dias", "minutos": r"\s?min(?:utos)?"}
# texto imediatamente antes de um número que faz dele um limiar da regra, não o valor apurado
LIMIAR = re.compile(
    r"(valor(?:es)?\s+(?:superior|inferior|menor|maior|igual|entre|acima|abaixo|até|de\s+até|não\s+superior|maior\s+ou|menor\s+ou)"
    r"|(?:superior|inferior|menor|maior)\s+(?:ou\s+igual\s+)?(?:a|que|de)\s*$"
    r"|igual\s+ou\s+(?:superior|inferior|maior|menor)\s+(?:a|que)\s*$"
    r"|entre\s*$|\be\s*$|acima\s+de\s*$|abaixo\s+de\s*$|mínimo\s+de\s*$|m[ií]nim[oa]\s*$|ao\s+menos\s*$|pelo\s+menos\s*$"
    r"|limite\s+de\s*$|meta\s+(?:de\s+)?$|até\s*$|≥\s*$|≤\s*$|[<>]=?\s*$|faixa\s+de\s*$|de\s+no\s+m[aá]ximo\s*$|máximo\s+de\s*$)",
    re.I)
# número que abre ou fecha um intervalo: "95% a 99,9%", "80% e 89,9%", "501 e 700 dias", "acima de 100%"
INTERVALO_INI = re.compile(r"\s*(?:a|e|até)\s+" + NUM + r"\s?(?:%|dias|min)")
INTERVALO_FIM = re.compile(r"(?:\d\s?(?:%|dias)?\s*(?:a|e|até)\s*$|entre\s+(?:de\s+)?$|acima\s+de\s*$|abaixo\s+de\s*$)", re.I)
RECURSO = "após a fase de recurso"


def limiar(txt: str, m) -> bool:
    """o número de m é limiar da regra ou extremo de uma faixa ("de 95% a 99,9%", "entre 80% e 89,9%"), não o valor apurado"""
    return bool(LIMIAR.search(txt[max(0, m.start() - 45):m.start()]) or INTERVALO_INI.match(txt, m.end())
                or INTERVALO_FIM.search(txt[max(0, m.start() - 30):m.start()]))


def primeiro(padrao: str, txt: str):
    return next((m for m in re.finditer(padrao, txt) if not limiar(txt, m)), None)


def numero(s: str, unidade: str) -> float:
    if "," in s:
        return float(s.replace(".", "").replace(",", "."))
    if re.fullmatch(r"\d{1,3}(\.\d{3})+", s) and unidade != "%":
        return float(s.replace(".", ""))
    return float(s)


def trecho(txt: str, i: int, j: int) -> str:
    return re.sub(r"\s+", " ", txt[max(0, i - 90):j + 10]).strip()


def candidatos_unidade(txt: str, unidade: str) -> list:
    out = []
    for m in re.finditer(NUM + UNIDADES[unidade], txt):
        if limiar(txt, m):
            continue
        try:
            v = numero(m.group(1), unidade)
        except ValueError:
            continue
        out.append(dict(pos=m.start(), valor=v, unidade=unidade, trecho=trecho(txt, m.start(), m.end()), metodo="texto"))
    return out


# ---------------------------------------------------------------- regras próprias (código do item na edição mais recente, sem o ano)
ESPECIAL = {}


def especial(*sufixos):
    def deco(f):
        for s in sufixos:
            ESPECIAL[s] = f
        return f
    return deco


def achado(m, valor, unidade, txt, metodo="texto", texto=None):
    return [dict(pos=m.start(), valor=valor, unidade=unidade, trecho=texto or trecho(txt, m.start(), m.end()), metodo=metodo)]


@especial("DAT.12.V.a")
def _igov(t):
    m = primeiro(NUM + r"\s+(?:pontos\s+)?no\s+(?:índice|iGov)", t) or \
        re.search(r"(?:índice|iGov[\w-]*|nota)[^\d]{0,60}?(?:de|é|foi|:)\s*" + NUM + r"(?!\s*(?:pontos|%))", t)
    return achado(m, numero(m.group(1), ""), "índice", t) if m else []


@especial("TRA.11.I")
def _transparencia(t):
    m = re.search(r"(?:pontuação|percentual)\s+de\s+" + NUM + r"\s*(?:%|pontos)", t) or primeiro(NUM + r"\s*(?:%|pontos)\s+no\s+Ranking", t)
    return achado(m, numero(m.group(1), "%"), "%", t) if m else []


@especial("DAT.12.VIII.a")
def _pid1(t):
    m = re.search(r"Nível\s*1\s*:\s*(\d+)", t)
    return achado(m, float(m.group(1)), "quantidade", t) if m else []


@especial("DAT.12.VIII.b")
def _pid2(t):
    ms = [re.search(r"Nível\s*%d\s*:\s*(\d+)" % n, t) for n in (2, 3, 4)]
    if not all(ms):
        return []
    return achado(ms[0], float(sum(int(m.group(1)) for m in ms)), "quantidade", t, "calculado", " · ".join(m.group(0) for m in ms) + " (soma)")


@especial("PRO.10.X")
def _irdr_iac(t):
    total, partes = 0, []
    for tipo in ("IAC", "IRDR"):
        m = re.search(r"Quantidade\s+de\s+" + tipo + r"[’'´]?s?[^:]{0,80}:\s*(\d+)", t)
        if m:
            total += int(m.group(1)); partes.append(re.sub(r"\s+", " ", m.group(0)))
            continue
        if re.search(r"não\s+possui\s+" + tipo, t):
            partes.append(f"não possui {tipo}")
            continue
        return []
    return [dict(pos=0, valor=float(total), unidade="quantidade", trecho=" · ".join(partes) + " (IAC + IRDR)", metodo="calculado")]


def _inspecoes(t, mult):
    m = re.search(r"Estabelecimentos:\s*(\d+)\.?\s*Inspeç(?:ões|oes):\s*(\d+)", t)
    if m and int(m.group(1)) > 0:
        v = round(100 * int(m.group(2)) / (int(m.group(1)) * mult), 2)
        return achado(m, v, "%", t, "calculado", m.group(0) + f" (inspeções ÷ estabelecimentos × {mult})")
    return []


@especial("GOV.09.IX.a")
def _insp_socioeducativo(t):
    return _inspecoes(t, 6)


@especial("GOV.09.XXV.a")
def _insp_penal(t):
    return _inspecoes(t, 12)


@especial("DAT.12.X")
def _domicilio(t):
    a = re.search(r"citações\s+eletrônicas[^:]{0,80}:\s*(\d+)", t, re.I)
    b = re.search(r"casos\s+novos[^:]{0,40}:\s*(\d+)", t, re.I)
    if a and b and int(b.group(1)) > 0:
        v = round(100 * int(a.group(1)) / int(b.group(1)), 2)
        return achado(a, v, "%", t, "calculado", re.sub(r"\s+", " ", a.group(0) + " ÷ " + b.group(0)))
    return []


def candidatos(txt: str, unidade: str, codigo_atual: str) -> list:
    sufixo = codigo_atual.split(".", 1)[1]
    if sufixo in ESPECIAL:
        r = ESPECIAL[sufixo](txt)
        if r or unidade not in UNIDADES:
            return r
    if unidade not in UNIDADES:
        return []
    for u in [unidade] + [x for x in UNIDADES if x != unidade]:
        r = candidatos_unidade(txt, u)
        if r:
            return r
    return []


# ---------------------------------------------------------------- trecho do comentário que trata do item
def segmento(comentario: str, cobertura: list, item: str | None) -> str | None:
    if len(cobertura) <= 1:
        return comentario
    if not item:
        return None
    if re.fullmatch(r"m\d+", item):
        pat, prox = r"Meta\s*" + item[1:] + r"\b", r"Meta\s*\d+\b"
    else:
        m = re.fullmatch(r"([a-z])(\d*)", item)
        if not m:
            return None
        letra, digitos = m.groups()
        pat = r"(?<![A-Za-z.])" + letra + "".join(r"\.?" + d for d in digitos) + r"\)"
        prox = r"(?<![A-Za-z.])[a-z](?:\.?\d)*\)"
    m = re.search(pat, comentario)
    if not m:
        return None
    ini, j = m.start(), m.end()
    while True:  # vai até o próximo marcador de outro item
        n = re.search(prox, comentario[j:])
        if not n:
            return comentario[ini:]
        if re.fullmatch(pat, n.group(0)):
            j += n.end()
            continue
        return comentario[ini:j + n.start()]


# ---------------------------------------------------------------- conferência valor × pontos
def contradicoes(linhas: list, sentido: int) -> collections.Counter:
    ruins = collections.Counter()
    por_ramo = collections.defaultdict(list)
    for i, x in enumerate(linhas):
        if x["p"] is not None:
            por_ramo[x["ramo"]].append((i, x["valor"], x["p"]))
    for lst in por_ramo.values():
        for i, v, p in lst:
            for j, w, q in lst:
                if sentido * (v - w) > 0 and p < q - 1e-9:
                    ruins[i] += 1
                    ruins[j] += 1
    return ruins


def conferir(linhas: list) -> str:
    """marca coerente em cada linha; devolve o sentido escolhido"""
    if not linhas:
        return ""
    a, b = contradicoes(linhas, 1), contradicoes(linhas, -1)
    sentido, ruins = (1, a) if sum(a.values()) <= sum(b.values()) else (-1, b)
    comparaveis = collections.Counter(x["ramo"] for x in linhas if x["p"] is not None)
    for i, x in enumerate(linhas):
        if x["p"] is None:
            x["coerente"] = None
        else:
            x["coerente"] = ruins[i] < max(2, 0.2 * (comparaveis[x["ramo"]] - 1))
    return "maior_melhor" if sentido == 1 else "menor_melhor"


def pontos_item(r: dict, k: str):
    cob = r["cob"] or []
    if len(cob) == 1 and r["pts"] is not None and float(r["pmax"] or 0) > 0:
        return float(r["pts"]) / float(r["pmax"])
    for it in r["itens"] or []:
        if it["c"] == k and it["p"] is not None and float(it["m"] or 0) > 0:
            return float(it["p"]) / float(it["m"])
    return None


# ---------------------------------------------------------------- principal
def q(v):
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def main() -> None:
    aplicar = "--aplicar" in sys.argv
    criterios = consultar("""
        select c.ano, k.id, k.codigo, k.item, k.referencia, k.apelido, k.codigo_anterior, k.subpremio_id is not null sub,
               ci.unidade ind_un, ci.tipo ind_tipo
          from criterios k join certames c on c.id = k.certame_id left join criterio_indicadores ci on ci.criterio_id = k.id""")
    resultados = consultar("""
        select t.sigla, t.ramo, c.ano, r.id, r.pontuacao_maxima pmax, r.pontuacao pts, r.tipo, r.comentario,
               (select json_agg(criterio_id) from resultados_oficiais_cobertura x where x.resultado_id = r.id) cob,
               (select json_agg(json_build_object('c', criterio_id, 'p', pontuacao, 'm', pontuacao_maxima))
                  from resultados_oficiais_itens x where x.resultado_id = r.id) itens
          from resultados_oficiais r join certames c on c.id = r.certame_id join tribunais t on t.id = r.tribunal_id
         where r.tipo = 'criterio' and r.comentario is not null""")
    C = {x["id"]: x for x in criterios}
    por_codigo = {(x["ano"], x["codigo"]): x for x in criterios}
    ultimo = max(x["ano"] for x in criterios if x["ind_tipo"])
    # item da edição apurada -> item da edição mais recente com indicador por faixas
    atual = {}
    for x in criterios:
        if x["ano"] == ultimo and x["ind_tipo"] == "faixas" and not x["sub"]:
            y = x
            while y.get("codigo_anterior") and (y["ano"] - 1, y["codigo_anterior"]) in por_codigo:
                y = por_codigo[(y["ano"] - 1, y["codigo_anterior"])]
                atual[y["id"]] = x

    grupos = collections.defaultdict(list)
    total_linhas = collections.Counter()
    for r in resultados:
        for k in r["cob"] or []:
            if k not in atual:
                continue
            a = atual[k]
            chave = (a["codigo"], C[k]["ano"])
            total_linhas[chave] += 1
            seg = segmento(r["comentario"], r["cob"] or [], C[k]["item"])
            cs = candidatos(seg, a["ind_un"], a["codigo"]) if seg else []
            if not cs:
                continue
            c0 = cs[0]
            i_rec = r["comentario"].find(RECURSO)
            pos_abs = r["comentario"].find(seg) + c0["pos"] if seg else 0
            fase = "preliminar" if i_rec >= 0 and pos_abs < i_rec else "final"
            grupos[chave].append(dict(resultado_id=r["id"], criterio_id=k, sigla=r["sigla"], ramo=r["ramo"], ano=C[k]["ano"],
                                      codigo=C[k]["codigo"], codigo_atual=a["codigo"], valor=c0["valor"], unidade=c0["unidade"],
                                      trecho=c0["trecho"][:400], metodo=c0["metodo"], fase=fase, p=pontos_item(r, k)))

    linhas, sentidos = [], {}
    for chave, gl in grupos.items():
        sentidos[chave] = conferir(gl)
        linhas += gl
    SAIDA.mkdir(parents=True, exist_ok=True)
    with open(SAIDA / "indicadores_fichas.jsonl", "w") as f:
        for x in linhas:
            f.write(json.dumps({k: v for k, v in x.items() if k != "p"}, ensure_ascii=False) + "\n")

    anos = sorted({x["ano"] for x in linhas})
    sql = ["-- Gerado por scripts/extrair-indicadores-fichas.py — NÃO EDITAR À MÃO (dados das fichas do CNJ; não versionar)",
           "begin;",
           f"delete from resultados_indicadores where certame_id in (select id from certames where ano in ({', '.join(map(str, anos))}));"]
    blocos = [sql[2]]  # cada bloco vai numa chamada (a API de gestão limita o tamanho do corpo)
    for i in range(0, len(linhas), 500):
        bloco = linhas[i:i + 500]
        ini = len(sql)
        sql.append("insert into resultados_indicadores (resultado_id, criterio_id, tribunal_id, certame_id, valor, unidade, trecho, metodo, fase, coerente)")
        sql.append("select x.resultado_id::uuid, x.criterio_id::uuid, r.tribunal_id, r.certame_id, x.valor, x.unidade, x.trecho, x.metodo, x.fase, x.coerente from (values")
        sql.append(",\n".join(f"  ({q(x['resultado_id'])}, {q(x['criterio_id'])}, {q(x['valor'])}::numeric, {q(x['unidade'])}, {q(x['trecho'])}, "
                              f"{q(x['metodo'])}, {q(x['fase'])}, {q(x['coerente'])}::boolean)" for x in bloco))
        sql.append(") as x(resultado_id, criterio_id, valor, unidade, trecho, metodo, fase, coerente) join resultados_oficiais r on r.id = x.resultado_id::uuid;")
        blocos.append("\n".join(sql[ini:]))
    sql.append("commit;")
    (SAIDA / "indicadores_fichas.sql").write_text("\n".join(sql) + "\n")

    # relatório de cobertura (sem valores)
    itens_atuais = sorted({k[0] for k in total_linhas}, key=lambda c: [int(p) if p.isdigit() else p for p in re.split(r"[.]", c)])
    apelido = {x["codigo"]: x["apelido"] for x in criterios if x["ano"] == ultimo}
    rel = ["# Indicadores extraídos das fichas avaliativas do CNJ", "",
           f"Gerado por `scripts/extrair-indicadores-fichas.py` a partir dos resultados oficiais carregados no banco ({anos[0]}–{anos[-1]}).",
           "Cada célula: linhas da ficha com valor extraído / linhas da ficha que tratam do item (tribunais), e quantas foram",
           "marcadas como incoerentes com a pontuação (✗). Vazio: o item não existia na edição ou não há ficha.",
           "Itens sem valor numa edição em geral são aqueles em que a ficha só diz a faixa atingida (ex.: Metas Nacionais de 2020 a 2022,",
           "IDS de 2021, processo eletrônico de 2021), sem o valor apurado.", "",
           f"Total: **{len(linhas)} valores** de {sum(total_linhas.values())} linhas de ficha, em {len(itens_atuais)} itens de {ultimo}; "
           f"{sum(1 for x in linhas if x['coerente'] is False)} marcados como incoerentes; "
           f"{sum(1 for x in linhas if x['metodo'] == 'calculado')} calculados a partir de contagens publicadas; "
           f"{sum(1 for x in linhas if x['fase'] == 'preliminar')} da fase preliminar (ficha com recurso).", "",
           "| Item " + str(ultimo) + " | " + " | ".join(map(str, anos)) + " |", "|---|" + "---:|" * len(anos)]
    for cod in itens_atuais:
        cel = []
        for a in anos:
            n = total_linhas.get((cod, a), 0)
            g = grupos.get((cod, a), [])
            ruins = sum(1 for x in g if x["coerente"] is False)
            cel.append("" if not n else f"{len(g)}/{n}" + (f" ✗{ruins}" if ruins else ""))
        rel.append(f"| {apelido.get(cod) or ''} ({cod}) | " + " | ".join(cel) + " |")
    RELATORIO.write_text("\n".join(rel) + "\n")
    print(f"{len(linhas)} valores extraídos de {sum(total_linhas.values())} linhas; relatório em {RELATORIO.relative_to(RAIZ)}")

    if aplicar:
        for b in blocos:
            consultar(b, ler=False)
        n = consultar("select count(*) n from resultados_indicadores")[0]["n"]
        print(f"gravado no banco: {n} linhas em resultados_indicadores")


if __name__ == "__main__":
    main()
