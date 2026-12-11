# Análise de UI/UX no celular · diagnóstico e propostas

Análise: 11/12/2026, sobre o commit `ae7573c`. Nenhuma linha do app foi alterada: as correções da Fase 1 foram
**testadas injetando o CSS proposto no navegador** e medidas de novo.

## Resumo
- **Causa raiz do "encolhimento":** a barra superior não cabe na tela do celular. A página passa a ter de 577 a 640 px
  de largura e o navegador reduz tudo para caber: o conteúdo fica com **56% a 68% do tamanho** (é o que aparece no print do
  selo "Visão de gestor · voltar a administrador").
- **Efeito colateral grave:** elementos fixos seguem a largura "inflada". O modal "Nova unidade" fica com 545 px numa tela
  de 390 px, com rótulos e campos cortados; pelo mesmo mecanismo, os avisos do canto da tela saem da área visível.
- **Correção validada:** com o CSS da Fase 1, as **15 telas × 3 perfis × 2 larguras** (360 e 390 px) ficaram com
  0 px de transbordo (antes: todas as 90 transbordavam), e 6 telas do computador ficaram idênticas pixel a pixel.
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
5. Correções da Fase 1 injetadas como CSS no mesmo navegador e tudo medido de novo.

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

![Usuários antes e depois](ux-celular/comparativo-usuarios.jpg)

## 3. Problemas de UX no celular (além do transbordo)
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

## 4. Plano de correção
### Fase 1 · urgente (resolve o encolhimento) · estimativa: ~1 dia
| Item | O quê |
|---|---|
| F1.1 | Barra superior: itens encolhem, botões de ícone fixos em 44 px (CSS abaixo) |
| F1.2 | Rótulos curtos no celular: certame "2027", tribunal só a sigla, selo do modo "Gestor" / "Ponto Focal · DGE" (TSX abaixo) |
| F1.3 | Transbordos por tela da seção 2 (`flex-wrap`, selos do cabeçalho, `minmax(0, 1fr)`, barra da página pública) |
| F1.4 | Campos com 16 px em telas de toque (U4) |
| F1.5 | Rede de segurança: `.main { overflow-x: clip }`, para que um transbordo futuro não encolha a página inteira (não cria área de rolagem, então a barra fixa continua funcionando) |
| F1.6 | Teste automático: Playwright a 360 px nas rotas principais, falha se `scrollWidth > clientWidth` |

### Fase 2 · usabilidade · estimativa: ~3-4 dias
U1 (tabelas → cartões: Critérios, Unidades, Usuários, Medição), U3 (ordem do detalhe), U5 (alvos de 44 px),
U6 (modal em tela cheia), U7 (ilustração menor), U9 (abas), U11 (Painel em 2 colunas).

### Fase 3 · fluxo do Ponto Focal no celular · estimativa: ~3 dias
U2 (medição: filtro "só pendentes", itens recolhidos, "próximo pendente", progresso fixo), U10 (toque nos gráficos),
U12 (áreas seguras), U8 (fontes). Opcional: barra de navegação inferior para o Ponto Focal
(Painel · Medição · Critérios · Perfil), já que registrar a medição é a tarefa principal no celular.

## 5. Código proposto (Fase 1)
### CSS (`src/styles/global.css`)
Testado: 0 px de transbordo nas 90 combinações (15 telas × 3 perfis × 360 e 390 px), com as regras de toque ativas; no computador (1280 px), 6 telas comparadas pixel a pixel (Painel, Critérios, Usuários, Certames, Tribunais, Resultados públicos) sem nenhuma diferença.
```css
/* barra superior no celular: tudo cabe; botões de ícone com alvo de toque fixo */
@media (max-width: 900px) {
  .topbar { gap: 6px; padding: 8px 10px; padding-top: max(8px, env(safe-area-inset-top)); }
  .topbar > .btn { flex: none; }
  .topbar > .btn.icon { width: 44px; height: 44px; }
  .topbar > .select.sm { flex: 0 1 auto; min-width: 0; max-width: 45vw; text-overflow: ellipsis; }
  .badge.modo-gestor { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .badge.modo-gestor .acao { display: none; }   /* hoje só some até 640 px */
}
/* página pública: só o ícone da marca e sem o selo "Resultados públicos" (o título da página já diz) */
@media (max-width: 640px) {
  .topbar .marca-nome, .topbar .so-largo { display: none; }   /* Publico.tsx: <b class="marca-nome">, <span class="badge so-largo"> */
}
.main { overflow-x: clip; }                       /* rede de segurança (F1.5) */
.certame-partes { grid-template-columns: minmax(0, 1fr); }
@media (min-width: 1101px) { .certame-partes { grid-template-columns: minmax(220px, 1fr) minmax(0, 2.2fr); } }
@media (max-width: 760px) {
  .g2, .g3, .g4 { grid-template-columns: minmax(0, 1fr); }
  .page-head .row { flex-wrap: wrap; }
  /* selos longos do cabeçalho (ex.: "Sub-prêmio: …") quebram linha em vez de vazar */
  .page-head .badge { white-space: normal; height: auto; min-height: 22px; padding-block: 2px; }
}
/* telas de toque: sem zoom do iPhone ao focar e alvos de 44 px (F1.4 e U5) */
@media (pointer: coarse) {
  .input, .select, .textarea { font-size: 16px; }
  .btn, .select.sm, .input.sm { min-height: 44px; }
  .btn.icon { width: 44px; }
  .nav a { padding-block: 11px; }
}
```
Observação: os estilos inline dos seletores no `Shell.tsx` (`width: 'auto', maxWidth: 220`) vencem qualquer CSS. Eles devem
sair do TSX e ir para uma classe (ex.: `.topo-tribunal`, `.topo-certame`); no teste, o mesmo efeito foi obtido com `!important`.

### TSX (`src/components/Shell.tsx`)
```tsx
// lib/app.tsx: hook simples de media query
export function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => { const mq = matchMedia(q); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, [q]);
  return m;
}

// Shell.tsx
const celular = useMedia('(max-width: 900px)');
// tribunal (admin): no celular, só a sigla
<option value={t.id}>{celular ? t.sigla : `${t.sigla} — ${nomeCurto(t.nome)}`}</option>
// certame: no celular, só o ano (todos são "Prêmio CNJ de Qualidade AAAA")
<option value={c.id}>{celular ? c.ano : c.nome}{c.ativo ? '' : ' (encerrado)'}</option>
// selo do modo: no celular, rótulo curto; o texto completo fica no title e no aria-label
{modoGestor ? (celular ? 'Gestor' : 'Visão de gestor') : `${celular ? 'Ponto Focal' : 'Visão de Ponto Focal'} · ${perfil?.unidade?.sigla ?? ''}`}
```
Barra esperada a 360 px (estimativa): `☰  TJSC  2027 ▾  ···  ● Gestor  ◐`.

### Página pública (`src/pages/Publico.tsx:42-52`)
No ≤ 640 px, mostrar só o ícone da marca (sem "Prêmio CNJ de Qualidade" em 3 linhas), esconder o selo "Resultados públicos" (classes `marca-nome` e `so-largo` no CSS acima) e mostrar o certame pelo ano.

## 6. Como repetir a medição
1. Postgres 15+ com `supabase/tests/supabase_stub.sql` e as migrações, PostgREST apontando para o banco, e
   `VITE_SUPABASE_URL` para um proxy que encaminha `/rest/v1` ao PostgREST e responde `/auth/v1` com um usuário fixo.
2. Sessão gravada em `localStorage['sb-localhost-auth-token']` com um JWT assinado pelo segredo do PostgREST.
3. Para cada rota: `document.documentElement.scrollWidth > clientWidth` acusa transbordo; o elemento de origem é o que passa
   da tela sem que o pai passe e sem ancestral com rolagem própria.

O item F1.6 transforma esse roteiro num teste do CI.
