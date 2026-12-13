# Pesquisa: recursos WebGL para a plataforma (12/2026)

Propostas funcionando em **`/laboratorio`** (página pública, sem banco; dados ilustrativos). Cada cartão tem demo interativa,
onde aplicar, impacto, custo de GPU, esforço e cuidados, e botões **Quero / Talvez / Não** com "Copiar escolhas".

## Conclusões
1. **WebGL 2 segue como base.** O three.js tem `WebGPURenderer` com fallback automático para WebGL 2 (WebGPU em todos os
   navegadores principais desde o Safari 26). Em cenas reais reduz chamadas de desenho, mas ainda há regressões de desempenho
   relatadas. Para os efeitos propostos (leves), manter `WebGLRenderer`; reavaliar se surgirem cenas pesadas.
2. **Efeitos com melhor relação impacto × custo em painéis de dados:** fundos em shader, mapas/gráficos 3D com seleção,
   partículas para números de destaque, materiais PBR para "troféus" e bloom no tema escuro.
3. **Limite de ~16 contextos WebGL por página.** No laboratório cada cartão cria o contexto só quando visível e o descarta
   ao sair (com canvas novo a cada montagem: um canvas após `forceContextLoss` não pode ser reutilizado). No site: 1–2 canvases
   por página, ou um canvas compartilhado com `scissor`.
4. **Desempenho:** pixel ratio ≤ 2; pausa fora da tela/aba; `InstancedMesh` para muitos objetos iguais; trabalho na GPU;
   carregamento sob demanda (cada demo é um chunk de 2–21 KB; o three.js já é dependência da página de entrada).
5. **Acessibilidade/órgão público:** `prefers-reduced-motion` (começa pausado), informação nunca só no 3D (tabela/texto
   equivalente), alternativa sem WebGL, nenhum recurso externo (CSP do `vercel.json`), estilos via CSSOM (a CSP bloqueia
   atributo `style` em HTML).

## As 10 propostas
| # | Proposta | Onde | Impacto | GPU | Esforço |
|---|---|---|---|---|---|
| 1 | Aurora em shader nos cabeçalhos | `page-head` de todas as páginas | 4 | Baixo | P |
| 2 | Mapa 3D com colunas por TJ (+ bloom) | Painel do Admin, Visão dos Tribunais, Público | 5 | Médio | M |
| 3 | Selo 3D com material físico | Público, painel do gestor | 4 | Médio | M |
| 4 | KPI em partículas | Cartão de pontuação do Painel | 4 | Baixo | P |
| 5 | Medidor líquido | Página do critério | 3 | Baixo | P |
| 6 | Confete ao validar/bater meta | Validar, envio da medição | 3 | Baixo | P |
| 7 | Fundo de pontos reativo | Login, telas vazias | 3 | Baixo | P |
| 8 | Transição de página em shader | Navegação do menu | 3 | Médio | G |
| 9 | Série histórica em fitas 3D | Painel do Admin, Público | 3 | Médio | M |
| 10 | Constelação do certame | Gestão, Regras, Ajuda | 4 | Médio | M |

Recomendação para começar: **1, 4 e 6** (maior efeito, menor custo), depois **2** no Painel do Administrador.

## Limitações conhecidas das demos
- No celular, as demos com arrastar (mapa, selo, série, grafo) capturam o toque sobre o canvas; na integração, ativar o giro
  só após um toque/botão para não atrapalhar a rolagem.
- A transição (8) usa telas desenhadas; no site real depende de capturar a página (ou usar a View Transitions API em CSS).

## Fontes
- https://threejs.org/docs/pages/WebGPURenderer.html
- https://www.utsubo.com/blog/threejs-best-practices-100-tips
- https://www.reddit.com/r/threejs/comments/1vbj3ca/we_tested_webgpu_vs_webgl_in_a_real_threejs_scene/
- https://discourse.threejs.org/t/how-many-renderers-is-too-many/58774
- https://webglfundamentals.org/webgl/lessons/webgl-multiple-views.html
- https://threejsresources.com/showcase/categories/data-visualization
- https://tympanus.net/codrops/hub/tag/three-js/
- https://threejs.org/examples/
