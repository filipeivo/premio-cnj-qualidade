/**
 * Ajuda contextual: o texto de cada botão "?" das telas do Gestor do Prêmio e do Ponto Focal.
 * Um tópico diz para que serve o card/campo (`oque`) e como usá-lo em cada perfil (`gestor` e `pontoFocal`,
 * em passos curtos). `so: 'gestor'` marca o que o Ponto Focal não vê. A Central de Ajuda (/ajuda) lista
 * os tópicos por tela, na ordem deste arquivo.
 */
export type PerfilAjuda = 'gestor' | 'pontoFocal';

export interface TopicoAjuda {
  tela: string;
  titulo: string;
  oque: string;
  gestor?: string[];
  pontoFocal?: string[];
  dica?: string;
  so?: PerfilAjuda;
  /** tópico da tela inteira (aberto pelo botão "Como usar esta tela") */
  pagina?: boolean;
}

const T = {
  painel: 'Painel',
  medicao: 'Medição do período',
  periodo: 'Tela do período de medição',
  integracao: 'Integração com o tribunal',
  criterios: 'Critérios',
  criterio: 'Página do critério',
  gestao: 'Gestão do Prêmio',
  unidades: 'Unidades',
  usuarios: 'Usuários',
  publica: 'Página pública',
  perfil: 'Meu perfil',
  conceitos: 'Conceitos',
};

export const AJUDA: Record<string, TopicoAjuda> = {
  // ------------------------------------------------------------------ Conceitos
  'conceito.perfis': {
    tela: T.conceitos, titulo: 'Gestor do Prêmio e Ponto Focal',
    oque: 'O Gestor do Prêmio coordena o Prêmio CNJ de Qualidade no tribunal: cadastra as unidades, define quem responde por cada critério, configura a medição do período e valida o que as unidades registram. O Ponto Focal é o servidor de uma unidade: preenche o diagnóstico, o plano de ação e a medição dos critérios sob responsabilidade da sua unidade.',
    gestor: ['Cadastre as unidades e libere um Ponto Focal para cada uma.', 'Atribua a unidade responsável de cada critério.', 'Configure a medição do período.', 'Acompanhe, cobre e valide.'],
    pontoFocal: ['Aceite o convite recebido por e-mail e crie sua senha.', 'Abra “Meus critérios” e preencha diagnóstico e plano de ação.', 'A cada período aberto, registre a medição e clique em “Enviar medição”.'],
  },
  'conceito.pontuacao': {
    tela: T.conceitos, titulo: 'Pontuação atual, expectativa e meta',
    oque: 'Pontuação atual: quanto o critério já vale hoje, pela última medição. Expectativa final: quanto a unidade acredita que o critério valerá ao fim do período de apuração. Meta: quanto o tribunal decidiu buscar no critério. As três vão de 0 até a pontuação máxima do item no tribunal.',
    dica: 'A expectativa deve ser realista, não otimista: é ela que projeta o selo do tribunal e orienta onde o gestor vai agir.',
  },
  'conceito.situacao': {
    tela: T.conceitos, titulo: 'Situação do critério',
    oque: 'Indica o andamento do plano de ação: Não iniciado, Em andamento, Em risco (há chance real de perder pontos), Concluído ou Não se aplica (o item fica fora da pontuação máxima do tribunal).',
    pontoFocal: ['Atualize a situação sempre que o andamento mudar — “Em risco” aparece em destaque para o gestor.'],
    gestor: ['Use o filtro “Situação” na lista de critérios para achar os itens em risco.'],
  },
  'conceito.validacao': {
    tela: T.conceitos, titulo: 'Validação pelo gestor',
    oque: 'Quando diagnóstico, plano de ação, pontuação atual e expectativa estão preenchidos, o critério fica “pronto para validar”. Ao validar, o gestor confirma o conteúdo e bloqueia alterações da unidade.',
    gestor: ['Abra o critério, revise os quatro itens e clique em “Validar”.', 'Se precisar liberar correções, use “Desfazer validação”.'],
    pontoFocal: ['Preencha os quatro itens; o selo muda para “Aguardando validação”.', 'Depois de validado, peça ao gestor para desfazer a validação se precisar corrigir algo.'],
  },
  'conceito.stakeholders': {
    tela: T.conceitos, titulo: 'Stakeholders',
    oque: 'Unidades que colaboram com o critério, além da responsável (ex.: a TI que extrai o dado, a Corregedoria que edita a norma). Servem para o gestor saber a quem pedir ajuda quando a expectativa está abaixo do máximo.',
  },

  // ------------------------------------------------------------------ Painel
  'pagina.painel': {
    tela: T.painel, titulo: 'Painel', pagina: true,
    oque: 'Fotografia do tribunal (ou da sua unidade) no certame escolhido: pontuação, expectativa, selo projetado, pendências e evolução mês a mês. Ao final do certame, mostra o resultado oficial do CNJ.',
    gestor: ['Comece pelo card “Pendências do tribunal”: ele lista critérios sem unidade, prontos para validar e incompletos.', 'Confira os quatro indicadores do topo e o “Medidor de selo”.', 'Use “Pontos de atenção” e o “Mapa radial” para abrir os critérios que precisam de ação.', 'Para analisar o que cobrar e negociar, vá à “Gestão do Prêmio”.'],
    pontoFocal: ['Veja em “Minhas pendências” o que falta preencher em cada critério da sua unidade.', 'Quando houver período aberto, o aviso no topo leva direto à medição.', 'Clique em qualquer critério (tabela, mapa ou lista) para abrir a página dele.'],
    dica: 'O certame em análise é escolhido na barra superior. Os números do Ponto Focal somam apenas os critérios da unidade.',
  },
  'painel.pendencias': {
    tela: T.painel, titulo: 'Pendências',
    oque: 'Lista, por tipo, os critérios com algo por fazer. Cada nome é um link para o critério.',
    gestor: ['“Sem unidade responsável”: atribua a unidade na lista de Critérios (coluna Responsável).', '“Prontos para validar”: abra e clique em “Validar”.', '“Incompletos”: cobre da unidade o diagnóstico, o plano, a pontuação ou a expectativa que faltam.'],
    pontoFocal: ['“Sem diagnóstico” e “Sem plano de ação”: abra o critério e clique em “Editar” no card Diagnóstico.', '“Sem expectativa final”: informe a expectativa na Medição do período.', '“Em risco”: revise o plano de ação desses itens.'],
  },
  'painel.pontuacao': {
    tela: T.painel, titulo: 'Pontuação atual',
    oque: 'Soma dos pontos já conquistados, pela última medição de cada critério, sobre o total de pontos possíveis no tribunal (já com o teto de cada requisito). No resultado final, é a pontuação oficial do CNJ, com penalidades e pontos extras.',
  },
  'painel.expectativa': {
    tela: T.painel, titulo: 'Expectativa de pontuação final',
    oque: 'Soma das expectativas informadas pelas unidades: quanto o tribunal espera ter ao fim do certame. A “meta somada” é a soma das metas definidas nos critérios.',
    dica: 'Expectativa abaixo da meta indica onde o plano de ação precisa ser reforçado.',
  },
  'painel.selo': {
    tela: T.painel, titulo: 'Selo hoje → projetado', so: 'gestor',
    oque: '“Hoje” é o selo que a pontuação atual alcançaria; “projetado” é o selo da expectativa. Usa o limiar percentual da categoria do tribunal; a colocação alternativa do regulamento só entra no resultado oficial.',
  },
  'painel.criteriosUnidade': {
    tela: T.painel, titulo: 'Critérios da unidade', so: 'pontoFocal',
    oque: 'Quantos critérios estão sob responsabilidade da sua unidade e quantos já estão concluídos ou em risco.',
  },
  'painel.comMedicao': {
    tela: T.painel, titulo: 'Critérios com medição',
    oque: 'Quantos critérios já têm ao menos uma medição registrada. Critério sem medição conta zero na pontuação atual.',
  },
  'painel.medidor': {
    tela: T.painel, titulo: 'Medidor de selo', so: 'gestor',
    oque: 'Régua de 0 ao máximo com as faixas de selo do certame. Mostra onde está a pontuação atual e até onde a expectativa leva o tribunal.',
  },
  'painel.trajetoria': {
    tela: T.painel, titulo: 'Trajetória mensal',
    oque: 'Pontuação acumulada em cada mês do certame e a projeção (expectativa) até o fim. As linhas horizontais são os limiares dos selos.',
  },
  'painel.eixos': {
    tela: T.painel, titulo: 'Desempenho por eixo',
    oque: 'Para cada eixo do Prêmio: barra com os pontos obtidos, marca da expectativa e da meta, sobre o máximo do eixo. Mostra em que área o tribunal está mais longe do máximo.',
  },
  'painel.situacoes': {
    tela: T.painel, titulo: 'Situação dos planos de ação',
    oque: 'Quantos critérios estão em cada situação (não iniciado, em andamento, em risco, concluído, não se aplica), conforme marcado pelas unidades.',
  },
  'painel.relatorio': {
    tela: T.painel, titulo: 'Relatório do Prêmio', so: 'gestor',
    oque: 'PDF analítico gerado ao final do certame, depois das fichas avaliativas do CNJ: resultado, comparação com o ano anterior e com os pares, análise por requisito e recomendações para os selos.',
    gestor: ['Clique em “Baixar relatório”. Antes da publicação das fichas oficiais, o botão informa que o relatório ainda não existe.'],
  },
  'painel.radial': {
    tela: T.painel, titulo: 'Mapa radial dos critérios',
    oque: 'Cada fatia é um critério, agrupado por eixo; o preenchimento mostra o alcance (pontos sobre o máximo). Clique numa fatia para abrir o critério.',
  },
  'painel.atencao': {
    tela: T.painel, titulo: 'Pontos de atenção',
    oque: 'Critérios em risco ou com expectativa abaixo da meta, dos que mais podem perder pontos para os que menos podem. No resultado final, vira “Maiores perdas de pontos”.',
  },
  'painel.mapaCalor': {
    tela: T.painel, titulo: 'Evolução mensal por critério',
    oque: 'Mapa de calor: cada linha é um critério, cada coluna um mês. A cor indica o percentual da pontuação máxima registrado naquele mês; célula vazia = sem medição.',
  },
  'painel.minhaUnidade': {
    tela: T.painel, titulo: 'Critérios sob responsabilidade da sua unidade', so: 'pontoFocal',
    oque: 'Resumo dos seus critérios com situação, alcance, pontuação atual e expectativa. Clique numa linha para abrir o critério.',
  },
  'painel.subpremios': {
    tela: T.painel, titulo: 'Sub-prêmios', so: 'gestor',
    oque: 'Prêmios temáticos (ex.: sustentabilidade, governança) que alimentam critérios do Prêmio CNJ de Qualidade. Mostra o alcance de cada um somando os indicadores próprios.',
  },

  // ------------------------------------------------------------------ Medição do período
  'pagina.medicao': {
    tela: T.medicao, titulo: 'Medição do período', pagina: true,
    oque: 'Calendário de medições do certame. Em cada período (mensal ou quinzenal), a unidade registra a pontuação atual, a expectativa final e um feedback de cada critério, numa só tela.',
    gestor: ['Na primeira vez, clique em “Configurar medição” e defina periodicidade, data, prazo e início.', 'Em “Fonte dos critérios”, diga quais critérios vêm de forma automática (DataJud ou sistema do tribunal).', 'Durante o período, clique em “Acompanhar” para ver quem já enviou e lembrar os pendentes.'],
    pontoFocal: ['Você recebe um e-mail quando um período abre.', 'Clique em “Registrar medição” no card do período aberto.', 'Preencha todos os critérios e clique em “Enviar medição” antes do fim do prazo.'],
    dica: 'Depois do prazo, só o gestor pode reabrir o período para a sua unidade.',
  },
  'medicao.config': {
    tela: T.medicao, titulo: 'Configuração da medição', so: 'gestor',
    oque: 'Regra que gera todos os períodos do certame no tribunal: de quanto em quanto tempo se mede, em que data, por quantos dias a unidade pode registrar e a partir de quando.',
    gestor: ['Clique em “Configurar medição” (ou “Alterar”).', 'Confira a prévia das datas antes de salvar.', 'Ao salvar, só os períodos futuros ainda sem medição são gerados de novo.'],
  },
  'medicao.periodicidade': {
    tela: T.medicao, titulo: 'Periodicidade', so: 'gestor',
    oque: 'Mensal: uma medição por mês. Quinzenal: duas medições por mês. Quinzenal dá mais visibilidade, mas exige mais das unidades.',
  },
  'medicao.dataReferencia': {
    tela: T.medicao, titulo: 'Data de referência', so: 'gestor',
    oque: 'O dia em que a medição “fotografa” os critérios e em que o período abre. “Dia fixo do mês” (ex.: dia 10, último dia) ou “Dia da semana” (ex.: 1ª quarta-feira do mês).',
    dica: 'Escolha um dia útil de baixa demanda para as unidades; dias 29 a 31 viram o último dia nos meses mais curtos.',
  },
  'medicao.prazo': {
    tela: T.medicao, titulo: 'Prazo para registrar (dias)', so: 'gestor',
    oque: 'Quantos dias a unidade tem para registrar e enviar, contando a própria data de referência como 1º dia (de 1 a 15).',
    dica: 'Se o sistema avisar que dois períodos ficarão abertos ao mesmo tempo, reduza o prazo.',
  },
  'medicao.inicio': {
    tela: T.medicao, titulo: 'Medições a partir de', so: 'gestor',
    oque: 'Data a partir da qual os períodos são gerados (dentro do certame). A primeira medição é a primeira data da regra a partir deste dia.',
  },
  'medicao.aberto': {
    tela: T.medicao, titulo: 'Período aberto',
    oque: 'Período em que a medição pode ser registrada agora, com o prazo restante.',
    gestor: ['Mostra quantas unidades já enviaram. Clique em “Acompanhar” para ver o detalhe por unidade.'],
    pontoFocal: ['“Registrar medição” abre a tela para preencher seus critérios.', 'Depois de enviar, você ainda pode corrigir até o fim do prazo (“Revisar medição”).'],
  },
  'medicao.periodos': {
    tela: T.medicao, titulo: 'Lista de períodos',
    oque: 'Todos os períodos do certame: data de referência, prazo para registrar, situação (Agendado, Aberto, Reaberto, Encerrado) e envio. Clique numa linha para abrir o período.',
    gestor: ['O lápis permite mudar o prazo de um período (ex.: feriado) ou excluir um período futuro ainda sem medição.'],
    pontoFocal: ['“Não enviada” em vermelho indica período encerrado sem envio da sua unidade: fale com o gestor.'],
  },
  'medicao.prazoPeriodo': {
    tela: T.medicao, titulo: 'Abre em / Fecha em', so: 'gestor',
    oque: 'Datas de abertura e de fim do prazo deste período (o fim é inclusive). A abertura não muda depois que o período começou.',
  },
  'medicao.fontes': {
    tela: T.medicao, titulo: 'Fonte dos critérios', so: 'gestor',
    oque: 'De onde vem a pontuação atual de cada critério: Manual (a unidade digita), DataJud ou Sistema do tribunal (EPROC, PJe, SAJ, data warehouse). Nos automáticos, a unidade informa só a expectativa e o feedback.',
    gestor: ['O padrão vem do administrador do certame; troque no seletor da coluna “Fonte” quando o tribunal tiver o dado automatizado.', 'Voltar à opção “(padrão)” desfaz a alteração.'],
  },

  // ------------------------------------------------------------------ Tela do período
  'pagina.periodo': {
    tela: T.periodo, titulo: 'Medição de um período', pagina: true,
    oque: 'Registro da medição de uma data de referência: à esquerda o critério e o histórico das últimas medições, à direita os campos do período.',
    gestor: ['No card “Unidades”, veja quem enviou; clique numa unidade para ver os critérios dela.', 'Use “Lembrar pendentes” para enviar e-mail às unidades que ainda não enviaram.', '“Reabrir” devolve o período a uma unidade depois do prazo.', 'O gestor pode corrigir valores de qualquer unidade, mesmo com o período encerrado.'],
    pontoFocal: ['Preencha cada critério; cada campo é salvo sozinho ao sair dele.', 'Acompanhe a barra “Preenchimento da unidade”.', 'Clique em “Enviar medição” no topo. Critérios incompletos ficam destacados em vermelho.'],
    dica: 'Use números com vírgula (ex.: 42,5). O feedback é obrigatório: explique o que mudou desde a última medição.',
  },
  'periodo.unidades': {
    tela: T.periodo, titulo: 'Unidades', so: 'gestor',
    oque: 'Para cada unidade: quantos critérios tem no período, quantos estão preenchidos (os automáticos e os já validados não exigem preenchimento) e se já enviou.',
    gestor: ['Clique numa unidade para filtrar os critérios dela.', '“Lembrar pendentes” coloca um e-mail na fila para quem não enviou (no máximo um por dia por unidade).', '“Reabrir” define até quando a unidade pode voltar a registrar; ela é avisada por e-mail.'],
  },
  'periodo.reabrir': {
    tela: T.periodo, titulo: 'Aberto até (inclusive)', so: 'gestor',
    oque: 'Última data em que a unidade poderá registrar e enviar a medição deste período. Use “Cancelar reabertura” para desfazer.',
  },
  'periodo.progresso': {
    tela: T.periodo, titulo: 'Preenchimento',
    oque: 'Quantos critérios do período já têm todos os campos exigidos salvos. A medição só é enviada quando a barra chega ao fim.',
  },
  'periodo.criterios': {
    tela: T.periodo, titulo: 'Critérios do período',
    oque: 'Um bloco por critério: nome e indicador, histórico das três últimas medições e os campos para registrar.',
    pontoFocal: ['Clique no nome do critério para ver regras, faixas e o plano de ação.', 'A etiqueta “Fonte: DataJud/Sistema do tribunal” indica coleta automática: informe só a expectativa e o feedback.', '“Validado” indica item já conferido pelo gestor: não é preciso preencher.'],
  },
  'periodo.valorAtual': {
    tela: T.periodo, titulo: 'Valor atual do indicador',
    oque: 'Valor medido do indicador na data de referência, na unidade indicada (%, dias, quantidade…). O sistema enquadra o valor nas faixas do regulamento e calcula os pontos.',
    pontoFocal: ['Obtenha o valor na fonte indicada na página do critério (“Onde obter o valor”).', 'Nos itens Sim/Não, escolha Atendido ou Não atendido.', 'Se o campo diz “aguardando coleta”, o valor vem do DataJud ou do sistema do tribunal.'],
  },
  'periodo.valorEsperado': {
    tela: T.periodo, titulo: 'Valor esperado ao final',
    oque: 'Valor que a unidade espera que o indicador tenha ao fim do período de apuração. O sistema converte em pontos (a expectativa).',
    pontoFocal: ['Seja realista: considere o plano de ação e o tempo que resta até o fim da apuração.'],
  },
  'periodo.pontuacaoAtual': {
    tela: T.periodo, titulo: 'Pontuação atual',
    oque: 'Nos critérios sem indicador por faixas, os pontos que o critério vale hoje, de 0 ao máximo exibido na etiqueta “máx.”.',
    pontoFocal: ['Aplique as regras de medição do critério (veja a página dele) e informe os pontos.'],
  },
  'periodo.expectativa': {
    tela: T.periodo, titulo: 'Expectativa final (pts)',
    oque: 'Pontos que a unidade espera obter no critério ao fim do certame, de 0 ao máximo.',
    pontoFocal: ['Se a expectativa for menor que o máximo, explique no feedback o que impede chegar lá.'],
  },
  'periodo.feedback': {
    tela: T.periodo, titulo: 'Feedback do período',
    oque: 'Texto curto (até o limite indicado) sobre o período: o que mudou desde a última medição, causas e próximos passos. É lido pelo gestor para decidir onde agir.',
    pontoFocal: ['Exemplo: “Taxa subiu de 71% para 74% após mutirão; falta concluir 120 processos; nova força-tarefa até 15/11”.'],
  },

  // ------------------------------------------------------------------ Integração
  'integracao.tabela': {
    tela: T.integracao, titulo: 'Tabela padronizada', so: 'gestor',
    oque: 'Formato da view que a área de TI do tribunal deve criar: uma linha por critério e data, com as colunas criterio, data_referencia e valor_indicador (ou pontuacao). Só os critérios marcados com a fonte “Sistema do tribunal” recebem os dados.',
    gestor: ['Baixe o modelo (CSV), a lista de IDs dos critérios e os exemplos de SQL e entregue à TI.'],
  },
  'integracao.link': {
    tela: T.integracao, titulo: 'Link da view', so: 'gestor',
    oque: 'Endereço onde a view fica publicada (CSV, JSON ou Excel). Ligado “Ler o link todo dia”, o sistema lê às 5h30, antes da abertura dos períodos.',
    gestor: ['Cole o link, escolha formato e autenticação, e use “Testar (sem gravar)” para conferir as colunas antes de ativar.'],
  },
  'integracao.envio': {
    tela: T.integracao, titulo: 'Envio pelo sistema do tribunal', so: 'gestor',
    oque: 'Alternativa ao link quando o data warehouse não é acessível pela internet: o próprio sistema do tribunal envia a view para o endereço indicado, com um token.',
    gestor: ['Gere o token e copie-o na hora (ele não é mostrado de novo).', 'Revogue o token se ele vazar ou não for mais usado.'],
  },
  'integracao.historico': {
    tela: T.integracao, titulo: 'Histórico de leituras', so: 'gestor',
    oque: 'Últimas execuções (link, envio do tribunal e testes) com o resultado: linhas gravadas, ignoradas e rejeitadas, e os motivos.',
  },

  // ------------------------------------------------------------------ Critérios
  'pagina.criterios': {
    tela: T.criterios, titulo: 'Critérios', pagina: true,
    oque: 'Lista dos itens pontuáveis do Prêmio no certame (e, na outra aba, dos sub-prêmios), com responsável, preenchimento, alcance e pontuação.',
    gestor: ['Defina a unidade responsável de cada critério direto na coluna “Responsável”.', 'Filtre por “Prontos para validar” para validar em sequência.', 'Use “Sem unidade responsável” no filtro de unidade para achar o que falta atribuir.'],
    pontoFocal: ['Aparecem só os critérios da sua unidade.', 'A coluna “Situação” mostra, com ✅, o que já foi preenchido: diagnóstico, plano, pontuação, expectativa e validação.', 'Clique numa linha para abrir o critério e preencher.'],
  },
  'criterios.filtros': {
    tela: T.criterios, titulo: 'Busca e filtros',
    oque: 'Busque por ID, artigo ou título. Filtre por eixo (ou sub-prêmio), situação, validação e unidade responsável.',
  },
  'criterios.responsavel': {
    tela: T.criterios, titulo: 'Responsável',
    oque: 'Unidade que responde pelo critério: o Ponto Focal dela vê o item, preenche o acompanhamento e registra as medições.',
    gestor: ['Escolha a unidade no seletor; a alteração é salva na hora.', 'Ao lado da sigla aparece o nome do Ponto Focal; sem nome, a unidade ainda não tem Ponto Focal (libere em Unidades).'],
    pontoFocal: ['Só o gestor altera o responsável. Se um critério não é da sua unidade, avise o gestor.'],
  },
  'criterios.preenchimento': {
    tela: T.criterios, titulo: 'Situação do preenchimento',
    oque: 'Cinco marcas por critério: Diagnóstico, Plano de ação, Pontuação atual, Expectativa final e Validado. ✅ = feito; vazio = pendente.',
  },
  'criterios.alcance': {
    tela: T.criterios, titulo: 'Alcance, atual, expectativa e última',
    oque: 'Alcance: percentual da pontuação máxima já obtido. Atual e Expectativa em pontos (com a meta embaixo, se houver). Última: mês da medição mais recente.',
  },

  // ------------------------------------------------------------------ Página do critério
  'pagina.criterio': {
    tela: T.criterio, titulo: 'Página do critério', pagina: true,
    oque: 'Tudo sobre um item pontuável: regras do regulamento, indicador e faixas, diagnóstico, plano de ação, histórico de medições e resultado oficial.',
    gestor: ['Leia a descrição e as regras; ajuste unidade responsável, unidade da informação e meta em “Editar”.', 'Marque os stakeholders que podem ajudar.', 'Quando os quatro itens estiverem preenchidos, clique em “Validar”.'],
    pontoFocal: ['Leia a descrição, as regras de medição e a forma de comprovação.', 'Clique em “Editar” (card Diagnóstico) e preencha diagnóstico, situação, meta e plano de ação.', 'Registre pontuação e expectativa na Medição do período.', 'O selo no topo mostra o que falta até a validação.'],
  },
  'criterio.validacao': {
    tela: T.criterio, titulo: 'Validação',
    oque: '“Incompleto” lista o que falta (diagnóstico, plano, pontuação ou expectativa). “Aguardando validação”: tudo preenchido, esperando o gestor. “Validado”: conferido; a unidade não altera mais.',
    gestor: ['“Validar” confirma o conteúdo; “Desfazer validação” devolve a edição à unidade.'],
  },
  'criterio.descricao': {
    tela: T.criterio, titulo: 'Descrição e regras',
    oque: 'Texto do regulamento: o que o critério exige, como é medido, o parâmetro do ramo, a forma de comprovação e o período de referência. Também traz o link para o regulamento oficial.',
    dica: 'Leia as regras antes de escrever o diagnóstico: a maioria das perdas de ponto vem de comprovação incompleta ou fora do período.',
  },
  'criterio.indicador': {
    tela: T.criterio, titulo: 'Indicador',
    oque: 'O que o item mede e como o valor vira pontos: último valor registrado, pontuação pela faixa, próxima faixa e a tabela de faixas do ramo. Também diz o cálculo e onde obter o valor.',
    pontoFocal: ['Use “Próxima faixa” para saber quanto falta para subir de pontuação — bom insumo para o plano de ação.'],
  },
  'criterio.oficial': {
    tela: T.criterio, titulo: 'Resultado final oficial (CNJ)',
    oque: 'Nota publicada pelo CNJ na ficha avaliativa (após recursos) e o comentário do avaliador. Quando a ficha só publica a nota do grupo de itens, aparece a nota do conjunto.',
  },
  'criterio.diagnostico': {
    tela: T.criterio, titulo: 'Diagnóstico',
    oque: 'Retrato do critério no início do ciclo: pontuação atual, stakeholders e o texto do diagnóstico (onde o tribunal está e por quê).',
    pontoFocal: ['Clique em “Editar” para preencher.'],
  },
  'criterio.plano': {
    tela: T.criterio, titulo: 'Plano de ação',
    oque: 'O que será feito para chegar à meta, com a expectativa de pontuação e a distância até a meta definida.',
    pontoFocal: ['Clique em “Editar” para preencher.'],
  },
  'criterio.indicadorFichas': {
    tela: T.criterio, titulo: 'Indicador nas fichas do CNJ',
    oque: 'Valor do indicador apurado pelo CNJ em cada edição anterior, lido do comentário da ficha avaliativa do tribunal (linha azul), com a pontuação obtida no item. A faixa cinza é o intervalo entre o 1º e o 3º quartil dos tribunais do mesmo ramo e a linha tracejada, a mediana do ramo. O nome e a regra do item podem mudar entre edições: confira o trecho da ficha de cada ano.',
    pontoFocal: ['Use a série para calibrar a expectativa: veja de onde o tribunal partiu e quanto o ramo costuma alcançar.'],
  },
  'criterio.historicoIndicador': {
    tela: T.criterio, titulo: 'Histórico do indicador',
    oque: 'Valor do indicador em cada medição (linha azul) e o valor esperado ao final informado pela unidade (linha tracejada). Ao fundo, as faixas de pontuação do regulamento: quanto mais escura, mais pontos vale; o número à direita é a pontuação da faixa.',
    pontoFocal: ['Compare a linha azul com a faixa que você quer alcançar: a distância até ela é o que o plano de ação precisa entregar.'],
    gestor: ['Valor parado ou caindo com expectativa alta indica débito a cobrar da unidade.'],
  },
  'criterio.historicoPontuacao': {
    tela: T.criterio, titulo: 'Histórico de pontuação',
    oque: 'Gráfico com a pontuação de cada medição, a expectativa de pontuação final e a meta ao longo do certame.',
  },
  'criterio.historicoMedicoes': {
    tela: T.criterio, titulo: 'Histórico de medições',
    oque: 'Todas as medições do critério: data, valor do indicador, pontuação, expectativa e feedback. “Ajuste manual” indica pontuação corrigida pelo gestor, com justificativa.',
    gestor: ['O gestor pode registrar, editar e excluir medições aqui.'],
    pontoFocal: ['As medições são registradas na Medição do período, quando o período estiver aberto.'],
  },
  'criterio.subpremio': {
    tela: T.criterio, titulo: 'Indicadores do sub-prêmio',
    oque: 'Critérios próprios do sub-prêmio que compõem este item. A pontuação do item depende deles.',
  },
  'criterio.responsaveis': {
    tela: T.criterio, titulo: 'Responsáveis e histórico',
    oque: 'Unidade do critério, unidade da informação, unidade de medida, pontuação informada do ano anterior e as notas oficiais das edições anteriores do mesmo item.',
  },
  'criterio.alteracoes': {
    tela: T.criterio, titulo: 'Histórico de alterações', so: 'gestor',
    oque: 'Trilha de auditoria: quem alterou o acompanhamento, os stakeholders e as medições, quando, e o valor novo (passe o mouse para ver o anterior).',
  },
  'acomp.unidadeCriterio': {
    tela: T.criterio, titulo: 'Unidade responsável pelo critério',
    oque: 'Unidade que responde pelo item e cujo Ponto Focal preenche o acompanhamento e a medição.',
    pontoFocal: ['Definida pelo gestor do Prêmio.'],
  },
  'acomp.unidadeInformacao': {
    tela: T.criterio, titulo: 'Unidade responsável pela informação',
    oque: 'Unidade que detém o dado ou a comprovação (pode ser diferente da responsável pelo critério, ex.: a TI que extrai o número).',
    pontoFocal: ['Definida pelo gestor do Prêmio.'],
  },
  'acomp.meta': {
    tela: T.criterio, titulo: 'Meta de pontuação',
    oque: 'Quantos pontos o tribunal quer obter neste critério, de 0 ao máximo indicado. Serve de régua para a expectativa e o plano de ação.',
    pontoFocal: ['Combine a meta com o gestor; use vírgula para decimais.'],
  },
  'acomp.situacao': {
    tela: T.criterio, titulo: 'Situação atual',
    oque: 'Andamento do plano de ação: Não iniciado, Em andamento, Em risco, Concluído ou Não se aplica.',
    pontoFocal: ['Marque “Em risco” sempre que houver chance concreta de perder pontos — o gestor acompanha esses itens de perto.'],
  },
  'acomp.anterior': {
    tela: T.criterio, titulo: 'Pontuação no certame anterior',
    oque: 'Opcional. Pontos obtidos neste item na edição anterior, para comparação. Use quando o resultado do ano anterior não estiver no histórico oficial.',
  },
  'acomp.stakeholders': {
    tela: T.criterio, titulo: 'Stakeholders do critério',
    oque: 'Unidades que colaboram com o critério além da responsável. Clique no botão, marque as unidades e confirme com OK.',
  },
  'acomp.diagnostico': {
    tela: T.criterio, titulo: 'Diagnóstico inicial',
    oque: 'Onde o tribunal está hoje neste critério e por quê.',
    pontoFocal: ['Responda: qual o valor atual do indicador? O que já é feito? Quais as causas da distância até o máximo (dados, norma, sistema, pessoas)? Que evidências faltam?', 'Use a referência do Justiça em Números, quando exibida, como ponto de partida.'],
  },
  'acomp.plano': {
    tela: T.criterio, titulo: 'Plano de ação para atingimento da meta',
    oque: 'As ações para chegar à meta dentro do período de apuração.',
    pontoFocal: ['Para cada ação: o que será feito, quem faz (unidade), até quando e como será comprovado.', 'Exemplo: “1) Mutirão de baixa de processos — Secretaria Judiciária — até 30/09 — relatório do BI”.'],
  },
  'medicao.mensal': {
    tela: T.criterio, titulo: 'Registrar medição mensal', so: 'gestor',
    oque: 'Registro direto de uma medição na página do critério, por competência (mês). Nos itens com indicador, informe o valor e o sistema calcula os pontos; marque “Ajustar a pontuação manualmente” só em casos excepcionais, com justificativa.',
  },

  // ------------------------------------------------------------------ Gestão do Prêmio
  'pagina.gestao': {
    tela: T.gestao, titulo: 'Gestão do Prêmio', so: 'gestor', pagina: true,
    oque: 'Painel de decisão do gestor: onde estão os pontos, o que cobrar, o que negociar e o que decidir. Só lê os dados; não grava nada. Tem três modos: pelas medições, pelo resultado oficial do CNJ e de planejamento (antes da primeira medição).',
    gestor: ['“Visão geral”: confira débito, teto alcançável e distância dos selos.', '“Plano de ação”: siga a ordem 1) cobrar débito, 2) negociar expectativa, 3) decidir zerados.', '“Unidades” e “Stakeholders”: veja a carga e os pontos a buscar por unidade.', '“Alertas”: quedas na última medição e pontos já perdidos.'],
    dica: 'Abra o card “Como ler esta página” para as definições de débito, em jogo, perdidos e teto alcançável.',
  },
  'gestao.base': {
    tela: T.gestao, titulo: 'Base da análise', so: 'gestor',
    oque: 'Com o resultado oficial publicado, escolha entre a nota final do CNJ (após recursos) e as medições da plataforma (como estava durante o certame).',
  },
  'gestao.atual': {
    tela: T.gestao, titulo: 'Pontuação atual', so: 'gestor',
    oque: 'Soma da última medição de cada item, com o selo correspondente. O Δ é a variação desde a medição anterior.',
  },
  'gestao.expectativa': {
    tela: T.gestao, titulo: 'Expectativa final', so: 'gestor',
    oque: 'Soma das expectativas informadas e o selo projetado. Δ = variação desde a medição anterior.',
  },
  'gestao.teto': {
    tela: T.gestao, titulo: 'Teto alcançável', so: 'gestor',
    oque: 'Máximo menos os pontos já perdidos (itens com apuração encerrada e expectativa abaixo do máximo). É o limite real do tribunal neste certame.',
  },
  'gestao.debito': {
    tela: T.gestao, titulo: 'Débito', so: 'gestor',
    oque: 'Expectativa − atual: pontos planejados que ainda não foram pontuados. É o primeiro que se cobra.',
  },
  'gestao.leitura': {
    tela: T.gestao, titulo: 'Leitura do gestor', so: 'gestor',
    oque: 'Frases geradas automaticamente a partir dos números da página, com os destaques do momento.',
  },
  'gestao.selos': {
    tela: T.gestao, titulo: 'Distância dos selos', so: 'gestor',
    oque: 'Para cada selo: o limiar em pontos, quanto falta a partir da pontuação atual e da expectativa, e se ainda é alcançável pelo teto.',
  },
  'gestao.matriz': {
    tela: T.gestao, titulo: 'Enfrentamento × situação', so: 'gestor',
    oque: 'Linhas: quanto do máximo se planeja buscar — Monitorar (expectativa = máximo), Fomentar (entre zero e o máximo), Atuar (expectativa zero). Colunas: se o planejado já foi pontuado (Expectativa alcançada) ou não (Em débito). Clique numa célula para listar os itens.',
  },
  'gestao.jornada': {
    tela: T.gestao, titulo: 'Jornada da pontuação', so: 'gestor',
    oque: 'Evolução da pontuação, da expectativa e do teto alcançável em cada medição, frente aos limiares dos selos.',
  },
  'gestao.calibracao': {
    tela: T.gestao, titulo: 'Expectativa × resultado oficial', so: 'gestor',
    oque: 'Compara, item a item, a expectativa da última medição com a nota oficial: mostra onde a projeção do tribunal errou, para calibrar o próximo ciclo.',
  },
  'gestao.limiares': {
    tela: T.gestao, titulo: 'Limiares dos selos', so: 'gestor',
    oque: 'Pontos necessários para cada selo sobre o máximo do tribunal e quanto se pode deixar de fazer sem perdê-lo.',
  },
  'gestao.carga': {
    tela: T.gestao, titulo: 'Carga por unidade', so: 'gestor',
    oque: 'Pontos sob responsabilidade de cada unidade (as oito maiores). Ajuda a dimensionar o apoio a cada uma.',
  },
  'gestao.prazos': {
    tela: T.gestao, titulo: 'Apurações que terminam primeiro', so: 'gestor',
    oque: 'Itens ordenados pelo fim do período de apuração. O que não for feito até essa data vira ponto perdido: comece por eles.',
  },
  'gestao.cobrar': {
    tela: T.gestao, titulo: '1. Cobrar o débito', so: 'gestor',
    oque: 'Itens com pontuação atual abaixo da expectativa, do maior débito para o menor. A unidade já planejou esses pontos: cobre a execução.',
  },
  'gestao.negociar': {
    tela: T.gestao, titulo: '2. Negociar a expectativa', so: 'gestor',
    oque: 'Itens com expectativa acima de zero e abaixo do máximo. Pergunte à unidade o que falta para o máximo e envolva os stakeholders.',
  },
  'gestao.decidir': {
    tela: T.gestao, titulo: '3. Decidir os zerados', so: 'gestor',
    oque: 'Itens com expectativa zero. Para cada um, decida: recuperar neste ciclo, tratar como estrutural (próximo ciclo) ou contestar a regra junto ao CNJ.',
  },
  'gestao.monitorar': {
    tela: T.gestao, titulo: 'Monitorar', so: 'gestor',
    oque: 'Itens com expectativa igual ao máximo e já pontuados. Acompanhe só por exceção: quedas aparecem em Alertas.',
  },
  'gestao.unidades': {
    tela: T.gestao, titulo: 'Unidades responsáveis', so: 'gestor',
    oque: 'Pontos a buscar (débito + em jogo) por unidade responsável. Clique numa unidade para ver o plano de ação dela.',
  },
  'gestao.stakeholders': {
    tela: T.gestao, titulo: 'Stakeholders', so: 'gestor',
    oque: 'Unidades colaboradoras e os itens em que participam. Um item conta para todas as suas colaboradoras. Cadastre stakeholders na página de cada critério.',
  },
  'gestao.semStakeholder': {
    tela: T.gestao, titulo: 'Fomentar e Atuar sem stakeholder', so: 'gestor',
    oque: 'Itens que precisam de ajuda para subir a expectativa e não têm unidade colaboradora cadastrada.',
  },
  'gestao.alertas': {
    tela: T.gestao, titulo: 'Alertas e lacunas', so: 'gestor',
    oque: 'Quedas de expectativa ou de pontuação na última medição, pontos já perdidos, apurações encerradas sem expectativa e lacunas de dados (itens sem unidade, sem plano ou sem medição) que distorcem a análise.',
  },

  // ------------------------------------------------------------------ Unidades
  'pagina.unidades': {
    tela: T.unidades, titulo: 'Unidades responsáveis', so: 'gestor', pagina: true,
    oque: 'Cadastro das unidades do tribunal que respondem por critérios, o responsável (titular) de cada uma e o Ponto Focal com acesso ao sistema.',
    gestor: ['Clique em “Nova unidade” e informe sigla, nome e responsável.', 'Em “Ponto Focal”, clique em “Liberar Ponto Focal” e informe o e-mail institucional do servidor.', 'Depois, atribua os critérios à unidade na lista de Critérios.'],
    dica: 'Cada unidade tem no máximo 1 Ponto Focal ativo. Excluir uma unidade deixa os critérios dela sem responsável.',
  },
  'unidades.sigla': {
    tela: T.unidades, titulo: 'Sigla e nome', so: 'gestor',
    oque: 'Sigla curta (ex.: DGE) usada em listas e gráficos, e o nome completo da unidade (ex.: Diretoria de Gestão Estratégica).',
  },
  'unidades.responsavel': {
    tela: T.unidades, titulo: 'Responsável', so: 'gestor',
    oque: 'Titular da unidade (diretor, secretário…), com e-mail e data de início. Não precisa ter acesso ao sistema; fica registrado para histórico.',
    gestor: ['Na edição da unidade, use “Trocar responsável”: o período do atual é encerrado na véspera do início do novo.'],
  },
  'unidades.pontoFocal': {
    tela: T.unidades, titulo: 'Ponto Focal', so: 'gestor',
    oque: 'Servidor com acesso ao sistema para preencher os critérios da unidade. É convidado por e-mail e cria a própria senha.',
    gestor: ['“Liberar Ponto Focal” envia o convite; “Reenviar” manda o e-mail de novo.', 'Para trocar o Ponto Focal, inative o atual em Usuários e libere o novo.'],
  },
  'unidades.convite': {
    tela: T.unidades, titulo: 'E-mail institucional do servidor', so: 'gestor',
    oque: 'O servidor recebe neste endereço o link “Aceitar convite”: ao abrir, informa o nome e a senha, e o acesso é ativado e vinculado à unidade. Use o e-mail institucional.',
  },

  // ------------------------------------------------------------------ Usuários
  'pagina.usuarios': {
    tela: T.usuarios, titulo: 'Usuários do tribunal', so: 'gestor', pagina: true,
    oque: 'Quem tem acesso ao tribunal: cadastros aguardando aprovação, usuários ativos e inativos e convites ainda não aceitos. O tribunal pode ter até 2 gestores e 1 Ponto Focal por unidade.',
    gestor: ['Aprove cadastros pendentes vinculando cada servidor a uma unidade.', 'Inative quem saiu da unidade.', 'Para liberar um novo Ponto Focal, use “Liberar Ponto Focal por unidade”.'],
  },
  'usuarios.pendentes': {
    tela: T.usuarios, titulo: 'Aguardando aprovação', so: 'gestor',
    oque: 'Servidores que se cadastraram sozinhos. O gestor aprova os Pontos Focais (escolhendo a unidade); gestores são aprovados pela administração.',
  },
  'usuarios.lista': {
    tela: T.usuarios, titulo: 'Usuários', so: 'gestor',
    oque: 'Usuários do tribunal com papel, unidade e situação. “Editar” muda a unidade do Ponto Focal; “Inativar” bloqueia o acesso sem apagar o histórico.',
  },
  'usuarios.convites': {
    tela: T.usuarios, titulo: 'Convites abertos', so: 'gestor',
    oque: 'Convites enviados e ainda não aceitos. “Reenviar” manda o e-mail de novo; “Cancelar” invalida o link.',
  },
  'usuarios.unidade': {
    tela: T.usuarios, titulo: 'Unidade do usuário', so: 'gestor',
    oque: 'Unidade pela qual o servidor responderá. Unidades que já têm Ponto Focal ativo aparecem como “ocupada”.',
  },

  // ------------------------------------------------------------------ Página pública
  'pagina.publica': {
    tela: T.publica, titulo: 'Página pública', so: 'gestor', pagina: true,
    oque: 'Liga ou desliga a publicação dos resultados consolidados do tribunal (pontuação atual, expectativa, desempenho por eixo e evolução mensal) na página pública. Diagnósticos, planos, feedbacks, unidades e usuários nunca são publicados.',
    gestor: ['Confirme com a alta administração antes de publicar.', 'Use o interruptor para publicar ou retirar; “Abrir página pública” mostra como fica.'],
  },

  // ------------------------------------------------------------------ Perfil
  'pagina.perfil': {
    tela: T.perfil, titulo: 'Meu perfil', pagina: true,
    oque: 'Seus dados de acesso: nome, senha e verificação em duas etapas.',
    gestor: ['Mantenha o nome completo: ele aparece nos registros de validação e auditoria.', 'Ative a verificação em duas etapas para proteger a conta.'],
    pontoFocal: ['Mantenha o nome completo: ele aparece no envio das medições.', 'Use uma senha forte e, se possível, ative a verificação em duas etapas.'],
  },
  'perfil.dados': {
    tela: T.perfil, titulo: 'Dados pessoais',
    oque: 'Nome exibido no sistema, nos envios de medição e na trilha de auditoria. O e-mail de acesso não pode ser alterado aqui.',
  },
  'perfil.senha': {
    tela: T.perfil, titulo: 'Alterar senha',
    oque: 'Digite a nova senha (mínimo de 8 caracteres) duas vezes e clique em “Alterar senha”.',
  },
};

/** Tópicos visíveis para o perfil, na ordem do catálogo. */
export function topicosDoPerfil(perfil: PerfilAjuda): [string, TopicoAjuda][] {
  return Object.entries(AJUDA).filter(([, t]) => !t.so || t.so === perfil);
}

/** Passos do tópico para o perfil (o administrador vê os do gestor). */
export const passosDe = (t: TopicoAjuda, perfil: PerfilAjuda): string[] | undefined => (perfil === 'pontoFocal' ? t.pontoFocal : t.gestor);
