# Análise de UI/UX no celular · diagnóstico, correções e resultado

Análise: 11/12/2026, sobre o commit `ae7573c`. As três fases do plano foram implementadas no mesmo dia e verificadas
por um teste automático no CI (`npm run test:celular`).

## Situação da implementação
| Fase | Itens | Situação |
|---|---|---|
| 1 · encolhimento | F1.1-F1.6 (barra superior, rótulos curtos, transbordos por tela, campos de 16 px, rede de segurança, teste no CI) | ✅ |
| 2 · usabilidade | U1 (tabelas → cartões), U3 (ordem do detalhe), U5 (alvos de 44 px), U6 (janela que sobe do rodapé), U7 (ilustração menor), U9 (abas roláveis), U11 (Painel) | ✅ |
| 3 · Ponto Focal | U2 (medição: "Pendentes", blocos de 30, barra fixa com "Próximo pendente" e "Enviar"), U10 (dica dos gráficos fecha ao tocar fora), U12 (áreas seguras), U8 (letras de 12 px) | ✅ |

### Resultado medido (tela de 390 px; antes → depois)
| Tela | Largura da página | Alvos de toque < 40 px | Campos que dão zoom no iPhone | Altura da página |
|---|---|---|---|---|
| Painel (gestor) | 577 → **390** | 27 de 28 → 4 de 30 | 2 → **0** | 7.591 → 4.568 px |
| Critérios (gestor) | 577 → **390** | 166 de 167 → 1 de 62 | 153 → **0** | 26.100 → 11.587 px (40 cartões por vez) |
| Detalhe do critério (gestor) | 577 → **390** | 42 de 44 → 4 de 44 | 2 → **0** | 9.802 → 6.058 px |
| Medição do período (gestor) | 577 → **390** | 1.052 de 1.314 → 18 de 118 | 1.292 → **0** | **231.246 → 17.338 px** (30 critérios por vez) |
| Medição do período (Ponto Focal) | 640 → **390** | 146 de 172 → 20 de 109 | 161 → **0** | 29.290 → 16.954 px |

### Como foi verificado
- **Teste automático** (`scripts/ux-celular/`, também no CI): 90 telas (15 rotas × 3 perfis × 360 e 390 px) sem transbordo,
  sem campo < 16 px e com a janela de cadastro dentro da tela. **Controle negativo:** com o CSS e a barra antigos, o mesmo teste
  acusa 182 falhas (página de 619 px, seletor de 311 px, botão de 17 px).
- **Computador sem mudança:** Painel, Critérios, Usuários, Certames, Tribunais e Resultados públicos a 1280 px comparados pixel a
  pixel com a versão anterior: nenhuma diferença.
- **Interações no celular** (Chromium com toque): menu lateral, janela de cadastro, "Próximo pendente" (rola e foca o 1º campo
  vazio), filtro "Pendentes", "Enviar" com pendências (mostra só os que faltam), "Mostrar mais"; nenhum erro de JavaScript.
- `npm run build` (tipos) e os 26 testes do Vitest passando.

### O que mudou no comportamento (também no computador)
- **Medição do período:** a lista mostra 30 critérios por vez ("Mostrar mais") e ganhou o filtro "Todos / Pendentes". Antes, o
  gestor sem unidade escolhida carregava os 430 critérios de uma vez.
- O restante só muda até 900 px de largura (celular e tablet).

### O que ficou de fora
- **Tabelas do administrador** (Tribunais, Critérios do certame, Certames, Sub-prêmios): continuam como tabela com rolagem
  horizontal dentro do card, sem alargar a página. Ficam para uma próxima rodada, se o administrador usar o celular.
- **Dicas em `title=`** (24): continuam só no mouse; não foram revisadas uma a uma.
- **Textos dos gráficos** (11 px): mantidos, para não sobrepor rótulos dos eixos.

## Diagnóstico (resumo)
- **Causa raiz do "encolhimento":** a barra superior não cabe na tela do celular. A página passa a ter de 577 a 640 px
  de largura e o navegador reduz tudo para caber: o conteúdo fica com **56% a 68% do tamanho** (é o que aparece no print do
  selo "Visão de gestor · voltar a administrador").
- **Efeito colateral grave:** elementos fixos seguem a largura "inflada". O modal "Nova unidade" fica com 545 px numa tela
  de 390 px, com rótulos e campos cortados; pelo mesmo mecanismo, os avisos do canto da tela saem da área visível.
- **Corrigido:** as **15 telas × 3 perfis × 2 larguras** (360 e 390 px) ficaram com 0 px de transbordo (antes: todas as
  90 transbordavam), e 6 telas do computador ficaram idênticas pixel a pixel.
- **Além do transbordo:** tabelas largas, páginas muito longas (a medição do período chega a 231 mil px), alvos de toque
  pequenos, zoom automático do iPhone ao tocar em campos e fontes de 11 px.

![Painel antes e depois](ux-celular/comparativo-painel.jpg)

## Como a análise foi feita
1. Banco local com as 49 migrações (`supabase/tests/supabase_stub.sql` + `supabase/migrations`), PostgREST e um
   simulador mínimo do login do Supabase.
2. Dados de teste no TJSC: admin vinculado ao tribunal e à unidade DGE (para alternar entre os 3 perfis),
   8 unidades com nomes reais, 430 acompanhamentos, 2.150 medições e um período de medição aberto.
3. Chromium emulando celular (Pixel 7, `isMobile`, toque) a **360 px** e **390 px**, e também 412, 700 e 844 px (paisagem).
4. Em cada tela e perfil, um script mediu: largura total × largura da tela, o elemento que origina o transbordo
   (ignorando o que está dentro de área com rolagem própria), alvos de toque < 40 px, textos < 12 px, campos < 16 px
   e a altura da página. Capturas de tela conferidas uma a uma.
5. Correções implementadas e tudo medido de novo, com o código real (seção Situação da implementação).

## 1. Causa raiz: a barra superior
`src/components/Shell.tsx:146-170` · `src/styles/global.css:145-150`

A barra é uma linha flex sem quebra e seus itens não encolhem:

| Item | Largura medida | Por quê |
|---|---|---|
| Seletor de certame | **311 px** | o `<select>` assume a largura da opção mais longa: "Prêmio CNJ de Qualidade 2026 (encerrado)" |
| Seletor de tribunal (admin) | 220 px | `maxWidth: 220`; opções "STJ — Superior Tribunal de Justiça" |
| Selo do modo | 119 px (gestor), 182 px (Ponto Focal); acima de 640 px ganha "· voltar a administrador" e cresce mais | `white-space: nowrap`, `flex-shrink` padrão não reduz texto |
| Botões ☰ e tema | **esmagados para 17 px** de largura | `.btn.icon` tem `width: 34px`, mas encolhe no flex: alvo de toque de 17 px |

Largura resultante da página (tela de 390 px):

| Perfil | Largura da página | Escala que o celular aplica | A 360 px |
|---|---|---|---|
| Admin | 619 px | 63% | 58% |
| Gestor (visão de gestor) | 577 px | 68% | 62% |
| Ponto Focal | 640 px | 61% | 56% |

Consequências medidas:
- **Tudo encolhe:** o navegador amplia a área da página para 577-640 px e, ao ajustá-la à tela, reduz tudo (o print enviado
  mostra isso). Os media queries continuam valendo para 360/390 px: o layout é o de celular, só que reduzido.
- **Modais cortados:** `position: fixed` usa a largura inflada. Modal "Nova unidade": 545 px numa tela de 390 px; ao focar
  o primeiro campo, a tela rola para a direita e os rótulos somem (imagem abaixo).
- **O selo do modo fica fora da tela** na escala 100%: quem está na visão de gestor não vê o aviso nem o botão de voltar.
- Em paisagem (700 e 844 px) a página ainda passa 10 px da tela, e o selo mostra o texto longo.

![Modal antes e depois](ux-celular/comparativo-modal.jpg)

## 2. Outros transbordos por tela
| Tela | Elemento | Largura | Correção |
|---|---|---|---|
| Usuários (`/usuarios`, `/admin/usuarios`) | linha de botões do cabeçalho ("Liberar gestor", "Liberar Ponto Focal por unidade") | 623 px | `.page-head .row { flex-wrap: wrap }` no ≤ 760 px (no computador a linha já cabe) |
| Detalhe do critério | selo "Sub-prêmio: Balanço da Sustentabilidade do Poder Judiciário (IDS)" | 387 px | no ≤ 760 px, selos do cabeçalho quebram linha (`white-space: normal`) |
| Admin · Certames | eixos e selos por categoria (`.certame-partes`) | 419 a 604 px | coluna `minmax(0, 1fr)` em vez de `1fr`; tabelas dentro de `.table-wrap` |
| Admin · Tribunais | cabeçalho com "Novo tribunal" | 362 px (a 360) | mesmo `flex-wrap` |
| Resultados públicos | barra própria com marca em 3 linhas (80 px de altura), certame e "Entrar" fora da tela | 611 px | marca só com o ícone no celular; certame com rótulo curto |
| Grades `.g2/.g3/.g4` | coluna única `1fr` aceita filho mais largo | — | `minmax(0, 1fr)` no ≤ 760 px |

![Critérios antes e depois](ux-celular/comparativo-criterios.jpg)

## 3. Problemas de UX no celular (além do transbordo)
Tabela do diagnóstico original; o que foi feito em cada item está na seção 4.

Severidade: **Alta** atrapalha a tarefa · **Média** cansa ou confunde · **Baixa** acabamento.

| # | Problema | Evidência | Proposta | Sev. |
|---|---|---|---|---|
| U1 | **Tabelas largas com rolagem lateral** | Critérios: 8 colunas, 976 px; Unidades: coluna "Ponto Focal" cortada ("Libe…"); Usuários: botão "Aprovar" cortado; "Resultados anteriores" do critério com a 1ª coluna espremida | No ≤ 760 px, cada linha vira um cartão: título + situação + atual/expectativa numa linha; colunas secundárias (Eixo, Alcance, Última) dentro do cartão ou ocultas | Alta |
| U2 | **Páginas longas demais** | Medição do período (gestor, sem unidade escolhida): **231.246 px ≈ 300 telas**, 430 itens e 1.292 campos; Ponto Focal (54 itens): 29.290 px ≈ 38 telas; Critérios: 26.100 px; Painel: 7.591 px | Medição: abrir já filtrada por unidade, filtro "só pendentes", itens recolhidos mostrando só o que falta, botão fixo "próximo pendente" e barra de progresso fixa | Alta |
| U3 | **Ordem do detalhe do critério** | Descrição e regras ocupam ~4 telas antes de Diagnóstico, Plano de ação e "Registrar medição" | No celular, Descrição começa recolhida; pontuação, Diagnóstico, Plano e "Registrar medição" sobem | Alta |
| U4 | **Zoom automático do iPhone ao tocar em campos** | Campos com 13-14 px (`.input`, `.select.sm`); 1.292 só na medição do período. O Safari amplia ao focar campo < 16 px e a página fica ampliada: outra causa de "página distorcida" | `@media (pointer: coarse)`: campos com 16 px | Alta |
| U5 | **Alvos de toque pequenos** | 80-99% dos elementos clicáveis com < 40 px por tela (botões 34 px, `.sm` 28 px, seletores 30 px, abas 26 px); ☰ e tema com 17 px; links das pendências colados um no outro | `@media (pointer: coarse)`: mínimo 44 px (botões, seletores, abas, itens do menu); pendências como lista, um item por linha | Alta |
| U6 | **Modais no celular** | Cartão com margem de 6vh, rodapé ("Salvar") rola junto com o conteúdo | No ≤ 640 px: janela de baixo para cima (bottom sheet) ou tela cheia, com cabeçalho e rodapé fixos e `max-height: 100dvh` | Média |
| U7 | **Ilustração do cabeçalho** | ~150 px (112 px + margens) antes do título em todas as telas: ~20% da primeira tela | ≤ 480 px: 64-72 px, ou só no Painel | Média |
| U8 | **Fontes pequenas** | Selos 11,5 px, seções do menu 11 px, textos de gráficos 11 px, `.small` 12 px; Painel com 187 textos < 12 px, Critérios com 498 | Mínimo de 12 px; 13 px para texto de conteúdo no celular | Média |
| U9 | **Abas da Medição quebram em 2 linhas** | "Fonte dos critérios", "Integração com o tribunal" dentro do `.seg` | `.seg` com rolagem horizontal (`overflow-x: auto; white-space: nowrap`) ou rótulos curtos ("Fontes", "Integração") | Média |
| U10 | **Dicas só com mouse** | Gráficos usam `onMouseMove/onMouseLeave` (a dica abre ao tocar e não fecha); 24 dicas em `title=` não existem no toque | Eventos `pointer`, tocar abre/fecha, tocar fora fecha; dicas importantes como texto visível ou botão (i) | Média |
| U11 | **Painel em coluna única** | Cartões de KPI ocupam a largura toda, um abaixo do outro; mapa de calor com 147 linhas (~3.000 px) | KPIs em 2 colunas no celular; mapa de calor recolhido ou com os 20 primeiros e "ver todos" | Média |
| U12 | **Áreas seguras (notch)** | `viewport-fit=cover` declarado em `index.html`, mas nenhum `env(safe-area-inset-*)`: barra sob o notch em paisagem; avisos e "nova versão" sob a barra de gestos | `padding` com `env(safe-area-inset-*)` na barra, gaveta, toasts e aviso de versão | Baixa |
| U13 | **Cabeçalho fixo das tabelas não funciona** | `th { position: sticky }` dentro de `.table-wrap` com rolagem própria | Resolvido pelos cartões (U1) | Baixa |

**Pontos fortes (manter):** página de entrada sem transbordo; gaveta do menu com fundo, Esc e rótulos acessíveis;
modais travam a rolagem do fundo e devolvem o foco; medição do período já empilha em coluna única no ≤ 700 px;
tema claro/escuro e `100dvh`.

## 4. Onde está cada correção
| Item | Arquivos | O que foi feito |
|---|---|---|
| Barra superior (F1.1, F1.2) | `components/Shell.tsx`, `lib/app.tsx` (`useMedia`), `styles/global.css` | Até 900 px: certame pelo ano, tribunal (admin) pela sigla, selo "Gestor" / "Ponto Focal · DGE", seletores que encolhem, botões de 44 px; o botão de tema vai para o rodapé do menu lateral |
| Página pública | `pages/Publico.tsx` | Até 640 px: só o ícone da marca, sem o selo "Resultados públicos", certame pelo ano |
| Transbordos por tela (F1.3) | `global.css` | `minmax(0, 1fr)` nas grades e em `.certame-partes`; botões do cabeçalho e selos longos quebram linha |
| Zoom do iPhone e toque (F1.4, U5) | `global.css` | `@media (pointer: coarse)`: campos com 16 px; botões, seletores e menu com 44 px |
| Rede de segurança (F1.5) | `global.css` | `.main { overflow-x: clip }` |
| Teste (F1.6) | `scripts/ux-celular/`, `.github/workflows/ci.yml`, `package.json` | `npm run test:celular` |
| Tabelas → cartões (U1) | `global.css` (`.t.cartoes`), Critérios, Painel, Unidades, Usuários, Medição, Detalhe do critério, Histórico do sub-prêmio | Até 760 px cada linha vira um cartão; rótulos por `data-rot`; Critérios mostra 40 por vez |
| Detalhe do critério (U3) | `pages/CriterioDetalhe.tsx` | Até 760 px: Descrição recolhida e depois de Diagnóstico e Plano de ação |
| Janelas (U6) | `global.css` | Até 640 px: sobem do rodapé, com cabeçalho e botões fixos e rolagem só no conteúdo |
| Ilustração, abas, letras (U7, U9, U8) | `global.css` | Ilustração de 76 px até 480 px; `.seg` rolável; selos, seções do menu e legendas com 12 px |
| Painel (U11) | `pages/Dashboard.tsx`, `global.css` | Indicadores em 2 colunas; "Evolução mensal por critério" recolhida; pendências uma por linha (`components/Pendencias.tsx`) |
| Medição do período (U2) | `pages/MedicaoCiclo.tsx`, `global.css`, `components/icons.tsx` | Filtro "Todos / Pendentes", 30 por vez, barra fixa (até 900 px) com progresso, "Próximo pendente" e "Enviar"; ajuda recolhida; "Enviar" com pendências mostra só os que faltam |
| Gráficos (U10) | `components/charts/base.tsx` | A dica fecha ao tocar fora ou ao rolar |
| Áreas seguras (U12) | `global.css` | `env(safe-area-inset-*)` na barra, menu, avisos, aviso de versão, janelas e barra da medição; avisos no topo no celular |

![Medição do período antes e depois](ux-celular/comparativo-medicao.jpg)

## 5. Como repetir a medição
`npm run test:celular` (detalhes no README, seção Testes). Para ver as telas: `CAPTURAS=/tmp/telas npm run test:celular`.
O teste usa dados fictícios (`scripts/ux-celular/seed.sql`) num banco local com todas as migrações, o PostgREST e um proxy que
simula o login do Supabase (`scripts/ux-celular/servidor.mjs`); nada acessa o Supabase de produção.
