"""Textos gerais do relatório "Prêmio CNJ de Qualidade 2026 – resultados do tribunal".

Usado por scripts/gerar-relatorio-premio.py. O conteúdo analítico de cada tribunal (perdas por item, diagnósticos,
ações, pacotes, mensagens e conclusão) fica em docs/relatorios/premio-2026/conteudo/<SIGLA>.json; aqui ficam só os
textos que valem para todos os tribunais. Os marcadores {nome}, {sigla}, {grupo_desc} etc. são preenchidos pelo gerador.
"""

CAUSAS = {
    "doc": ("Comprovação documental", "Evidência não enviada, incompleta ou fora da forma exigida; não depende de desempenho."),
    "cap": ("Políticas e capacitação", "Ações, cursos e instâncias exigidos pelas políticas judiciárias nacionais."),
    "dad": ("Qualidade de dados e sistemas", "Registro nos sistemas nacionais (DataJud, MPM, BNMP, Codex, PDPJ) e integrações."),
    "des": ("Desempenho jurisdicional", "Produtividade, celeridade e conciliação medidas sobre a base processual."),
    "est": ("Estrutura e pessoas", "Distribuição da força de trabalho, cargos, funções e composição institucional."),
}

# Observações gerais sobre requisitos com nota máxima (mudanças no Prêmio 2027); o conteúdo do tribunal pode acrescentar.
REQ_MAX_GERAL = {'2026.GOV.09.IX': 'Em 2027 a fórmula das inspeções no meio fechado muda (cumprimento por estabelecimento ativo).',
 '2026.GOV.09.V': 'Em 2027 a base da capacitação de magistrados(as) (6%) passa a incluir todos os graus.',
 '2026.GOV.09.XI': 'Em 2027 o requisito se divide em CEAV instalado (7), em funcionamento (7) e com equipe '
                   'multiprofissional (6): exige evidência de atendimento no período.',
 '2026.GOV.09.XVIII': 'Em 2027 as campanhas (item b) passam de 5 para 10 pontos.',
 '2026.PRO.10.VI': 'Risco em 2027: o tempo médio das ações de violência doméstica para 20 pontos cai de 400 para '
                   '300 dias.',
 '2026.PRO.10.XII': 'Em 2027 o requisito é reorganizado (IAD, redução de 5% do acervo e tempo médio ≤ 700 dias, '
                    '15 pontos cada).'}

INTRO = {
    "objetivo": (
        "Este relatório apresenta à Alta Administração os resultados do {nome} ({sigla}) no Prêmio CNJ de Qualidade "
        "2026 {objetivo_status}. A análise segue duas perspectivas complementares: a comparação com o próprio resultado "
        "de 2025, que mostra o que mudou de um ano para o outro, e a comparação com os {grupo_desc} em 2026, que "
        "concorreram na mesma categoria e mostram o que era alcançável. Ao final, o relatório propõe um caminho para os "
        "selos Prata, Ouro e Diamante no Prêmio 2027."),
    "fontes": 'Os números vêm das fichas avaliativas oficiais do CNJ (resultado final, após os recursos) de 2020 a 2026, importadas na plataforma de acompanhamento do Prêmio, e das Portarias da Presidência do CNJ que regulamentam cada edição — em 2026 e 2027, a Portaria nº 471/2025 (Anexos I a IV) e a Portaria nº 554/2026 (Anexos V a VIII). O porte dos tribunais segue o relatório Justiça em Números indicado no art. 14 de cada edição. Os selos conferem com a lista oficial de premiados.',
    "metodo": (
        "Cada linha da ficha foi ligada ao requisito e ao item correspondentes da Portaria. A comparação entre edições "
        "usa o vínculo histórico entre requisitos (o código de 2026 aponta para o de 2025, e assim por diante até 2020), "
        "e o desempenho é expresso em percentual da pontuação máxima de cada edição, porque os pesos e as regras mudam "
        "de um ano para o outro. O grupo de comparação são os {n_grupo} {grupo_desc} de 2026: {lista_grupo}; nos "
        "gráficos históricos, a média dos {n_pares} pares é calculada sempre sobre o mesmo grupo{nota_porte}."),
    "leitura": 'O relatório vai do sintético ao analítico. A Síntese executiva (capítulo 2) responde a três perguntas: quanto faltou, onde se perdeu e o que é recuperável. Os capítulos 3 a 6 aprofundam as duas perspectivas e consolidam os pontos sensíveis numa matriz; o capítulo 7 examina cada requisito, com o histórico do TJSC desde 2020; os capítulos 8 e 9 trazem a conclusão e as recomendações. Todo critério citado remete ao Apêndice A — a referência entre colchetes, como [A.1.6], indica a entrada do apêndice.',
}

ACOMPANHAMENTO = {
    "recomendacao": 'Recomenda-se adotar, já no ciclo 2027, um <b>acompanhamento centralizado</b> do Prêmio, com um responsável por requisito em cada área, <b>medições quinzenais</b> registradas pelas próprias áreas responsáveis e <b>reports à Administração sempre que necessário</b> — e não apenas no fim do ciclo, quando a ficha do CNJ já não admite correção. Como vários períodos de apuração de 2027 já estão correndo (a maioria desde 1º/7 ou 1º/8/2026), o modelo deve estar em funcionamento ainda em dezembro de 2026.',
    "componentes": [('Gestão centralizada',
  'A gestão do Prêmio mantém a matriz de critérios, define responsáveis e prazos, consolida as medições, confere '
  'as evidências contra a exigência literal da Portaria e reporta à Administração.'),
 ('Áreas responsáveis',
  'Cada ponto focal registra o diagnóstico, o plano de ação (o quê, quem, quando, como) e, a cada quinzena, o '
  'valor do indicador, a expectativa de pontuação e um report curto da situação.'),
 ('Medição quinzenal',
  'Da abertura do período de apuração até a data-base (30/6/2027) e o envio ao CNJ (1º a 12/7/2027). Nos '
  'critérios automáticos (DataJud, MPM, Codex, SEEU, BNMP), a medição usa os dados do próprio tribunal.'),
 ('Reports à Administração',
  'Ordinário: painel mensal consolidado, com a pontuação esperada e a distância para cada selo. Extraordinário, '
  'sempre que necessário: item com margem inferior a 2% do limiar, expectativa que cai de faixa, evidência em '
  'risco ou decisão que dependa da Alta Administração (lotação, FC/CJ, quadro de TIC, designações).'),
 ('Ferramenta',
  'A plataforma de acompanhamento do Prêmio já oferece a medição do período (quinzenal ou mensal), o aviso por '
  'e-mail às unidades, a validação do critério pelo gestor e a integração com os dados do tribunal.')],
    "rotinas": ['<b>Checklist de comprovação por requisito</b>, com a exigência literal da Portaria (assinaturas, links '
 'específicos, quantidades conferidas com os arquivos) e revisão por pessoa diferente de quem preparou a '
 'evidência.',
 '<b>Acompanhamento da margem, não só do atingimento</b>: os quase acertos mostram que o indicador precisa ser '
 'lido contra o limiar a cada quinzena.',
 '<b>Leitura antecipada das mudanças de regra</b> de cada edição, com simulação do impacto sobre o resultado '
 'anterior.',
 '<b>Recursos não substituem a comprovação</b>: documentos juntados no recurso não são considerados (art. 16, § '
 '5º); a evidência precisa estar completa no envio.'],
    "teoria": ['Essas são as práticas mais modernas da teoria de avaliação de desempenho, que deixou de tratar a medição como '
 'apuração do resultado final e passou a tratá-la como processo contínuo de gestão:',
 ('Avaliação de desempenho como processo de gestão',
  'Ensslin et al. (2010) definem a avaliação de desempenho como o processo que constrói conhecimento no decisor '
  'sobre o contexto avaliado, mensura e integra seus aspectos e permite visualizar o impacto das ações e seu '
  'gerenciamento. Bourne et al. (2000) descrevem o ciclo de vida do sistema de medição — desenho, implementação, '
  'uso e atualização —, em que o uso regular das medidas é a etapa que gera resultado.'),
 ('Retorno tempestivo e melhoria contínua',
  'Neely, Gregory e Platts (1995) incluem entre os princípios dos sistemas de medição o retorno tempestivo e o '
  'estímulo à melhoria contínua; Ghalayini e Noble (1996) contrapõem as medidas tradicionais, históricas e de '
  'formato fixo, às medidas contemporâneas, frequentes e voltadas à melhoria.'),
 ('Indicadores preditivos',
  'Melnyk, Stewart e Swink (2004) distinguem as métricas de resultado das métricas preditivas e atribuem às '
  'métricas as funções de controle, comunicação e melhoria. A medição quinzenal funciona como indicador preditivo '
  'da ficha do CNJ, que só chega depois do ciclo encerrado.'),
 ('Uso da informação pelas pessoas',
  'Nudurupati et al. (2011) mostram que o êxito de um sistema de medição depende mais de como as pessoas usam as '
  'medidas do que da escolha delas; Bititci et al. (2012) descrevem a passagem do controle racional para o '
  'controle cultural e de sistemas isolados para sistemas integrados, com atenção ao setor público; '
  'Franco-Santos, Lucianetti e Bourne (2012) reúnem os efeitos dos sistemas contemporâneos sobre comportamento, '
  'capacidades e desempenho — o que recomenda usar os reports como apoio à decisão e à aprendizagem, e não como '
  'instrumento punitivo.')],
}

REFERENCIAS = ['BITITCI, U.; GARENGO, P.; DÖRFLER, V.; NUDURUPATI, S. Performance measurement: challenges for tomorrow. '
 '<i>International Journal of Management Reviews</i>, v. 14, n. 3, p. 305-327, 2012.',
 'BOURNE, M.; MILLS, J.; WILCOX, M.; NEELY, A.; PLATTS, K. Designing, implementing and updating performance '
 'measurement systems. <i>International Journal of Operations &amp; Production Management</i>, v. 20, n. 7, p. '
 '754-771, 2000.',
 'ENSSLIN, L.; GIFFHORN, E.; ENSSLIN, S. R.; PETRI, S. M.; VIANNA, W. B. Avaliação do desempenho de empresas '
 'terceirizadas com o uso da metodologia multicritério de apoio à decisão-construtivista. <i>Pesquisa '
 'Operacional</i>, v. 30, n. 1, p. 125-152, 2010.',
 'FRANCO-SANTOS, M.; LUCIANETTI, L.; BOURNE, M. Contemporary performance measurement systems: a review of their '
 'consequences and a framework for research. <i>Management Accounting Research</i>, v. 23, n. 2, p. 79-119, 2012.',
 'GHALAYINI, A. M.; NOBLE, J. S. The changing basis of performance measurement. <i>International Journal of '
 'Operations &amp; Production Management</i>, v. 16, n. 8, p. 63-80, 1996.',
 'MELNYK, S. A.; STEWART, D. M.; SWINK, M. Metrics and performance measurement in operations management: dealing '
 'with the metrics maze. <i>Journal of Operations Management</i>, v. 22, n. 3, p. 209-218, 2004.',
 'NEELY, A.; GREGORY, M.; PLATTS, K. Performance measurement system design: a literature review and research '
 'agenda. <i>International Journal of Operations &amp; Production Management</i>, v. 15, n. 4, p. 80-116, 1995.',
 'NUDURUPATI, S. S.; BITITCI, U. S.; KUMAR, V.; CHAN, F. T. S. State of the art literature review on performance '
 'measurement. <i>Computers &amp; Industrial Engineering</i>, v. 60, n. 2, p. 279-290, 2011.']
