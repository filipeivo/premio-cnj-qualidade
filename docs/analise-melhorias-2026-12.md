# Análise do sistema · melhorias, desempenho, segurança, UX e banco de dados

Análise: 10/12/2026, sobre o banco até a migração 027 (commit `3444f27`). Atualizado em 10/12/2026 com o que foi implementado.
Diagrama do banco atual (após a 032): [`esquema-banco.png`](esquema-banco.png) ou [`esquema-banco.svg`](esquema-banco.svg),
gerado por `scripts/gerar-diagrama-er.py`.

## Situação da implementação

**Resumo:** as três etapas do plano e o D2 estão implementados e **em produção**. Dos 37 achados, 29 foram resolvidos,
4 em parte (S9, D7, D9, U7) e 4 ficaram fora do plano (P5, P6, U3, U8).

### O que entrou em produção
| Entrega | Itens | O que foi publicado |
|---|---|---|
| Etapa "Agora" | S1, S2, S3, S4, S5, S6, S8, D6, P2 | Migração `029_seguranca_convites_medicao.sql`; Edge Functions `convidar` (nova) e `enviar-emails` (com segredo); modelo de e-mail "Convidar usuário" do Supabase; front e `vercel.json` |
| Próximo ciclo | P1, P3, P7, D1, D4, U1, U2, U4, S7, S9, S10 (P4 já resolvido pela `028_medicao_por_tribunal`) | Migração `030_desempenho_integridade_auditoria.sql`; front (janelas, página do critério, perfil, telas do admin) |
| Depois | D3, D5, D7, D8, D10, U5, U6, CI e testes; D9 em parte | Migração `031_consistencia_dominios_exclusao.sql`; testes em `supabase/tests/` e `src/lib/*.test.ts`; `.github/workflows/ci.yml` |
| D2 | Exceções por tribunal ligadas pelo id | Migração `032_criterio_tribunais_por_id.sql`; cálculo do front e scripts de seed |
| S9 (parte) | Cadastro aberto só com e-mail institucional (`.jus.br`) — **aguarda aplicação em produção** | Migração `036_cadastro_email_institucional.sql`; formulário de cadastro |

Em cada aplicação em produção:
- **Antes:** as funções e políticas que a migração substituía foram comparadas com as do repositório (todas idênticas, nada feito direto em produção foi sobrescrito), e os dados convertidos foram copiados.
- **Durante:** a migração rodou numa transação única (a 030 e a 031 juntas em 3,7 s; a 032 em 1,4 s) e o front subiu na ordem que evita janela de erro.
- **Depois:** contagens e comportamento foram conferidos em produção (abaixo).

### Resultados medidos
| Medida | Antes | Depois | Onde |
|---|---|---|---|
| Gestor lista 112 mil medições (RLS) | 24,6 s | ~10 ms | banco de teste com 90 tribunais × 148 itens × 12 meses (P1) |
| Página pública, cálculo | 3,1 s | 0,57 s, resultado idêntico (91 tribunais, 546 pontos de série) | mesmo banco (P3) |
| Página pública com cache | — | 0,6 ms (10 minutos) | mesmo banco (P3) |
| Conversão dos stakeholders | 88 acompanhamentos com lista | 130 vínculos, igual ao esperado | produção (D1) |
| Conversão da cobertura do resultado oficial | 39.230 linhas com lista | 60.976 vínculos, igual ao esperado | produção (D1) |
| Pontuação máxima por tribunal × item | — | idêntica antes e depois nos 131.313 pares | produção (D2) |
| Medição quinzenal acima do máximo do tribunal | aceitava 40 pts num item de máximo 25 | recusa | banco de teste (D6) |

### Como foi verificado
- **Banco:** `supabase/tests/rodar.sh` aplica as 32 migrações do zero, roda `rls_test.sql` (perfis, permissões e todas as regras novas, inclusive os casos que devem falhar) e compara a saída com `rls_test.esperado`. Qualquer mudança de comportamento aparece no diff.
- **Cálculo:** 18 testes no Vitest: pontuação, indicador e a equivalência entre o cálculo do app (`score.ts`) e o do banco (`resultados_publicos`) para o TJSC e o TSE. Um controle negativo confirmou que o teste acusa a falha quando o app ignora as exceções por tribunal.
- **CI:** o GitHub Actions roda tudo isso (Postgres 17 e Node 22) a cada push; está verde na branch de produção.
- **Navegador:** a CSP foi testada com 0 violações (login com 3D, página pública, aceite de convite), e um controle negativo confirmou que o teste pega violações. As telas novas foram verificadas com um Supabase simulado em 12 checagens: pendências, aviso de descarte, foco, rascunho, conflito de versão, histórico de alterações, QR do autenticador e tela do código.

### O que fica pendente
| Item | Situação | Próximo passo |
|---|---|---|
| Teste no navegador em produção | Os fluxos novos não foram exercidos de ponta a ponta no site real, porque o ambiente de trabalho não o acessa. | Enviar e aceitar um convite; salvar um diagnóstico; abrir "Histórico de alterações"; ativar a verificação em duas etapas. |
| S9 · verificação em duas etapas | Disponível, mas depende de cada pessoa ativar. | Ativar em "Meu perfil"; o admin, depois de entrar com o código, marca "Exigir dos administradores". |
| S9 · CAPTCHA | Código pronto, desligado. | Criar o site no Cloudflare Turnstile, ligar no Supabase, definir `VITE_TURNSTILE_SITE_KEY` e acrescentar o domínio na CSP (README). |
| D7 · outros domínios | Só `perfil_ativo` virou enum; os demais seguem `text` com `check`, que já restringe os valores. | Opcional. |
| D9 · migrações | CI e testes feitos; as migrações não foram renumeradas (o histórico já aplicado em produção seria quebrado) e os seeds seguem dentro delas. | Para as próximas: um número por migração, seeds de edição separados. |
| P5, P6, U3, U7 (login), U8 | Fora do plano. | Ver as tabelas abaixo. |

### Correções que surgiram durante a implementação
- **Parâmetros do ramo:** editar um critério no admin apagava o texto de regra de cada ramo (`criterio_ramos.parametros`). Corrigido pela RPC `salvar_ramos_criterio` (P7).
- **QR do autenticador:** o SVG traz cores com `#`, que cortaria a imagem. O app agora codifica o QR antes de exibi-lo.
- **Duas migrações 028:** outra sessão aplicou `028_medicao_por_tribunal` em paralelo. A de segurança foi renumerada para 029, na ordem real de aplicação.
- **Teste dependente da collation:** o teste de RLS ordenava texto de forma diferente no CI. Agora a ordenação é explícita.

## Análise original (banco até a 027) e situação de cada item
Situação: ✅ feito · ◐ em parte · — fora do plano.

### Como a análise foi feita
- Leitura do README, da configuração (Vite, Vercel, TS) e das 33 migrações (esquema, RLS, RPCs, triggers e seeds).
- Inventário das 70 funções do banco: `security definer`, `search_path` e `grant`/`revoke` de cada uma.
- Leitura do front-end (camada de dados, cálculo da pontuação, páginas e componentes) e da Edge Function `enviar-emails`.
- `npm ci`, `tsc --noEmit` (sem erros), `vite build` (tamanho dos pacotes) e `npm audit` (0 vulnerabilidades).

### Pontos fortes (mantidos)
RLS em todas as tabelas; funções `security definer` com `search_path` fixo; regras de negócio no banco (máximo do item,
competência dentro do certame, limites de gestores e usuários, bloqueio após a validação); restrições `check`/`unique` bem usadas
(ex.: um só certame ativo); teste de isolamento entre tribunais (`supabase/tests/rls_test.sql`); SPA leve (80 KB gzip) com rotas sob demanda.

### Prioridades da análise (todas resolvidas)
1. **S2** – a unidade gravava a medição mensal fora do período e do prazo, e também nos itens de coleta automática. ✅
2. **S1** – o convite era consumido no cadastro, antes de confirmar o e-mail, e `verificar_convite` era aberta ao público. ✅
3. **S3** – a Edge Function de e-mail não tinha autenticação própria. ✅
4. **D6** – bug: a medição quinzenal ignorava o máximo específico do tribunal. ✅
5. **P2** – faltavam índices nas colunas usadas pela RLS. ✅
6. **S4/S5** – funções executáveis por qualquer usuário autenticado, uma delas expondo nome e e-mail de outros tribunais. ✅
7. **U1** – as janelas descartavam diagnóstico e plano de ação ao clicar fora. ✅

### 1. Segurança
| # | Sev. | Achado | Proposta | Situação |
|---|---|---|---|---|
| S1 | Média | `handle_new_user` ativava o perfil e consumia o convite no `signUp`, **antes** da confirmação do e-mail. `verificar_convite` (anon) dizia quais e-mails tinham convite, de qual tribunal e unidade. Quem soubesse o e-mail convidado podia se cadastrar antes, com senha própria. | Consumir o convite só na confirmação, ou convidar com `inviteUserByEmail`; `verificar_convite` só sim/não. | ✅ 029: convite pelo Supabase Auth (Edge Function `convidar`). A conta nasce sem senha e o perfil só é ativado quando a pessoa abre o link; cadastro com senha em e-mail convidado é recusado; `verificar_convite` responde só sim/não. |
| S2 | Média | A janela do período só valia em `medicoes_quinzenais`; a unidade gravava `medicoes` (base do painel) a qualquer momento. | Para a unidade, `medicoes` só leitura (preenchida pela quinzenal). | ✅ 029: o banco recusa a gravação direta da unidade; a cópia feita pela medição do período segue liberada. |
| S3 | Média | `enviar-emails` aceitava a chave anon pública; `?verificar=1` devolvia a conta Gmail. | Segredo no header e sem a conta na resposta. | ✅ 029: segredo `EMAILS_SEGREDO` enviado por `disparar_emails`, comparado em tempo constante; a conta saiu da resposta. |
| S4 | Baixa/Média | `responsavel_vigente(uuid)` devolvia nome e e-mail do responsável de qualquer unidade. | `revoke` de `authenticated`. | ✅ 029. |
| S5 | Baixa | Toda função nova nascia executável por `anon`/`authenticated`; algumas ficaram abertas sem necessidade. | Privilégio padrão sem execução e `grant` explícito. | ✅ 029: privilégio padrão alterado e 5 funções fechadas. |
| S6 | Baixa | `convites_guard` rodava só em `insert`. | Também em `update`. | ✅ 029. |
| S7 | Baixa | `resultados_publicos` era anônima e cara. | Cache. | ✅ 030 (com P3): recálculo no máximo a cada 10 minutos por certame. |
| S8 | Média | Sem CSP, HSTS nem Permissions-Policy. | CSP restritiva e HSTS. | ✅ `vercel.json`: CSP com `script-src 'self'` (o script do tema virou arquivo), HSTS, Permissions-Policy e COOP. |
| S9 | Média | Admin sem verificação em duas etapas; cadastro aberto sem CAPTCHA. | MFA com `aal2` para admins; CAPTCHA; opcionalmente só `.jus.br`. | ◐ 030: verificação em duas etapas (cadastro em "Meu perfil", código no login, exigência dos admins pelo banco). 036: cadastro aberto só com e-mail `.jus.br` (lista configurável; convites seguem livres). CAPTCHA pronto mas desligado. |
| S10 | Média | Sem trilha de auditoria; a fila de e-mails guardava endereços para sempre. | Auditoria por trigger e retenção. | ✅ 030: tabela `auditoria` (16 tabelas, antes/depois dos campos alterados), "Histórico de alterações" na página do critério e limpeza da fila após 180 dias. |

### 2. Desempenho
| # | Achado | Proposta | Situação |
|---|---|---|---|
| P1 | A RLS chamava funções **por linha** (`pode_editar` → três consultas por linha). | Valores calculados uma vez por consulta. | ✅ 030: políticas com `(select ...)` e `IN (select ...)`; 24,6 s → ~10 ms. |
| P2 | Faltavam índices em colunas de filtro e de FK. | Criar numa migração. | ✅ 029: 16 índices. |
| P3 | `resultados_publicos` fazia ~160 mil buscas por chamada. | Uma passada e cache. | ✅ 030: cálculo em conjunto (3,1 s → 0,57 s, mesmo resultado) e cache de 10 minutos, invalidado ao liberar ou ocultar a página de um tribunal. |
| P4 | `ciclos_tribunal` agregava todos os tribunais antes de filtrar. | Receber o tribunal. | ✅ Resolvido pela `028_medicao_por_tribunal`: cada período pertence a um tribunal. |
| P5 | A tela de login carrega three.js (138 KB gzip). | Formulário primeiro e 3D depois, só em desktop. | — |
| P6 | `getEstrutura` traz tudo; o cache do front não expira. | Menos colunas e revalidação ao voltar à aba. | — |
| P7 | Telas de admin com várias chamadas sem transação. | RPCs transacionais. | ✅ 030: `salvar_ramos_criterio`, `salvar_indicador` e `ativar_certame`. |

### 3. Banco de dados (boas práticas)
| # | Achado | Proposta | Situação |
|---|---|---|---|
| D1 | Listas de chaves em arrays, sem FK (`stakeholders`, `criterios`). | Tabelas associativas com FK. | ✅ 030: `acompanhamento_stakeholders` e `resultados_oficiais_cobertura`; arrays removidos; scripts de importação ajustados. |
| D2 | `criterio_tribunais` ligada pela sigla do tribunal. | `tribunal_id`. | ✅ 032: chave `(criterio_id, tribunal_id)`; 331 exceções convertidas; máximos idênticos. |
| D3 | Colunas redundantes que podiam divergir. | Derivar ou garantir consistência. | ✅ 031, mantidas pelo banco: eixo do item = do requisito; porte atual = da edição mais recente; e-mail do perfil = do Auth. O tribunal de envios e reaberturas ficou garantido pela FK composta (D4); `selos.percentual_minimo` foi documentado como limiar geral. |
| D4 | Regras feitas por trigger que o banco garante de forma declarativa. | FKs compostas e restrição de exclusão. | ✅ 030: unidade do mesmo tribunal em 6 tabelas; responsáveis sem sobreposição (`btree_gist`). |
| D5 | Duas fontes da medição; feedback cortado em 200 caracteres. | A unidade grava só a quinzenal; mesmo tipo de feedback. | ✅ 029/031: a unidade grava só a medição do período (S2); feedback da mensal em `text`, sem corte. A tabela mensal foi mantida, sem virar visão. |
| D6 | **Bug:** a quinzenal não usava o máximo do tribunal. | Usar `max_criterio_tribunal`. | ✅ 029: reproduzido e corrigido. |
| D7 | Domínios inconsistentes; `perfil_ativo` em `text`. | Padronizar. | ◐ 031: `perfil_ativo` usa `papel_t`; os demais seguem com `check`. |
| D8 | 44 exclusões em cascata, inclusive de dados de negócio. | `restrict` e inativar. | ✅ 031: 13 relações de negócio protegidas; a mensagem orienta a inativar. |
| D9 | Migrações com números repetidos, seeds e funções reescritas várias vezes. | Migrações por data, seeds separados, testes. | ◐ Testes e CI feitos; migrações não renumeradas (histórico já aplicado). |
| D10 | Pontuação calculada no front e no banco. | Uma fonte ou teste que compare. | ✅ Teste de equivalência app × banco (TJSC e TSE) no CI. |

### 4. Usabilidade e experiência do usuário
| # | Achado | Proposta | Situação |
|---|---|---|---|
| U1 | Janelas fechavam sem aviso e o texto se perdia. | Confirmação e rascunho. | ✅ Aviso "Há alterações não salvas" e rascunho do acompanhamento guardado no navegador. |
| U2 | Janelas sem foco inicial, sem prender o foco e sem devolvê-lo. | `<dialog>` nativo. | ✅ Feito no componente de janela do app (foco inicial, Tab preso, retorno do foco). |
| U3 | Exclusões com `confirm()` do navegador. | Janela própria, digitar o código no irreversível. | — (o D8 reduziu o risco: exclusão com dados é recusada) |
| U4 | O último a salvar sobrescrevia sem avisar. | Controle de versão pelo `updated_at`. | ✅ 030: recusa com "alterado por X em … às …" e o texto guardado como rascunho. |
| U5 | Dois caminhos para a mesma medição. | Um caminho só. | ✅ Só a Medição do período, para a unidade. |
| U6 | Pendências só por e-mail. | Cartão no painel. | ✅ Cartão "Pendências" (unidade e gestor), com link para cada critério. |
| U7 | Login lento em redes fracas e feedback cortado. | Ver P5 e D5. | ◐ Feedback resolvido (D5); login (P5) não. |
| U8 | Sessão não expira por inatividade. | Saída automática opcional. | — |

### 5. Qualidade e entrega
| Achado | Situação |
|---|---|
| Sem CI. | ✅ `.github/workflows/ci.yml`: tipos e build, banco do zero com teste de referência (Postgres 17) e Vitest. |
| Sem testes do front. | ✅ `src/lib/score.test.ts`, `indicador.test.ts` e `equivalencia.test.ts` (18 testes). |

### 6. Plano e execução
| Quando | Itens | Situação |
|---|---|---|
| Agora | S1, S2, S3, S4/S5, D6, P2, S8 | ✅ Em produção (029), com S6 |
| Próximo ciclo | P1, P3, P4, P7, D1, D4, U1, U4, S9, S10 | ✅ Em produção (030); S9 em parte (CAPTCHA aguarda chaves) |
| Depois | D3, D5, D7–D10, U5, U6, CI e testes | ✅ Em produção (031); D7 e D9 em parte |
| Extra | D2 | ✅ Em produção (032) |
