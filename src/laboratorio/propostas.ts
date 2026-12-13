// Catálogo das propostas do Laboratório WebGL (texto exibido na página /laboratorio).
import type { Fabrica } from './base';

export interface Proposta {
  id: string;
  titulo: string;
  onde: string;
  resumo: string;
  porque: string;
  impacto: 1 | 2 | 3 | 4 | 5;
  custo: 'Baixo' | 'Médio' | 'Alto';
  esforco: 'P' | 'M' | 'G';
  cuidados: string;
  acoes?: { id: string; rotulo: string }[];
  dicaUso: string;
  altura?: number;
  carregar: () => Promise<Fabrica>;
}

export const PROPOSTAS: Proposta[] = [
  {
    id: 'aurora', titulo: 'Aurora viva nos cabeçalhos',
    onde: 'Cabeçalho de todas as páginas internas (hoje: ilustrações .webp)',
    resumo: 'Shader de ruído fractal (fbm) desenha faixas de luz que se movem devagar à direita do título e acendem perto do cursor. Uma versão para o tema claro e outra para o escuro, com as cores da marca.',
    porque: 'Dá vida ao topo das páginas sem baixar imagens (≈ 3 KB de código no lugar de 30 ilustrações .webp) e combina automaticamente com o tema.',
    impacto: 4, custo: 'Baixo', esforco: 'P',
    cuidados: 'Pausar fora da tela e com "reduzir movimento"; manter contraste do título (a aurora fica só à direita).',
    acoes: [{ id: 'marca', rotulo: 'Paleta da marca' }, { id: 'selos', rotulo: 'Paleta dos selos' }, { id: 'sobrio', rotulo: 'Paleta sóbria' }],
    dicaUso: 'Passe o mouse sobre a faixa.', altura: 190,
    carregar: () => import('./demos/aurora').then((m) => m.aurora),
  },
  {
    id: 'mapa', titulo: 'Mapa 3D dos tribunais com colunas',
    onde: 'Painel do Administrador, Visão dos Tribunais e página pública de resultados',
    resumo: 'Brasil em relevo com uma coluna por TJ: altura = pontuação, cor = selo oficial. Gira sozinho, pode ser arrastado e mostra o tribunal ao passar o mouse. Pós-processamento com brilho (bloom).',
    porque: 'Transforma a tabela de 27+ tribunais num retrato nacional de leitura imediata; reaproveita o mapa e as capitais já usados na página de entrada.',
    impacto: 5, custo: 'Médio', esforco: 'M',
    cuidados: 'Manter a tabela ao lado (acessibilidade e leitura exata); o bloom pesa em GPUs fracas e fica só no tema escuro (no claro o fundo quase branco estoura).',
    acoes: [{ id: 'atual', rotulo: 'Atual' }, { id: 'expectativa', rotulo: 'Expectativa' }, { id: 'bloom', rotulo: 'Brilho liga/desliga' }, { id: 'replay', rotulo: 'Animar de novo' }],
    dicaUso: 'Arraste para girar; passe o mouse nas colunas.', altura: 420,
    carregar: () => import('./demos/mapa').then((m) => m.mapa),
  },
  {
    id: 'selo', titulo: 'Selo do Prêmio em 3D (material físico)',
    onde: 'Página pública (selo do tribunal), painel do gestor (selo previsto) e e-mail/relatório como imagem gerada',
    resumo: 'Medalha com metal e reflexos de ambiente (PBR + RoomEnvironment), texto gravado na borda e gema com refração real nos selos Diamante e Excelência. Gira com inércia ao arrastar.',
    porque: 'O selo é o "troféu" do Prêmio: vê-lo em 3D quando o tribunal atinge a faixa cria um momento de conquista.',
    impacto: 4, custo: 'Médio', esforco: 'M',
    cuidados: 'Gema com transmissão faz uma passada extra de renderização: usar só num selo por tela.',
    acoes: [{ id: 'prata', rotulo: 'Prata' }, { id: 'ouro', rotulo: 'Ouro' }, { id: 'diamante', rotulo: 'Diamante' }, { id: 'excelencia', rotulo: 'Excelência' }],
    dicaUso: 'Arraste para girar o selo.', altura: 380,
    carregar: () => import('./demos/selo').then((m) => m.selo),
  },
  {
    id: 'kpi', titulo: 'Indicador principal em partículas',
    onde: 'Cartão de pontuação do Painel do tribunal (número grande do topo)',
    resumo: '4.200 partículas formam o número. A cada nova medição elas se desfazem e remontam o novo valor; o cursor as empurra.',
    porque: 'Chama atenção para o número mais importante do painel e torna visível a "mudança" entre medições.',
    impacto: 4, custo: 'Baixo', esforco: 'P',
    cuidados: 'O número real continua no HTML (leitores de tela); usar só num cartão.',
    acoes: [{ id: 'medir', rotulo: 'Nova medição' }, { id: 'meta', rotulo: 'Bater 100%' }],
    dicaUso: 'Passe o mouse sobre o número.', altura: 260,
    carregar: () => import('./demos/kpi').then((m) => m.kpi),
  },
  {
    id: 'medidor', titulo: 'Medidor líquido do critério',
    onde: 'Página do critério (pontuação atual × máxima) e lista de critérios em versão mini',
    resumo: 'O nível do "líquido" sobe até a pontuação, com ondas, bolhas e cor pela situação (crítico, atenção, no alvo). Inclina levemente com o cursor.',
    porque: 'Mais expressivo que a barra de progresso e entendido sem legenda.',
    impacto: 3, custo: 'Baixo', esforco: 'P',
    cuidados: 'Cor não pode ser o único sinal: manter o texto da situação (já incluído).',
    acoes: [{ id: '0.32', rotulo: '32%' }, { id: '0.68', rotulo: '68%' }, { id: '0.94', rotulo: '94%' }],
    dicaUso: 'Mova o mouse para inclinar o líquido.', altura: 300,
    carregar: () => import('./demos/medidor').then((m) => m.medidor),
  },
  {
    id: 'confete', titulo: 'Celebração ao validar ou bater a meta',
    onde: 'Botão "Validar" do gestor, envio da medição do período e critério que chega a 100%',
    resumo: '700 confetes em uma única chamada de desenho (InstancedMesh), com gravidade, arrasto do ar e giro.',
    porque: 'Recompensa visual nos momentos de conclusão; custo zero fora desses momentos.',
    impacto: 3, custo: 'Baixo', esforco: 'P',
    cuidados: 'Só em ações do próprio usuário; desligar com "reduzir movimento".',
    acoes: [{ id: 'validar', rotulo: 'Validar critério' }, { id: 'laterais', rotulo: 'Canhões laterais' }],
    dicaUso: 'Clique em qualquer ponto do quadro.', altura: 320,
    carregar: () => import('./demos/confete').then((m) => m.confete),
  },
  {
    id: 'grade', titulo: 'Fundo de pontos reativo',
    onde: 'Fundo da tela de login (alternativa leve à constelação), telas vazias e de carregamento',
    resumo: 'Grade de pontos que acende e se afasta perto do cursor; cada clique propaga uma onda.',
    porque: 'Textura discreta e "tecnológica" que não disputa atenção com o conteúdo.',
    impacto: 3, custo: 'Baixo', esforco: 'P',
    cuidados: 'Muito sutil no tema claro de propósito; não usar atrás de tabelas.',
    dicaUso: 'Mova o mouse e clique.', altura: 280,
    carregar: () => import('./demos/grade').then((m) => m.grade),
  },
  {
    id: 'transicao', titulo: 'Transição entre páginas em shader',
    onde: 'Troca de página do menu (Painel → Critérios → Critério) e troca de certame',
    resumo: 'A tela anterior se dissolve em ruído com borda luminosa (ou varre em onda) revelando a próxima.',
    porque: 'Navegação com sensação de continuidade, típica de produtos premium.',
    impacto: 3, custo: 'Médio', esforco: 'G',
    cuidados: 'Exige capturar a tela atual (html-to-image ou View Transitions API); a alternativa leve é só a View Transitions API em CSS.',
    acoes: [{ id: 'trocar', rotulo: 'Trocar tela' }, { id: 'dissolver', rotulo: 'Dissolver' }, { id: 'varredura', rotulo: 'Varredura' }],
    dicaUso: 'Troca sozinha a cada 3 s.', altura: 340,
    carregar: () => import('./demos/transicao').then((m) => m.transicao),
  },
  {
    id: 'serie', titulo: 'Série histórica em fitas 3D',
    onde: 'Painel do Administrador (série histórica) e comparação de tribunais na página pública',
    resumo: 'Cada tribunal é uma fita (linha + área) de 2019 a 2027, desenhada progressivamente; gire para comparar e passe o mouse para destacar.',
    porque: 'Comparar 6+ séries num gráfico 2D vira "espaguete"; a profundidade separa as linhas.',
    impacto: 3, custo: 'Médio', esforco: 'M',
    cuidados: 'Leitura exata de valores é pior que em 2D: usar como visão geral, com o gráfico 2D atual ao lado.',
    acoes: [{ id: 'replay', rotulo: 'Desenhar de novo' }],
    dicaUso: 'Arraste para girar; passe o mouse nas fitas.', altura: 380,
    carregar: () => import('./demos/serie').then((m) => m.serie3d),
  },
  {
    id: 'grafo', titulo: 'Constelação do certame (eixos, requisitos e itens)',
    onde: 'Gestão do Prêmio, Regras do certame e Ajuda (visão geral da estrutura)',
    resumo: 'Cada eixo é uma estrela; requisitos e itens orbitam ao redor, com cor pela situação do item. Mostra o nome ao passar o mouse.',
    porque: 'Mostra de relance onde estão os itens críticos e como o certame se organiza — e conversa com a constelação da página de entrada.',
    impacto: 4, custo: 'Médio', esforco: 'M',
    cuidados: 'Com ~150 itens reais é preciso filtrar por eixo; clique levando ao critério.',
    dicaUso: 'Arraste para girar; passe o mouse nos pontos.', altura: 400,
    carregar: () => import('./demos/grafo').then((m) => m.grafo),
  },
];
