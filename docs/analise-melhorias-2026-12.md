# Análise do sistema · melhorias, desempenho, segurança, UX e banco de dados

Data: 10/12/2026 · Base analisada: branch `claude/gracious-cerf-ffgh1n` (commit `3444f27`), migrações 001 a 027.
Diagrama do banco: [`esquema-banco.png`](esquema-banco.png) (também em [`esquema-banco.svg`](esquema-banco.svg), com zoom sem perda).

> **Situação (10/12/2026):** as três etapas do plano foram implementadas e estão em produção. O diagrama retrata o banco após a 032
> (gerado por `scripts/gerar-diagrama-er.py`); os pontos de atenção apontados abaixo se referem ao banco até a 027.
>
> | Etapa | Itens | Onde |
> |---|---|---|
> | Agora (em produção) | S1, S2, S3, S4, S5, S6, D6, P2, S8 | `029_seguranca_convites_medicao.sql`, Edge Functions `convidar` e `enviar-emails`, front, `vercel.json` |
> | Próximo ciclo | P1, P3, P7, D1, D4, U1 (com U2), U4, S9, S10 · P4 já resolvido pela `028_medicao_por_tribunal` | `030_desempenho_integridade_auditoria.sql`, front (modal, critério, perfil, admin) |
> | Extra | D2 · exceções por tribunal ligadas por `tribunal_id` | `032_criterio_tribunais_por_id.sql`, `score.ts`, scripts de seed |
> | Depois | D3, D5, D7, D8, D10, U5, U6, CI e testes · D9 em parte (CI e testes; a renumeração das migrações não foi feita, para manter o histórico já aplicado) | `031_consistencia_dominios_exclusao.sql`, `supabase/tests/`, `src/lib/*.test.ts`, `.github/workflows/ci.yml` |
>
> Medido no banco local com 90 tribunais × 148 itens × 12 meses: listar as medições como gestor caiu de 24,6 s para ~10 ms (P1);
> a página pública, de 3,1 s para 0,6 s sem cache e 0,6 ms com cache, com resultado idêntico (P3).

## Como foi feito
- [x] Leitura do README, configuração (Vite, Vercel, TS) e das 33 migrações (esquema, RLS, RPCs, triggers e seeds).
- [x] Inventário das 70 funções do banco: `security definer`, `search_path` e `grant`/`revoke` de cada uma.
- [x] Leitura do front-end (camada de dados, cálculo da pontuação, páginas e componentes) e da Edge Function `enviar-emails`.
- [x] `npm ci` + `tsc --noEmit` (sem erros) + `vite build` (tamanho dos pacotes) + `npm audit` (0 vulnerabilidades).
- [x] Não testado: o app rodando contra o banco (o ambiente não tem as chaves do Supabase), portanto a parte de UX vem da leitura do código.

## Pontos fortes (manter)
RLS em todas as tabelas; funções `security definer` com `search_path` fixo; regras de negócio no banco (máximo do item,
competência dentro do certame, limites de gestores e usuários, bloqueio após a validação); restrições `check`/`unique` bem usadas
(ex.: um só certame ativo); teste de isolamento entre tribunais (`supabase/tests/rls_test.sql`); SPA leve (80 KB gzip) com rotas sob demanda.

## Prioridades (top 7)
1. **S2** – a unidade grava a medição mensal fora do período e do prazo, e também nos itens de coleta automática.
2. **S1** – convite consumido no cadastro, antes de confirmar o e-mail, e `verificar_convite` aberta ao público.
3. **S3** – Edge Function de e-mail sem autenticação própria.
4. **D6** – bug: a medição quinzenal ignora o máximo específico do tribunal (`criterio_tribunais`).
5. **P2** – índices que faltam nas colunas usadas pela RLS (`acompanhamentos.unidade_criterio_id` etc.).
6. **S4/S5** – funções executáveis por qualquer usuário autenticado (uma delas expõe nome e e-mail de outros tribunais).
7. **U1** – modais descartam diagnóstico e plano de ação ao clicar fora.

## 1. Segurança
| # | Sev. | Achado | Proposta |
|---|---|---|---|
| S1 | Média | `handle_new_user` ativa o perfil e consome o convite no `signUp`, **antes** da confirmação do e-mail. `verificar_convite` (anon) informa quais e-mails têm convite, de qual tribunal e unidade. Quem souber o e-mail convidado pode se cadastrar antes, com senha própria: se o dono clicar no link de confirmação, a conta ativa fica com a senha do terceiro. | Consumir o convite só quando `email_confirmed_at` for preenchido (trigger de `update` em `auth.users`) ou convidar com `auth.admin.inviteUserByEmail` (Edge Function). `verificar_convite`: devolver só verdadeiro/falso, com CAPTCHA. |
| S2 | Média | A janela do período (prazo, reabertura, fonte DataJud/tribunal) só vale em `medicoes_quinzenais`. A unidade grava `medicoes` (base do painel) a qualquer momento pela página do critério, pela importação ou direto pela API (`med_insert` = `pode_editar`). | Para a unidade, `medicoes` passa a ser só leitura (preenchida pelo trigger da quinzenal) ou recebe as mesmas regras do `medicoes_quinzenais_janela`. |
| S3 | Média | `enviar-emails` aceita qualquer JWT válido, inclusive a chave anon que está no bundle. `?verificar=1` devolve a conta Gmail e força logins SMTP, e chamadas repetidas esgotam as 5 tentativas dos e-mails com falha. | Exigir um segredo no header (gravado no Vault e enviado por `disparar_emails`) ou o JWT `service_role`, e tirar `conta` da resposta. |
| S4 | Baixa/Média | `responsavel_vigente(uuid)` (`security definer`, liberada a `authenticated`) não verifica o tribunal: devolve o nome e o e-mail do responsável de qualquer unidade (IDOR, LGPD). | `revoke` de `authenticated`: ela só é usada pelo trigger. |
| S5 | Baixa | No Supabase toda função nova nasce executável por `anon`/`authenticated`. Ficaram abertas: `vincular_historico()` (recalcula o histórico inteiro, custo de CPU), `fonte_efetiva` e `ciclo_aberto` (sem checagem de tribunal). | `alter default privileges in schema public revoke execute on functions from public, anon, authenticated;` e `grant` explícito por RPC. |
| S6 | Baixa | `convites_guard` roda só em `insert`: pelo `update`, o gestor altera unidade, e-mail ou `usado_em` de um convite sem validação. | Trigger `before insert or update`, ou política só de `insert`/`delete`. |
| S7 | Baixa | `resultados_publicos` é anônima e cara (ver P3): pode ser usada para sobrecarregar o banco. | Cache (tabela ou visão materializada) atualizado pela rotina diária. |
| S8 | Média | `vercel.json` não envia CSP, HSTS nem Permissions-Policy, e a sessão do supabase-js fica no `localStorage` (um XSS leria o token). | CSP restritiva (`script-src 'self' 'sha256-…'` para o script do tema; `connect-src` com o Supabase) e HSTS. |
| S9 | Média | Admin (acesso total) sem MFA. O cadastro é aberto, sem CAPTCHA: qualquer pessoa cria perfil pendente em qualquer tribunal. | MFA TOTP do Supabase, com `is_admin()` exigindo `aal2`; Turnstile/hCaptcha no cadastro; opcionalmente, aceitar só domínios `.jus.br`. |
| S10 | Média | Sem trilha de auditoria: só existe `updated_by`, sem o valor anterior de diagnóstico, plano, pontuação ou validação. A fila de e-mails guarda endereços para sempre. | Tabela `auditoria` por trigger (antes/depois em jsonb) e prazo de retenção para `emails_fila`. |

## 2. Desempenho
| # | Achado | Proposta |
|---|---|---|
| P1 | A RLS chama funções **por linha**: `pode_editar` → `is_admin` + `is_gestor` + `is_responsavel`, cada uma com uma consulta a `perfis`/`acompanhamentos`. Isso pesa nas listas de medições e acompanhamentos. | Envolver em `(select …)` para o Postgres calcular uma vez (initPlan) e reescrever as políticas como `tribunal_id = (select meu_tribunal())` ou `criterio_id in (select criterios_da_minha_unidade())`. |
| P2 | Faltam índices em colunas de filtro e de FK: `acompanhamentos(unidade_criterio_id)` e `(criterio_id)`, `perfis(unidade_id)` e `(lower(email))`, `convites(unidade_id)`, `resultados_oficiais` GIN em `criterios`, `subpremios(criterio_id)`, `criterios(subpremio_id)` e `(criterio_anterior_id)`, `requisitos(requisito_anterior_id)`, `medicoes(criterio_id)`. | Criar numa migração; validar com o *Index Advisor* do Supabase. |
| P3 | `resultados_publicos` monta a série com uma subconsulta correlacionada por tribunal × item × mês (cerca de 90 × 150 × 12 ≈ 160 mil buscas por chamada). | Uma passada com `distinct on`/janela por mês e resultado em cache, com `Cache-Control` na página pública. |
| P4 | `ciclos_tribunal` chama `unidades_do_ciclo` para cada período, e essa função agrega **todos** os tribunais antes de filtrar. | Receber o tribunal como parâmetro. |
| P5 | A tela de login carrega three.js: `hero3d` tem 554 KB (138 KB gzip), mais que o app inteiro (80 KB gzip). | Mostrar o formulário primeiro e carregar o 3D em `requestIdleCallback`, só em desktop e sem `saveData`; nas demais situações, usar o 2D. |
| P6 | `getEstrutura` busca `select('*')` com faixas e máximos de todos os ramos. O cache do front não expira: um usuário não vê a mudança feita por outro até recarregar a página. | Selecionar só as colunas usadas, filtrar pelo ramo do tribunal e revalidar ao voltar à aba (ou usar Realtime). |
| P7 | Telas de admin fazem várias chamadas sem transação (`delete` + `insert` em `criterio_ramos`/`criterio_faixas`; ativar certame com 2 `update`s): se uma falhar no meio, os dados ficam pela metade. | RPCs transacionais (corrige também a integridade). |

## 3. Banco de dados (boas práticas)
| # | Achado | Proposta |
|---|---|---|
| D1 | **1FN:** listas de chaves em arrays, sem FK: `acompanhamentos.stakeholders uuid[]` e `resultados_oficiais.criterios uuid[]`. A integridade depende de triggers. | Tabelas associativas `acompanhamento_stakeholders(acompanhamento_id, unidade_id)` e `resultado_oficial_criterios`, com FK e `on delete`. |
| D2 | FK por chave natural: `criterio_tribunais.tribunal_sigla` → `tribunais.sigla` (é a única tabela que não usa `tribunal_id`). | Trocar por `tribunal_id uuid`. |
| D3 | **3FN / redundância** que pode divergir: `criterios.eixo_id` (já vem de `requisitos.eixo_id`), `unidades.responsavel/email_responsavel` (derivados de `unidade_responsaveis`), `tribunais.porte` × `tribunal_portes`, `perfis.email` (cópia de `auth.users`, sem sincronização), `selos.percentual_minimo` × `selo_faixas.acima_de`, `tribunal_id` em `ciclo_envios`/`ciclo_reaberturas` (já vem da unidade). | Derivar por visão ou, quando a cópia for necessária, garantir a consistência por FK composta. |
| D4 | Regras feitas por trigger que o banco garante de forma declarativa. | FK composta `(unidade_id, tribunal_id) → unidades(id, tribunal_id)` em `acompanhamentos`, `perfis`, `convites` e `ciclo_*`; `exclude using gist (unidade_id with =, daterange(inicio, fim) with &&)` para os responsáveis sem sobreposição. |
| D5 | Duas fontes da verdade para a medição: `medicoes` (mensal) é cópia da última `medicoes_quinzenais` do mês, por trigger. Na cópia, `feedback` vira `varchar(200)` e é cortado em silêncio. | `medicoes` vira visão da última quinzenal do mês, ou a unidade só grava a quinzenal (ver S2). Usar o mesmo tipo de `feedback` nas duas. |
| D6 | **Bug:** `medicoes_validar` usa `max_criterio_tribunal` (com as exceções por tribunal), mas `medicoes_quinzenais_validar` usa só `criterio_ramos`. A quinzenal aceita pontuação acima do máximo do tribunal (ou item que não se aplica a ele), e a cópia para a mensal falha com uma mensagem confusa. | Usar `max_criterio_tribunal` nas duas. |
| D7 | Domínios inconsistentes: parte são enums do Postgres (`papel_t`, `situacao_t`, `fonte_medicao_t`) e parte é `text` com `check` (`porte`, `tipo`, `origem`, `escopo`, `periodicidade`, `perfil_ativo`). | Padronizar; `perfil_ativo` deveria ser `papel_t`. |
| D8 | 44 `on delete cascade`: excluir um critério, tribunal ou certame apaga medições e acompanhamentos de todos os tribunais. | `on delete restrict` nos dados de negócio e inativação (`ativo = false`) no lugar da exclusão. |
| D9 | Manutenção das migrações: seeds com cerca de 10 mil linhas dentro das migrações, números repetidos (dois `005`, `020a–e`), `painel` reescrita 5 vezes e `resultados_publicos` 4 vezes. | Supabase CLI com migrações por data e hora, seeds separados, funções em arquivos declarativos e testes pgTAP. |
| D10 | A pontuação é calculada em dois lugares: no front (`score.ts`) e no banco (`resultados_publicos`, `apurar_selos`). | Uma fonte (RPC ou visão) ou teste automático que compare as duas. |

## 4. Usabilidade e experiência do usuário
| # | Achado | Proposta |
|---|---|---|
| U1 | Os modais (diagnóstico, plano de ação, medição) fecham com clique fora ou Esc sem aviso, e o texto longo se perde. | Pedir confirmação quando houver alteração e guardar rascunho automático (como a Medição do período já faz). |
| U2 | Acessibilidade dos modais: sem foco inicial, sem prender o foco e sem devolvê-lo ao fechar. | Usar o `<dialog>` nativo (`showModal`), que resolve as três coisas. |
| U3 | Exclusões com o `confirm()` do navegador, inclusive a de um critério, que apaga dados de todos os tribunais. | Modal próprio que explique a consequência e, para o que for irreversível, peça para digitar o código. |
| U4 | Edição simultânea: o último a salvar sobrescreve sem avisar (dois gestores no mesmo critério). | Controle otimista pelo `updated_at`, com o aviso “alterado por X às hh:mm”. |
| U5 | A unidade tem dois caminhos para a mesma medição (a mensal no critério ou na importação, e a Medição do período). | Um caminho só (o período); para a unidade, a mensal fica só para consulta. |
| U6 | As pendências só chegam por e-mail. | Tela ou cartão “Minhas pendências” no painel: diagnóstico e plano em falta, período aberto e prazo, itens a validar (gestor). |
| U7 | Login lento em redes fracas (P5) e feedback cortado em 200 caracteres sem aviso (D5). | Ver P5; contador de caracteres e o mesmo limite nas duas telas. |
| U8 | Computadores compartilhados nos tribunais: a sessão não expira por inatividade. | Saída automática opcional após N minutos sem uso. |

## 5. Qualidade e entrega
- Sem CI: nada roda `tsc`, o build ou `rls_test.sql` a cada push. Proposta: GitHub Actions com `npm run build`, `supabase db reset` e testes pgTAP (RLS e as regras S2 e D6).
- Sem testes do front: começar pelo cálculo (`score.ts`, `indicador.ts`), que é crítico e não depende de tela.

## 6. Plano sugerido
| Quando | Itens |
|---|---|
| Agora (1–2 semanas) | S1, S2, S3, S4/S5 (`revoke`), D6, P2 (índices), S8 (CSP) |
| Próximo ciclo | P1, P3, P4, P7, D1, D4, U1, U4, S9 (MFA/CAPTCHA), S10 (auditoria) |
| Depois | D3, D5, D7–D10, U5, U6, CI e testes |
