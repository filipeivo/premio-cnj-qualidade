"""Conteúdo analítico do relatório "Prêmio CNJ de Qualidade 2026 – resultados do TJSC".

Usado por scripts/gerar-relatorio-premio.py. Os números citados aqui vêm das fichas avaliativas oficiais
(resultado final, após recursos) e são conferidos pelo gerador (soma das perdas por requisito = ficha).

PERDAS: cada item em que o TJSC não obteve a pontuação máxima em 2026.
  req/item  – código do requisito 2026 e alínea (None = requisito sem alíneas)
  perda     – pontos não obtidos (pontuação máxima do item − pontuação obtida)
  apurado   – valor apurado pelo CNJ;  exigido – valor que daria a pontuação (próxima faixa e máximo)
  margem    – distância até a próxima faixa;  quase – True quando a margem é mínima ("quase acerto")
  causa     – natureza da perda (CAUSAS);  gov – governabilidade do tribunal (Alta, Média, Baixa)
  pac       – pontos recuperáveis por pacote de selo {"Prata"|"Ouro"|"Diamante": pts} (soma = perda)
  p2027     – pontuação do item no Prêmio 2027 (Anexos V–VIII), quando diferente de 2026
"""

CAUSAS = {
    "doc": ("Comprovação documental", "Evidência não enviada, incompleta ou fora da forma exigida; não depende de desempenho."),
    "cap": ("Políticas e capacitação", "Ações, cursos e instâncias exigidos pelas políticas judiciárias nacionais."),
    "dad": ("Qualidade de dados e sistemas", "Registro nos sistemas nacionais (DataJud, MPM, BNMP, Codex, PDPJ) e integrações."),
    "des": ("Desempenho jurisdicional", "Produtividade, celeridade e conciliação medidas sobre a base processual."),
    "est": ("Estrutura e pessoas", "Distribuição da força de trabalho, cargos, funções e composição institucional."),
}

PERDAS = [
    # ---------------------------------------------------------------- Governança (art. 9º) — 210 pts
    dict(req="2026.GOV.09.I", item="a", rotulo="Servidores(as) lotados(as) no 1º grau", perda=20,
         apurado="82,79%", exigido="≥ 83,22%", margem="0,43 p.p.", quase=True, causa="est", gov="Média",
         pac={"Ouro": 20}),
    dict(req="2026.GOV.09.I", item="b", rotulo="Valores de FC/CJ no 1º grau", perda=20,
         apurado="51,73%", exigido="≥ 83,22%", margem="31,49 p.p.", causa="est", gov="Baixa",
         pac={"Diamante": 20}),
    dict(req="2026.GOV.09.III", item=None, rotulo="IDS – Índice de Desempenho de Sustentabilidade", perda=30,
         apurado="63,13%", exigido="≥ 70% (+10) · ≥ 80% (50 pts)", margem="6,87 p.p.", causa="cap", gov="Média",
         pac={"Diamante": 30}),
    dict(req="2026.GOV.09.VI", item="a", rotulo="Listagens de eliminação assinadas", perda=20,
         apurado="listagens sem assinatura do titular", exigido="assinatura do titular da unidade de seleção",
         margem="formal", causa="doc", gov="Alta", pac={"Prata": 20}),
    dict(req="2026.GOV.09.X", item="c", rotulo="Magistradas na alta administração", perda=10,
         apurado="5 de 13", exigido="≥ 6 de 13", margem="1 designação", quase=True, causa="est", gov="Média",
         pac={"Ouro": 10}),
    dict(req="2026.GOV.09.X", item="d", rotulo="Magistradas designadas para o TRE", perda=10,
         apurado="0 de 2 (5 de 10 inscritas)", exigido="≥ 1 de 2", margem="1 designação", causa="est", gov="Média",
         pac={"Diamante": 10}),
    dict(req="2026.GOV.09.XII", item="c", rotulo="Magistrados(as) capacitados(as) em acessibilidade", perda=10,
         apurado="2,6% (16 de 624)", exigido="≥ 7,0% (≈ 44)", margem="≈ 28 magistrados(as)", causa="cap", gov="Alta",
         pac={"Prata": 10}),
    dict(req="2026.GOV.09.XV", item=None, rotulo="Juizados de violência doméstica estruturados", perda=20,
         apurado="documentação não apresentada", exigido="comprovar a estrutura e a equipe multidisciplinar",
         margem="formal", causa="doc", gov="Alta", pac={"Prata": 20}),
    dict(req="2026.GOV.09.XVI", item=None, rotulo="Reserva de vagas para mulheres vulneráveis nos contratos", perda=20,
         apurado="7 contratos informados com link genérico", exigido="link que identifique cada contrato contado",
         margem="formal", causa="doc", gov="Alta", pac={"Prata": 20}),
    dict(req="2026.GOV.09.XX", item=None, rotulo="Iper – equidade racial", perda=15,
         apurado="48,3%", exigido="≥ 50% (+5) · ≥ 70% (+10) · ≥ 90% (20 pts)", margem="1,7 p.p.", quase=True,
         causa="cap", gov="Média", pac={"Ouro": 5, "Diamante": 10}),
    dict(req="2026.GOV.09.XXI", item="b2", rotulo="Destituições do poder familiar em até 120 dias", perda=10,
         apurado="66,3%", exigido="≥ 80%", margem="13,7 p.p.", causa="des", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.GOV.09.XXIII", item=None, rotulo="IPopRuaJud – população em situação de rua", perda=10,
         apurado="71,4% (após recurso)", exigido="≥ 90%", margem="18,6 p.p.", causa="cap", gov="Alta",
         pac={"Prata": 10}),
    dict(req="2026.GOV.09.XXV", item="d2", rotulo="Temáticas do Pena Justa nos cursos regulares", perda=15,
         apurado="não implementado no período", exigido="temáticas incluídas nos cursos regulares da escola",
         margem="formal", causa="cap", gov="Alta", pac={"Prata": 15}),
    # ---------------------------------------------------------------- Produtividade (art. 10) — 240 pts
    dict(req="2026.PRO.10.I", item=None, rotulo="IPC-Jus", perda=40,
         apurado="85,46%", exigido="≥ 90% (+20) · 100% (90 pts)", margem="4,54 p.p.", causa="des", gov="Média",
         pac={"Diamante": 40}),
    dict(req="2026.PRO.10.II", item=None, rotulo="Tempo médio dos processos pendentes líquidos", perda=20,
         apurado="511,8 dias", exigido="≤ 500 dias", margem="11,8 dias", quase=True, causa="des", gov="Média",
         pac={"Ouro": 20}),
    dict(req="2026.PRO.10.III", item="a", rotulo="Conciliação no 1º grau", perda=10, p2027=15,
         apurado="18,0%", exigido="≥ 19,0%", margem="1,0 p.p.", quase=True, causa="des", gov="Média",
         pac={"Ouro": 10}),
    dict(req="2026.PRO.10.III", item="b", rotulo="Conciliação nos juizados especiais", perda=10, p2027=15,
         apurado="11,2%", exigido="≥ 18,0%", margem="6,8 p.p.", causa="des", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.PRO.10.III", item="e", rotulo="Conciliação na execução fiscal", perda=10,
         apurado="0,2%", exigido="≥ 1,5%", margem="1,3 p.p.", causa="des", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.PRO.10.III", item="f", rotulo="Conciliação no cumprimento de sentença", perda=10,
         apurado="9,8%", exigido="≥ 13,0%", margem="3,2 p.p.", causa="des", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.PRO.10.IV", item="m3", rotulo="Meta Nacional 3 – conciliação", perda=20,
         apurado="86,01%", exigido="≥ 100%", margem="13,99 p.p.", causa="des", gov="Média", pac={"Diamante": 20}),
    dict(req="2026.PRO.10.IV", item="m8", rotulo="Meta Nacional 8 – feminicídio e violência doméstica", perda=10,
         apurado="99,99%", exigido="≥ 100%", margem="0,01 p.p.", quase=True, causa="des", gov="Alta",
         pac={"Prata": 10}),
    dict(req="2026.PRO.10.VII", item="a", rotulo="Tempo médio das ações de saúde", perda=10,
         apurado="377 dias", exigido="≤ 300 dias", margem="77 dias", causa="des", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.PRO.10.VII", item="b1", rotulo="Conciliação em saúde pública", perda=10,
         apurado="0,08%", exigido="> 4,0%", margem="3,92 p.p.", causa="des", gov="Baixa", pac={"Diamante": 10}),
    dict(req="2026.PRO.10.VII", item="b2", rotulo="Conciliação em saúde suplementar", perda=10,
         apurado="2,7%", exigido="> 5,0%", margem="2,3 p.p.", causa="des", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.PRO.10.IX", item="b", rotulo="Tempo médio das ações do Tribunal do Júri", perda=10,
         apurado="1.026 dias", exigido="≤ 1.000 dias", margem="26 dias", quase=True, causa="des", gov="Média",
         pac={"Ouro": 10}),
    dict(req="2026.PRO.10.XI", item="a", rotulo="Unidades de 1º grau com IAD adequado", perda=10,
         apurado="64,19%", exigido="> 65% (+5) · > 80% (30 pts)", margem="0,82 p.p.", quase=True, causa="des",
         gov="Média", pac={"Ouro": 5, "Diamante": 5}),
    dict(req="2026.PRO.10.XI", item="b", rotulo="Unidades de 2º grau com IAD adequado", perda=20,
         apurado="5,47% (7 de 128 unidades)", exigido="> 30% (+5) · > 40% (+8) · > 80% (20 pts)",
         margem="classificação no MPM", causa="dad", gov="Média", pac={"Ouro": 8, "Diamante": 12}),
    dict(req="2026.PRO.10.XIII", item="b", rotulo="Término de pena vencido no SEEU", perda=20,
         apurado="0,33%", exigido="≤ 0,30% (+10) · ≤ 0,20% (20 pts)", margem="0,03 p.p.", quase=True,
         causa="des", gov="Alta", pac={"Ouro": 10, "Diamante": 10}),
    dict(req="2026.PRO.10.XV", item=None, rotulo="Atos infracionais com até 180 dias", perda=20,
         apurado="46,82%", exigido="≥ 70% (+10) · > 90% (20 pts)", margem="23,2 p.p.", causa="des", gov="Baixa",
         pac={"Diamante": 20}),
    # ---------------------------------------------------------------- Transparência (art. 11) — 20 pts
    dict(req="2026.TRA.11.I", item=None, rotulo="Ranking da Transparência", perda=20,
         apurado="98,51%", exigido="100%", margem="1,49 p.p.", quase=True, causa="doc", gov="Alta",
         pac={"Ouro": 20}),
    # ---------------------------------------------------------------- Dados e Tecnologia (art. 12) — 175 pts
    dict(req="2026.DAT.12.I", item="a3", rotulo="Complementos tabelados válidos", perda=10,
         apurado="97%", exigido="> 98%", margem="1 p.p.", quase=True, causa="dad", gov="Alta", pac={"Ouro": 10}),
    dict(req="2026.DAT.12.I", item="b5", rotulo="Raça/cor das partes", perda=10,
         apurado="72%", exigido="> 90%", margem="18 p.p.", causa="dad", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.DAT.12.I", item="c2", rotulo="Complemento nos movimentos de classe", perda=10,
         apurado="83%", exigido="≥ 99%", margem="16 p.p.", causa="dad", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.DAT.12.I", item="c3", rotulo="Suspensão com tema do BNP", perda=10,
         apurado="53%", exigido="> 98%", margem="45 p.p.", causa="dad", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.DAT.12.I", item="c6", rotulo="CPF do(a) magistrado(a) nos julgamentos", perda=10,
         apurado="95%", exigido="> 98%", margem="3 p.p.", quase=True, causa="dad", gov="Alta", pac={"Ouro": 10}),
    dict(req="2026.DAT.12.I", item="c7", rotulo="Documento geoespacial (KML) nas ações ambientais", perda=5,
         apurado="1%", exigido="> 80%", margem="79 p.p.", causa="dad", gov="Média", pac={"Diamante": 5}),
    dict(req="2026.DAT.12.III", item="b", rotulo="Unidades com assuntos válidos", perda=10,
         apurado="73% das unidades", exigido="≥ 95% das unidades", margem="22 p.p.", causa="dad", gov="Média",
         pac={"Diamante": 10}),
    dict(req="2026.DAT.12.III", item="c1", rotulo="Unidades com documento válido no polo ativo", perda=5,
         apurado="90% das unidades", exigido="≥ 95% das unidades", margem="5 p.p.", quase=True, causa="dad",
         gov="Alta", pac={"Ouro": 5}),
    dict(req="2026.DAT.12.III", item="c2", rotulo="Unidades com documento válido no polo passivo", perda=5,
         apurado="68% das unidades", exigido="≥ 95% das unidades", margem="27 p.p.", causa="dad", gov="Média",
         pac={"Diamante": 5}),
    dict(req="2026.DAT.12.V", item="a", rotulo="Classificação no iGov-TIC-JUD", perda=10,
         apurado="85,01 (aprimorado)", exigido="≥ 90 (excelência)", margem="4,99", causa="est", gov="Média",
         pac={"Diamante": 10}),
    dict(req="2026.DAT.12.V", item="b", rotulo="Quadro permanente de TIC", perda=30,
         apurado="61,08% (102 de 167)", exigido="≥ 70% (≥ 117)", margem="15 servidores(as)", causa="est", gov="Baixa",
         pac={"Diamante": 30}),
    dict(req="2026.DAT.12.VI", item="b", rotulo="Integração às remessas digitais (PDPJ-Br)", perda=15,
         apurado="não integrado", exigido="integração ativa", margem="técnica", causa="dad", gov="Média",
         pac={"Ouro": 15}),
    dict(req="2026.DAT.12.VII", item="a", rotulo="Aderência de casos novos Codex × DataJud", perda=10,
         apurado="95,10%", exigido="≥ 98%", margem="2,9 p.p.", quase=True, causa="dad", gov="Alta", pac={"Ouro": 10}),
    dict(req="2026.DAT.12.VII", item="b", rotulo="Aderência de casos baixados Codex × DataJud", perda=10,
         apurado="90,51%", exigido="≥ 98%", margem="7,5 p.p.", causa="dad", gov="Média", pac={"Diamante": 10}),
    dict(req="2026.DAT.12.VII", item="f", rotulo="Latência de transmissão ao Codex", perda=15,
         apurado="5 min 04 s", exigido="< 5 min", margem="4 segundos", quase=True, causa="dad", gov="Alta",
         pac={"Prata": 15}),
    dict(req="2026.DAT.12.IX", item="b2", rotulo="Identidade de gênero no BNMP", perda=5,
         apurado="58,55%", exigido="≥ 70%", margem="11,5 p.p.", causa="dad", gov="Alta", pac={"Diamante": 5}),
    dict(req="2026.DAT.12.IX", item="b3", rotulo="Orientação sexual no BNMP", perda=5,
         apurado="62,10%", exigido="≥ 70%", margem="7,9 p.p.", causa="dad", gov="Alta", pac={"Diamante": 5}),
]

# Leitura de cada requisito em que houve perda: o que aconteceu (diag) e o que fazer no ciclo 2027 (acao).
REQ = {
    "2026.GOV.09.I": dict(
        diag="A perda se concentra na alocação da força de trabalho e dos valores de FC/CJ entre os graus. Os itens de "
             "apoio indireto (9,53% de servidores e 6,36% dos valores de FC/CJ, contra o teto de 30%) e o orçamento "
             "(100% do não vinculado no 1º grau) foram atendidos com folga. No item a, faltaram 0,43 p.p. — da ordem de "
             "35 servidores(as) numa força de trabalho de cerca de 8,1 mil. O item b é uma lacuna estrutural "
             "(51,73% contra 83,22%) presente em todas as edições. Resultado idêntico ao de 2025 (45/85).",
        acao="Item a: plano de lotação que leve ao menos 50 servidores(as) ao 1º grau até a data-base de 30/6/2027, "
             "com margem sobre o limiar. Item b: projeto plurianual de redistribuição de funções e cargos em comissão "
             "(Res. CNJ 219/2016), com metas anuais — o ganho do item só vem com a convergência completa."),
    "2026.GOV.09.III": dict(
        diag="O IDS de 2025 (63,13%) devolveu 20 pontos depois de duas edições zeradas (IDS 57% em 2024). A dificuldade é "
             "comum ao grupo: a média dos pares no requisito é de 45% e nenhum tribunal de médio porte passou de 30 pontos.",
        acao="O Prêmio 2027 usa o Balanço da Sustentabilidade de ano-base 2026, já encerrado: a ação possível agora é "
             "garantir o envio completo e consistente via PLS-Jud (falta de envio implica perda integral). Para 2028, "
             "metas do Plano de Logística Sustentável dirigidas aos indicadores de maior peso, com alvo de IDS ≥ 70%."),
    "2026.GOV.09.VI": dict(
        diag="Perda puramente formal: as listagens de eliminação não estavam assinadas pelo titular da unidade responsável "
             "pela seleção, exigência expressa do Anexo I. O recurso — que alegou o modelo do Manual e a aceitação em 2025 — "
             "foi indeferido. Os 8 pares obtiveram a nota máxima.",
        acao="Checklist de comprovação: listagens de eliminação assinadas pelo titular da unidade de seleção (e, "
             "recomendável, pelo presidente da CPAD), editais publicados entre 1º/8/2026 e 10/5/2027 e conferência "
             "jurídica do pacote antes do envio."),
    "2026.GOV.09.X": dict(
        diag="Itens a, b e e atendidos. No item c faltou uma magistrada na alta administração (5 de 13, limiar 6). "
             "No item d, as duas designações para a Corte Eleitoral foram de homens, embora metade das inscrições fosse "
             "de mulheres. Os dois itens dependem de decisões de designação da administração e do Tribunal Pleno.",
        acao="Levar ao conhecimento da Presidência e do Pleno, antes das próximas designações (1º/8/2026 a 30/6/2027), "
             "o efeito de cada nomeação nos itens c e d; uma designação adicional de magistrada para a alta "
             "administração recupera 10 pontos."),
    "2026.GOV.09.XII": dict(
        diag="Servidores(as) capacitados(as) acima do mínimo (23,5% contra 10%), mas apenas 16 magistrados(as) "
             "(2,6%) cumpriram a capacitação de 12 horas exigida (7%). Em 2025 o requisito teve nota máxima, com "
             "11,15% de magistrados(as) capacitados(as) pela regra anterior.",
        acao="Turma da Academia Judicial em acessibilidade e inclusão (12 h-aula) com vagas para ao menos 60 "
             "magistrados(as) até 30/6/2027; acompanhar a conclusão pelo MPM."),
    "2026.GOV.09.XV": dict(
        diag="O tribunal não apresentou a documentação comprobatória da estruturação dos juizados de violência doméstica. "
             "Não há indício de descumprimento material — a estrutura existe —, mas a evidência não foi enviada. "
             "Os 8 pares pontuaram.",
        acao="Designar responsável e prazo interno para a montagem do dossiê (ato de criação, composição da equipe "
             "multidisciplinar psicossocial, jurídica e de saúde) e incluir o item no checklist de envio."),
    "2026.GOV.09.XVI": dict(
        diag="O TJSC informou 7 contratos com cláusula de reserva e 2 com menos de 25 vagas, mas o link indicava a página "
             "geral do Portal da Transparência, sem identificar os contratos. A Portaria exige que os arquivos nos links "
             "correspondam às quantidades informadas; documentos juntados no recurso não puderam ser considerados.",
        acao="Publicar página própria com os contratos contabilizados (um link por item a.4–a.6), aditivar contratos "
             "antigos sem a cláusula e conferir a correspondência quantidade × arquivos antes do envio."),
    "2026.GOV.09.XX": dict(
        diag="Iper de 48,3% (52% em 2025), a 1,7 p.p. da faixa de 50%. Parte da perda é formal: o relatório do art. 2º, V "
             "foi enviado sem preenchimento, e um dos cursos informados era de tema excluído pela Portaria. Os indicadores "
             "de representatividade (magistrados(as) negros(as): 3,7%) pesam no longo prazo.",
        acao="Enviar o relatório do art. 2º, V preenchido; capacitação específica em letramento racial (magistratura e "
             "servidores); cumprir o art. 2º, VI e XII, que o tribunal declarou não atender. Alvo: Iper ≥ 50% em 2027 e "
             "≥ 70% em 2028."),
    "2026.GOV.09.XXI": dict(
        diag="Cinco dos seis itens atendidos. A perda está na celeridade das destituições do poder familiar: 66,3% tramitam "
             "há até 120 dias, contra 80% exigidos. O resultado repete o de 2025 (50/60).",
        acao="Painel mensal das ações de destituição por vara, com priorização das que se aproximam de 120 dias e "
             "atuação da Coordenadoria da Infância (CEIJ)."),
    "2026.GOV.09.XXIII": dict(
        diag="Requisito novo em 2026. O IPopRuaJud subiu de 35,7% para 71,4% após recurso, por decisão excepcional da "
             "Comissão sobre a composição do comitê. Persistem lacunas: sem juiz(a) de 1º grau no comitê, sem academia, "
             "sem capacitação comprovada de 12 horas e sem fluxo de trabalho em rede.",
        acao="Recompor o comitê (juiz(a) de 1º grau, servidores(as) de dois setores, academia), realizar capacitação de "
             "12 horas com visita in loco e formalizar o fluxo colaborativo em rede, conforme a Res. CNJ 425/2021."),
    "2026.GOV.09.XXV": dict(
        diag="Inspeções, fluxos e cursos de formação inicial (as 7 temáticas) atendidos. A perda veio da inclusão das "
             "temáticas do Pena Justa nos cursos regulares da escola: o tribunal informou que as providências seriam "
             "tomadas no 2º semestre de 2026, fora do período.",
        acao="Concluir a inclusão das temáticas nos cursos regulares da Academia Judicial e guardar a evidência "
             "(planos de curso) para o envio de julho de 2027."),
    "2026.PRO.10.I": dict(
        diag="O IPC-Jus subiu de 78,23% para 85,46% e rendeu 50 pontos (30 em 2025). A próxima faixa (90%) vale 70 pontos. "
             "O índice compara a produtividade relativa dos tribunais do segmento, com dados do Justiça em Números.",
        acao="O Prêmio 2027 usa o Justiça em Números de ano-base 2026: o resultado está praticamente definido. "
             "Para 2028, decompor o IPC-Jus por grau e unidade e atuar nas unidades com menor produtividade relativa."),
    "2026.PRO.10.II": dict(
        diag="Tempo médio dos pendentes líquidos de 511,8 dias (558,6 em 2025): melhora de 47 dias, mas ainda 11,8 dias "
             "acima da faixa de 500 dias, que vale 70 pontos.",
        acao="Mantido o ritmo de redução de 2026, o limiar é alcançado até 30/6/2027; reforçar com esforço concentrado "
             "nos processos mais antigos das unidades com maior tempo médio."),
    "2026.PRO.10.III": dict(
        diag="Quatro dos seis indicadores de conciliação abaixo do mínimo do segmento: 1º grau (18,0% contra 19,0%), "
             "juizados (11,2% contra 18,0%), execução fiscal (0,2% contra 1,5%) e cumprimento de sentença (9,8% contra "
             "13,0%). Em 2025 o 1º grau pontuou (18,8% contra 18%): o mínimo subiu e o índice caiu.",
        acao="Em 2027 os indicadores do 1º grau e dos juizados passam a valer 15 pontos cada. Prioridade: CEJUSCs e "
             "juizados com metas de acordos, mutirões de execução fiscal com os entes públicos e semanas de conciliação "
             "no cumprimento de sentença; medição mensal pelo DataJud."),
    "2026.PRO.10.IV": dict(
        diag="Oito das dez Metas Nacionais cumpridas. Meta 3 (conciliação) com 86,01% e Meta 8 (feminicídio e violência "
             "doméstica) com 99,99% — esta última perdida por 0,01 p.p. Em 2025 o TJSC obteve 115 de 120.",
        acao="O Prêmio 2027 usa as Metas Nacionais de 2026, aferidas até 31/12/2026: acompanhamento diário das Metas 3 "
             "e 8 até o fim do ano, com esforço concentrado nos processos que faltam. Cada meta é tudo ou nada."),
    "2026.PRO.10.VII": dict(
        diag="Tempo médio das ações de saúde de 377 dias (faixa até 500 = 10 pontos) e índices de conciliação muito "
             "abaixo do mínimo (0,08% na saúde pública e 2,7% na suplementar). Em 2025 o requisito valia 20 pontos.",
        acao="Estruturar a conciliação em saúde com o NatJus e os entes públicos (câmaras de resolução de demanda de "
             "medicamentos) e com operadoras de planos; reduzir o tempo médio com priorização das ações mais antigas."),
    "2026.PRO.10.IX": dict(
        diag="Ações penais em geral com nota máxima; no Tribunal do Júri o tempo médio foi de 1.026 dias, 26 dias acima "
             "da faixa de 1.000 dias.",
        acao="Pautas concentradas de júri nas comarcas com maior acervo antigo até 30/6/2027."),
    "2026.PRO.10.XI": dict(
        diag="No 1º grau, 64,19% das unidades com IAD adequado — 0,82 p.p. abaixo da faixa seguinte. No 2º grau, o "
             "resultado caiu de 86,11% (2025) para 5,47%: a regra de 2026 restringiu o cálculo às classificações do MPM "
             "listadas no Anexo II, e as câmaras cadastradas pelo próprio TJSC (Câm, TRU, Sec, VP, OE) ficaram fora "
             "da base. Restaram 128 unidades, das quais 7 atenderam. O recurso foi indeferido.",
        acao="Revisar a classificação das unidades de 2º grau no MPM (gabinetes e órgãos julgadores) conforme as "
             "categorias do Anexo II — é dado prestado pelo tribunal e não pode ser corrigido em recurso. No 1º grau, "
             "acompanhar mensalmente o IAD das unidades próximas de 100%."),
    "2026.PRO.10.XIII": dict(
        diag="Progressão e livramento com nota máxima (0,61% vencidos, limite 1%). No término de pena, média de 0,33% "
             "contra o limite de 0,30% da faixa intermediária; o recurso pedia o truncamento para 0,3% e foi indeferido. "
             "Em 2025 o requisito foi zerado (0,49% vencidos).",
        acao="Rotina semanal no SEEU para os incidentes de término de pena com vencimento próximo; o período de 2027 vai "
             "de 1º/1 a 30/6/2027."),
    "2026.PRO.10.XV": dict(
        diag="Apenas 46,82% dos processos de apuração de ato infracional com até 180 dias (42,83% em 2025), contra 70% "
             "para pontuar. A dificuldade é comum: só 4 dos 8 pares pontuaram.",
        acao="Varas da infância com painel de prazos da representação e mutirão dos processos acima de 180 dias."),
    "2026.TRA.11.I": dict(
        diag="Ranking da Transparência de 98,51%: a faixa de 95% a 99,99% vale 80 pontos, e só o atendimento integral "
             "(100%) vale 100. O TJSC repete os 80 pontos de 2025; 5 dos 8 pares chegaram a 100%.",
        acao="Revisão item a item da lista do Ranking antes da avaliação de 2027, com responsável por item; os itens "
             "não atendidos de 2026 são a primeira prioridade."),
    "2026.DAT.12.I": dict(
        diag="Queda de 164/174 (2025) para 115/170. Seis itens abaixo do limiar: complementos tabelados (97%, limiar 98%), "
             "raça/cor das partes (72%, item novo), complemento nos movimentos de classe (83%), suspensão com tema do BNP "
             "(53%), CPF do(a) magistrado(a) (95%) e documento geoespacial nas ações ambientais (1%, item novo). "
             "Três desses itens tinham nota máxima em 2025. Seis dos 8 pares ficaram com 160 pontos ou mais.",
        acao="Força-tarefa de saneamento do DataJud com o fornecedor do SAJ: validações na origem (campos obrigatórios "
             "para raça/cor, CPF do prolator, complemento das suspensões com o tema do BNP), relatório semanal por "
             "unidade e correção retroativa do estoque. Em 2027 o item de raça/cor é cumulativo desde 1º/1/2026."),
    "2026.DAT.12.III": dict(
        diag="Os limiares por unidade subiram (de 98% para 99% em assuntos; de 95% para 98% no documento das partes). "
             "O TJSC manteve classes com 100%, mas perdeu o polo ativo (90% das unidades, limiar 95%), que pontuara em 2025.",
        acao="Ranking interno por unidade dos campos de saneamento, com meta de 99% por unidade e acompanhamento pelas "
             "Corregedoria e Diretoria de Tecnologia."),
    "2026.DAT.12.V": dict(
        diag="O índice de governança de TIC ficou estável (85,01, aprimorado). A perda de 30 pontos no item b decorre do "
             "endurecimento da regra: o quadro permanente de TIC exigido passou de 60% para 70% do referencial mínimo; o "
             "TJSC tem 102 servidores(as) efetivos(as) de TIC para um referencial de 167 (61,08%). Sete dos 8 pares "
             "obtiveram 60/60.",
        acao="Plano para chegar a 117 servidores(as) efetivos(as) de TIC até 15/9/2027 (provimento de cargos vagos, "
             "concurso ou relotação de servidores(as) da especialidade); a faixa de excelência do iGov (≥ 90) acrescenta "
             "10 pontos."),
    "2026.DAT.12.VI": dict(
        diag="Item a (peticionamento) atendido; item b (remessas digitais), novo em 2026, não atendido. Sete dos 8 pares "
             "pontuaram integralmente.",
        acao="Projeto de integração do SAJ ao serviço de remessas digitais da PDPJ-Br em produção até 30/6/2027, com o "
             "fornecedor e o CNJ."),
    "2026.DAT.12.VII": dict(
        diag="Requisito com 115/115 em 2025. Em 2026 a régua das aderências subiu (25 pontos só com 98% ou mais) e a "
             "latência média foi de 5 min 04 s — 4 segundos acima do limite de 5 minutos que vale 35 pontos (em 2025: "
             "18 segundos). A taxa de download foi atendida.",
        acao="Monitorar a latência de envio ao Codex (alvo abaixo de 1 minuto, como em 2025) e conciliar diariamente "
             "Codex × DataJud para casos novos e baixados; período de 1º/1 a 30/6/2027."),
    "2026.DAT.12.IX": dict(
        diag="Em 2026 o requisito passou a medir a identificação civil e os dados sociais no BNMP (em 2024 a alimentação "
             "do BNMP teve nota máxima; em 2025 não foi exigida). CPF e três dos cinco campos sociais acima de 70%; identidade "
             "de gênero (58,55%) e orientação sexual (62,10%) abaixo. O recurso alegou que a ferramenta de "
             "acompanhamento só foi disponibilizada em julho.",
        acao="Tornar obrigatório o preenchimento dos campos nas audiências de custódia (o registro 'sem declaração' "
             "conta) e acompanhar mensalmente; período de 1º/10/2026 a 30/6/2027."),
}

# Observações sobre requisitos com nota máxima em 2026 (riscos e mudanças no Prêmio 2027).
REQ_MAX = {
    "2026.GOV.09.V": "Em 2027 a base da capacitação de magistrados(as) (6%) passa a incluir todos os graus.",
    "2026.GOV.09.IX": "Em 2027 a fórmula das inspeções no meio fechado muda (cumprimento por estabelecimento ativo).",
    "2026.GOV.09.XI": "Em 2027 o requisito se divide em CEAV instalado (7), em funcionamento (7) e com equipe "
                      "multiprofissional (6): exige evidência de atendimento no período.",
    "2026.GOV.09.XVIII": "Em 2027 as campanhas (item b) passam de 5 para 10 pontos.",
    "2026.PRO.10.V": "Nota máxima pela primeira vez em 2025 e mantida em 2026 (100% contra 88% dos pares).",
    "2026.PRO.10.VI": "Risco em 2027: o tempo médio das ações de violência doméstica para 20 pontos cai de 400 para 300 dias.",
    "2026.PRO.10.XII": "Em 2027 o requisito é reorganizado (IAD, redução de 5% do acervo e tempo médio ≤ 700 dias, "
                       "15 pontos cada).",
    "2026.TRA.11.II": "Nota máxima em todas as edições desde 2020.",
}

INTRO = {
    "objetivo": (
        "Este relatório apresenta à Alta Administração os resultados do Tribunal de Justiça de Santa Catarina (TJSC) "
        "no Prêmio CNJ de Qualidade 2026 e explica por que o tribunal não obteve selo nesta edição — a primeira, "
        "desde 2020, em que isso ocorre. A análise segue duas perspectivas complementares: a comparação com o "
        "próprio resultado de 2025, que mostra o que mudou de um ano para o outro, e a comparação com os tribunais "
        "de justiça de médio porte em 2026, que concorreram na mesma categoria e mostram o que era alcançável. "
        "Ao final, o relatório propõe um caminho para os selos Prata, Ouro e Diamante no Prêmio 2027."),
    "fontes": (
        "Os números vêm das fichas avaliativas oficiais do CNJ (resultado final, após os recursos) de 2020 a 2026, "
        "importadas na plataforma de acompanhamento do Prêmio, e das Portarias da Presidência do CNJ que regulamentam "
        "cada edição — em 2026 e 2027, a Portaria nº 471/2025 (Anexos I a IV) e a Portaria nº 554/2026 (Anexos V a VIII). "
        "O porte dos tribunais segue o relatório Justiça em Números indicado no art. 14 de cada edição. Os selos "
        "conferem com a lista oficial de premiados."),
    "metodo": (
        "Cada linha da ficha foi ligada ao requisito e ao item correspondentes da Portaria. A comparação entre edições "
        "usa o vínculo histórico entre requisitos (o código de 2026 aponta para o de 2025, e assim por diante até 2020), "
        "e o desempenho é expresso em percentual da pontuação máxima de cada edição, porque os pesos e as regras mudam "
        "de um ano para o outro. O grupo de comparação são os nove tribunais de justiça de médio porte de 2026: TJCE, "
        "TJDFT, TJES, TJGO, TJMA, TJMT, TJPA, TJPE e TJSC; nos gráficos históricos, a média dos oito pares é calculada "
        "sempre sobre o mesmo grupo, inclusive antes de 2024, quando o Prêmio ainda não separava as categorias por porte."),
    "leitura": (
        "O relatório vai do sintético ao analítico. A Síntese executiva (capítulo 2) responde a três perguntas: quanto "
        "faltou, onde se perdeu e o que é recuperável. Os capítulos 3 a 6 aprofundam as duas perspectivas e consolidam os "
        "pontos sensíveis numa matriz; o capítulo 7 examina cada requisito, com o histórico do TJSC desde 2020; os "
        "capítulos 8 e 9 trazem a conclusão e as recomendações. Todo critério citado remete ao Apêndice A — a referência "
        "entre colchetes, como [A.1.6], indica a entrada do apêndice."),
}

MENSAGENS = [
    ("Faltou pouco para a Prata e muito para o Diamante.",
     "Com 1.755 de 2.400 pontos (73,13%), o TJSC ficou 0,75 p.p. abaixo do 7º colocado (TJES, Prata pela colocação) "
     "— 19 pontos. O Ouro exigia mais 166 pontos e o Diamante, mais 286."),
    ("A queda de 2025 para 2026 não é de desempenho jurisdicional.",
     "A Produtividade subiu (67,9% → 69,0%) e a Transparência se manteve. A queda de 7,95 p.p. veio de Dados e "
     "Tecnologia (94,3% → 73,5%) e de Governança (83,4% → 74,5%): regras mais rígidas, falhas de comprovação e itens novos."),
    ("Cem pontos se perderam sem relação com resultado: por comprovação, capacitação ou integração técnica.",
     "Listagens sem assinatura, documentação não enviada, links genéricos, curso não concluído e integração pendente "
     "custaram, juntos, mais do que a distância para a Prata pelo limiar de 75%."),
    ("Outros 170 pontos foram perdidos por margens mínimas.",
     "Meta 8 com 99,99%, latência do Codex 4 segundos acima do limite, 0,43 p.p. de servidores no 1º grau, 11,8 dias "
     "no tempo médio, 0,03 p.p. no SEEU, uma magistrada na alta administração."),
    ("Os pares de médio porte mostram que a régua é alcançável.",
     "Seis dos nove tribunais da categoria passaram de 85% e receberam o Diamante. O TJSC ficou em último no grupo, "
     "mas à frente da média em Produtividade em vários requisitos (IPC-Jus, processos antigos, violência doméstica)."),
]

CONCLUSAO = [
    "O TJSC não obteve selo em 2026 por uma combinação de fatores que, em sua maioria, estão sob a governabilidade "
    "do próprio tribunal. A pontuação de 73,13% ficou 1,87 p.p. abaixo do limiar da Prata (75%) e 0,75 p.p. abaixo do "
    "7º colocado da categoria, que levou a Prata pela colocação.",
    "Na comparação com 2025, a queda de 7,95 p.p. não reflete piora da prestação jurisdicional: a Produtividade "
    "melhorou e a Transparência se manteve. O resultado foi puxado por Dados e Tecnologia e por Governança, onde se "
    "somaram três efeitos — regras mais rígidas (quadro de TIC, aderência e latência do Codex, IAD do 2º grau, "
    "saneamento do DataJud), itens novos (raça/cor no DataJud, remessas digitais, BNMP) e falhas de comprovação "
    "em requisitos que o tribunal cumpria em 2025 (gestão documental, juizados de violência doméstica, contratos).",
    "Na comparação com os pares de médio porte, o TJSC perdeu mais que a média sobretudo em Dados e Tecnologia e em "
    "requisitos de Governança de natureza documental, nos quais os demais tribunais obtiveram a nota máxima. Em "
    "Produtividade, o TJSC esteve acima da média em vários requisitos, mas perdeu pontos em conciliação, saúde e "
    "atos infracionais — dificuldades que também atingem parte do grupo.",
    "Dos 645 pontos não obtidos, 120 são recuperáveis no curto prazo com comprovação, capacitação e ajustes técnicos, "
    "e outros 168 dependem de pequenas melhoras de desempenho e de qualidade de dados — 288 pontos que, somados ao "
    "resultado de 2026, levariam o TJSC a cerca de 85%. Os 357 pontos restantes são estruturais (quadro de TIC, "
    "distribuição de FC/CJ, conciliação, IPC-Jus, sustentabilidade) e definem a distância para o Diamante de forma "
    "consistente.",
    "A recuperação desses pontos depende de acompanhamento contínuo ao longo do ciclo. Em 2025, ano do melhor resultado "
    "da série, o TJSC acompanhou o Prêmio de forma centralizada, com medições quinzenais das áreas responsáveis; para "
    "2026, a plataforma não registra esse acompanhamento. Retomar o modelo de 2025 é a primeira recomendação deste "
    "relatório (seção 9.2).",
]

# Ação objetiva de cada item nas tabelas de recomendação (capítulo 9): (requisito, item) -> texto curto.
ACAO_ITEM = {
    ("2026.GOV.09.I", "a"): "Lotar ao menos 50 servidores(as) adicionais no 1º grau até 30/6/2027.",
    ("2026.GOV.09.I", "b"): "Plano plurianual de redistribuição de FC/CJ para o 1º grau, com metas anuais.",
    ("2026.GOV.09.III", None): "Garantir o envio integral ao PLS-Jud (ano-base 2026) e metas do PLS para IDS ≥ 70% em 2028.",
    ("2026.GOV.09.VI", "a"): "Listagens de eliminação assinadas pelo titular da unidade de seleção; revisão jurídica do dossiê.",
    ("2026.GOV.09.X", "c"): "Ao menos 6 magistradas entre os 13 cargos da alta administração em 30/6/2027.",
    ("2026.GOV.09.X", "d"): "Considerar a paridade nas próximas designações para o TRE (Tribunal Pleno).",
    ("2026.GOV.09.XII", "c"): "Turma de 12 h-aula em acessibilidade para ao menos 60 magistrados(as).",
    ("2026.GOV.09.XV", None): "Dossiê da estrutura dos juizados e da equipe multidisciplinar, com responsável e prazo.",
    ("2026.GOV.09.XVI", None): "Página com um link por contrato contabilizado; aditivar contratos sem a cláusula.",
    ("2026.GOV.09.XX", None): "Relatório do art. 2º, V preenchido, letramento racial e cumprimento do art. 2º, VI e XII.",
    ("2026.GOV.09.XXI", "b2"): "Painel mensal das destituições por vara; priorizar as próximas de 120 dias.",
    ("2026.GOV.09.XXIII", None): "Recompor o comitê, capacitar (12 h, com visita in loco) e formalizar o fluxo em rede.",
    ("2026.GOV.09.XXV", "d2"): "Incluir as temáticas do Pena Justa nos cursos regulares e guardar os planos de curso.",
    ("2026.PRO.10.I", None): "Ano-base 2026 encerrado; para 2028, atuar nas unidades de menor produtividade relativa.",
    ("2026.PRO.10.II", None): "Esforço concentrado nos processos antigos para ficar abaixo de 500 dias em 30/6/2027.",
    ("2026.PRO.10.III", "a"): "Metas de acordos para os CEJUSCs do 1º grau (≥ 19%); 15 pontos em 2027.",
    ("2026.PRO.10.III", "b"): "Conciliação estruturada nos juizados especiais (≥ 18%); 15 pontos em 2027.",
    ("2026.PRO.10.III", "e"): "Mutirões de execução fiscal com transação e parcelamento junto aos entes públicos.",
    ("2026.PRO.10.III", "f"): "Semanas de conciliação no cumprimento de sentença.",
    ("2026.PRO.10.IV", "m3"): "Meta 3 de 2026: esforço concentrado até 31/12/2026.",
    ("2026.PRO.10.IV", "m8"): "Meta 8 de 2026: acompanhamento diário até 31/12/2026 (faltou 0,01 p.p. em 2025).",
    ("2026.PRO.10.VII", "a"): "Priorizar as ações de saúde mais antigas (alvo ≤ 300 dias).",
    ("2026.PRO.10.VII", "b1"): "Câmara de conciliação em saúde pública com NatJus, Estado e municípios.",
    ("2026.PRO.10.VII", "b2"): "Programa de conciliação com operadoras de planos de saúde.",
    ("2026.PRO.10.IX", "b"): "Pautas concentradas de júri nas comarcas com maior acervo antigo.",
    ("2026.PRO.10.XI", "a"): "Acompanhar mensalmente o IAD das unidades próximas de 100%.",
    ("2026.PRO.10.XI", "b"): "Corrigir no MPM a classificação das unidades de 2º grau conforme o Anexo II.",
    ("2026.PRO.10.XIII", "b"): "Rotina semanal no SEEU para término de pena com vencimento próximo.",
    ("2026.PRO.10.XV", None): "Painel de prazos nas varas da infância e mutirão dos processos acima de 180 dias.",
    ("2026.TRA.11.I", None): "Revisão item a item do Ranking, com responsável por item.",
    ("2026.DAT.12.I", "a3"): "Validar na origem os complementos tabelados dos movimentos.",
    ("2026.DAT.12.I", "b5"): "Raça/cor obrigatória no cadastro das partes; saneamento do estoque desde 1º/1/2026.",
    ("2026.DAT.12.I", "c2"): "Complemento obrigatório nos movimentos de evolução, retificação e mudança de classe.",
    ("2026.DAT.12.I", "c3"): "Tema do BNP obrigatório nas suspensões; saneamento do estoque desde 2020.",
    ("2026.DAT.12.I", "c6"): "CPF do(a) prolator(a) obrigatório nos movimentos de julgamento.",
    ("2026.DAT.12.I", "c7"): "Funcionalidade para anexar o KML nas ações ambientais (SAJ).",
    ("2026.DAT.12.III", "b"): "Ranking interno por unidade dos assuntos válidos (meta 99%).",
    ("2026.DAT.12.III", "c1"): "Saneamento do documento do polo ativo nas unidades abaixo de 98%.",
    ("2026.DAT.12.III", "c2"): "Saneamento do documento do polo passivo nas unidades abaixo de 98%.",
    ("2026.DAT.12.V", "a"): "Plano de ação do iGov-TIC-JUD para a faixa de excelência (≥ 90).",
    ("2026.DAT.12.V", "b"): "Chegar a 117 servidores(as) efetivos(as) de TIC até 15/9/2027.",
    ("2026.DAT.12.VI", "b"): "Integrar o SAJ às remessas digitais da PDPJ-Br até 30/6/2027.",
    ("2026.DAT.12.VII", "a"): "Conciliação diária Codex × DataJud dos casos novos.",
    ("2026.DAT.12.VII", "b"): "Conciliação diária Codex × DataJud dos casos baixados.",
    ("2026.DAT.12.VII", "f"): "Monitorar a latência de envio ao Codex (alvo < 1 min, como em 2025).",
    ("2026.DAT.12.IX", "b2"): "Preenchimento obrigatório na audiência de custódia ('sem declaração' conta).",
    ("2026.DAT.12.IX", "b3"): "Preenchimento obrigatório na audiência de custódia ('sem declaração' conta).",
}

# Seção 9.2 – modelo de acompanhamento do ciclo 2027 (repete o modelo de 2025).
ACOMPANHAMENTO = {
    "recomendacao": (
        "Recomenda-se retomar, já no ciclo 2027, o modelo de acompanhamento adotado em 2025: <b>gestão centralizada</b> do "
        "Prêmio, com um responsável por requisito em cada área, <b>medições quinzenais</b> registradas pelas próprias "
        "áreas responsáveis e <b>reports à Administração sempre que necessário</b> — e não apenas no fim do ciclo, quando "
        "a ficha do CNJ já não admite correção. Como vários períodos de apuração de 2027 já estão correndo (a maioria "
        "desde 1º/7 ou 1º/8/2026), o modelo deve estar em funcionamento ainda em dezembro de 2026."),
    "evidencia": (
        "Em 2025, a plataforma registra {itens} itens acompanhados, com diagnóstico em {diagnosticos} e plano de ação em "
        "{planos}, a cargo de {unidades} unidades responsáveis, e {medicoes} medições entre {inicio} e {fim}, consolidadas "
        "a partir dos reports quinzenais das áreas. Esse ciclo teve o melhor resultado da série histórica do TJSC "
        "(81,08%, selo Ouro). Para o ciclo 2026, a plataforma não registra diagnósticos, planos de ação nem medições. "
        "A coincidência não demonstra, sozinha, causa e efeito, mas as perdas de 2026 analisadas neste relatório — "
        "falhas de comprovação e margens mínimas — são exatamente as que um acompanhamento quinzenal detecta a tempo de "
        "corrigir."),
    "componentes": [
        ("Gestão centralizada", "A gestão do Prêmio mantém a matriz de critérios, define responsáveis e prazos, "
         "consolida as medições, confere as evidências contra a exigência literal da Portaria e reporta à Administração."),
        ("Áreas responsáveis", "Cada ponto focal registra o diagnóstico, o plano de ação (o quê, quem, quando, como) e, a "
         "cada quinzena, o valor do indicador, a expectativa de pontuação e um report curto da situação."),
        ("Medição quinzenal", "Da abertura do período de apuração até a data-base (30/6/2027) e o envio ao CNJ (1º a 12/7/2027). "
         "Nos critérios automáticos (DataJud, MPM, Codex, SEEU, BNMP), a medição usa os dados do próprio tribunal."),
        ("Reports à Administração", "Ordinário: painel mensal consolidado, com a pontuação esperada e a distância para cada "
         "selo. Extraordinário, sempre que necessário: item com margem inferior a 2% do limiar, expectativa que cai de "
         "faixa, evidência em risco ou decisão que dependa da Alta Administração (lotação, FC/CJ, quadro de TIC, designações)."),
        ("Ferramenta", "A plataforma de acompanhamento do Prêmio já oferece a medição do período (quinzenal ou mensal), o "
         "aviso por e-mail às unidades, a validação do critério pelo gestor e a integração com os dados do tribunal."),
    ],
    "rotinas": [
        "<b>Checklist de comprovação por requisito</b>, com a exigência literal da Portaria (assinaturas, links específicos, "
        "quantidades conferidas com os arquivos) e revisão por pessoa diferente de quem preparou a evidência.",
        "<b>Acompanhamento da margem, não só do atingimento</b>: os quase acertos de 2026 (Meta 8 com 99,99%, latência "
        "4 segundos acima do limite) mostram que o indicador precisa ser lido contra o limiar a cada quinzena.",
        "<b>Leitura antecipada das mudanças de regra</b> de cada edição, com simulação do impacto sobre o resultado "
        "anterior — em 2026, as regras novas custaram mais pontos que qualquer outra causa.",
        "<b>Recursos não substituem a comprovação</b>: em 2026, seis dos dez recursos do TJSC foram indeferidos — todos "
        "sobre a forma da evidência ou a interpretação da regra —, e documentos juntados no recurso não são considerados "
        "(art. 16, § 5º).",
    ],
    "teoria": [
        "Essas são as práticas mais modernas da teoria de avaliação de desempenho, que deixou de tratar a medição como "
        "apuração do resultado final e passou a tratá-la como processo contínuo de gestão:",
        ("Avaliação de desempenho como processo de gestão",
         "Ensslin et al. (2010) definem a avaliação de desempenho como o processo que constrói conhecimento no decisor "
         "sobre o contexto avaliado, mensura e integra seus aspectos e permite visualizar o impacto das ações e seu "
         "gerenciamento. Bourne et al. (2000) descrevem o ciclo de vida do sistema de medição — desenho, implementação, "
         "uso e atualização —, em que o uso regular das medidas é a etapa que gera resultado."),
        ("Retorno tempestivo e melhoria contínua",
         "Neely, Gregory e Platts (1995) incluem entre os princípios dos sistemas de medição o retorno tempestivo e o "
         "estímulo à melhoria contínua; Ghalayini e Noble (1996) contrapõem as medidas tradicionais, históricas e de "
         "formato fixo, às medidas contemporâneas, frequentes e voltadas à melhoria."),
        ("Indicadores preditivos",
         "Melnyk, Stewart e Swink (2004) distinguem as métricas de resultado das métricas preditivas e atribuem às "
         "métricas as funções de controle, comunicação e melhoria. A medição quinzenal funciona como indicador preditivo "
         "da ficha do CNJ, que só chega depois do ciclo encerrado."),
        ("Uso da informação pelas pessoas",
         "Nudurupati et al. (2011) mostram que o êxito de um sistema de medição depende mais de como as pessoas usam as "
         "medidas do que da escolha delas; Bititci et al. (2012) descrevem a passagem do controle racional para o "
         "controle cultural e de sistemas isolados para sistemas integrados, com atenção ao setor público; "
         "Franco-Santos, Lucianetti e Bourne (2012) reúnem os efeitos dos sistemas contemporâneos sobre comportamento, "
         "capacidades e desempenho — o que recomenda usar os reports como apoio à decisão e à aprendizagem, e não como "
         "instrumento punitivo."),
    ],
}

REFERENCIAS = [
    "BITITCI, U.; GARENGO, P.; DÖRFLER, V.; NUDURUPATI, S. Performance measurement: challenges for tomorrow. "
    "<i>International Journal of Management Reviews</i>, v. 14, n. 3, p. 305-327, 2012.",
    "BOURNE, M.; MILLS, J.; WILCOX, M.; NEELY, A.; PLATTS, K. Designing, implementing and updating performance "
    "measurement systems. <i>International Journal of Operations &amp; Production Management</i>, v. 20, n. 7, "
    "p. 754-771, 2000.",
    "ENSSLIN, L.; GIFFHORN, E.; ENSSLIN, S. R.; PETRI, S. M.; VIANNA, W. B. Avaliação do desempenho de empresas "
    "terceirizadas com o uso da metodologia multicritério de apoio à decisão-construtivista. <i>Pesquisa Operacional</i>, "
    "v. 30, n. 1, p. 125-152, 2010.",
    "FRANCO-SANTOS, M.; LUCIANETTI, L.; BOURNE, M. Contemporary performance measurement systems: a review of their "
    "consequences and a framework for research. <i>Management Accounting Research</i>, v. 23, n. 2, p. 79-119, 2012.",
    "GHALAYINI, A. M.; NOBLE, J. S. The changing basis of performance measurement. <i>International Journal of "
    "Operations &amp; Production Management</i>, v. 16, n. 8, p. 63-80, 1996.",
    "MELNYK, S. A.; STEWART, D. M.; SWINK, M. Metrics and performance measurement in operations management: dealing "
    "with the metrics maze. <i>Journal of Operations Management</i>, v. 22, n. 3, p. 209-218, 2004.",
    "NEELY, A.; GREGORY, M.; PLATTS, K. Performance measurement system design: a literature review and research agenda. "
    "<i>International Journal of Operations &amp; Production Management</i>, v. 15, n. 4, p. 80-116, 1995.",
    "NUDURUPATI, S. S.; BITITCI, U. S.; KUMAR, V.; CHAN, F. T. S. State of the art literature review on performance "
    "measurement. <i>Computers &amp; Industrial Engineering</i>, v. 60, n. 2, p. 279-290, 2011.",
]
