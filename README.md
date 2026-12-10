# Prêmio CNJ de Qualidade · Plataforma de acompanhamento

Página web para os Tribunais de Justiça registrarem e acompanharem, mês a mês, os critérios do Prêmio CNJ de Qualidade:
unidades responsáveis, meta, diagnóstico, plano de ação, medições mensais (pontuação, expectativa e feedback),
sub-prêmios, painéis gráficos e página pública opcional.

> Plataforma independente de gestão interna — não é um sistema oficial do CNJ.

## Stack (a mais simples que atende ao PRD)
- **Front-end:** Vite + Preact + TypeScript (SPA leve, ~80 KB gzip), gráficos SVG próprios, tema claro/escuro/automático.
- **Página de entrada:** three.js (WebGL2) com alternativa Canvas 2D para navegadores sem WebGL2; respeita `prefers-reduced-motion`.
- **Back-end:** Supabase (Postgres + Auth). Toda a segurança está no banco (RLS + funções `security definer`).
- **Hospedagem:** Vercel (estático, `vercel.json` com rewrites de SPA e cache de assets).

## Perfis e regras
| Perfil | Pode |
|---|---|
| Administrador | Tudo: certames, critérios (tabela fato), sub-prêmios, tribunais, aprovação de gestores |
| Gestor do Prêmio (até 2 por tribunal) | Unidades, usuários (1 por unidade), acompanhamento e medições de todos os critérios do seu tribunal, **validação** de cada critério (bloqueia a unidade; pode desfazer), página pública |
| Usuário de unidade | Vê e edita **somente** os critérios em que sua unidade é a responsável pelo critério; o painel, a lista, os resultados oficiais e o histórico mostram só esses itens. Ser apenas a “unidade da informação” não dá acesso |

Nenhum gestor/usuário acessa dados de outro tribunal, e nenhum usuário de unidade acessa itens de outra unidade (testado em `supabase/tests/rls_test.sql`).

**Administrador que também é gestor ou usuário:** vinculando o admin a um tribunal (Administração › Todos os usuários › campo *Tribunal*), ele passa a contar como um dos 2 gestores desse tribunal; vinculando-o também a uma unidade (campo *Unidade*), pode ver o sistema como usuário dela — esse vínculo é só de visualização e não ocupa a vaga da unidade. A troca fica em **Ver como: Administrador | Gestor | Usuário de unidade**; no modo escolhido o próprio banco aplica as permissões daquele perfil (`perfis.perfil_ativo`).

## Estrutura do banco (`supabase/migrations`)
1. `001_schema.sql` – tabelas, validações (pontuação ≤ máxima do ramo, competência dentro do certame, limites de usuários)
2. `002_security.sql` – RLS, cadastro via trigger em `auth.users`, RPCs (`painel`, `resultados_publicos`, aprovações, `copiar_certame`)
3. `003_seed_base.sql` – ramos da Justiça e os 27 TJs
4. `004_seed_2027.sql` – certame 2027 (Portaria CNJ 471/2025 + Anexos V–VIII da Portaria 554/2026) no registro resumido original (um critério por requisito, 2.405 pts na Justiça Estadual), detalhado por item na migração 010. Gerado por `scripts/gerar-seed.py` a partir de `supabase/data/premio_2027_resumo.json`.
5. `005_historico_granularidade.sql` – requisitos (incisos) × itens pontuáveis, vínculo histórico entre edições (`codigo_anterior` → `serie`), exceções por tribunal (`criterio_tribunais`), parâmetros por ramo, teto por requisito, faixas de selo por categoria do Art. 14 (`selo_faixas`), RPC `historico_criterio`, visão `vw_estrutura_historica` e os tribunais dos demais ramos (TRFs, TRTs, TREs, TJMs e Superiores). Recodifica 2027 no novo padrão de ID.
6. `006_seed_2026.sql` – certame 2026 (Portaria CNJ 471/2025, Anexos I–IV) na menor granularidade: 53 requisitos, 151 itens, pontuação de todos os ramos, `codigo_anterior` apontando para 2025; liga 2027 → 2026.
7. `007_seed_2025.sql` – certame 2025 (Portaria CNJ 411/2024 com a Portaria 422/2024): 56 requisitos, 149 itens, 4 selos (inclui Excelência); grava o ID 2025 nos itens equivalentes de 2026 (bancos já existentes).

8. `008_metas_por_segmento.sql` – Metas Nacionais meta a meta em todos os segmentos (composição confirmada nas fichas avaliativas do CNJ), substituindo o agrupamento provisório. Gerado por `scripts/gerar-sync-metas.py`.
9. `009_resultados_oficiais.sql` – resultado final oficial: `resultados_oficiais` (cada linha da ficha: máximo, pontuação e comentário) e `resultados_oficiais_itens` (desdobramento por item quando inequívoco); `painel`, `historico_criterio` e `resultados_publicos` passam a usar o resultado oficial quando existir; visão `vw_resultados_oficiais_totais`. Leitura restrita aos membros do tribunal.
10. `010_detalha_2027.sql` – certame 2027 na menor granularidade, como 2026: 53 requisitos, 148 itens, pontuação de todos os ramos, Metas Nacionais 2026 meta a meta por segmento e `codigo_anterior` apontando para 2026. Converte o certame existente: itens com o mesmo código são atualizados no lugar, critérios antigos sem uso são removidos (com uso, ficam inativos) e as unidades responsáveis já atribuídas passam para os novos itens do requisito.
11. `011_seed_2024.sql` – certame 2024 (Portaria CNJ 353/2023 com a Portaria 104/2024): 53 requisitos, 142 itens, Metas Nacionais 2023 por segmento, selos por ramo e porte; grava o ID 2024 nos itens equivalentes de 2025.
12. `012_seed_2023.sql` – certame 2023 (Portaria CNJ 82/2023 com a Portaria 138/2023): eixos nos arts. 5º–8º, 43 requisitos, 117 itens, Metas Nacionais 2022 por segmento, selos por colocação; grava o ID 2023 em 2024.
13. `013_seed_2022.sql` – certame 2022 (Portaria CNJ 170/2022, com o resultado das impugnações julgadas pela Comissão Avaliadora: 6 itens inativos e 2 ajustes): 52 requisitos, 173 itens, Metas Nacionais 2021; grava o ID 2022 em 2023.
14. `014_apelido_criterios.sql` – apelido curto (de preferência até 3 palavras) de cada item de 2022 a 2027, exibido como **Apelido (código)** em listas, painel, detalhe e gráficos. Base: coluna APELIDO das matrizes do TJSC; 2027 e 2022–2024 herdam o apelido do item equivalente (`codigo_anterior`), e os itens sem equivalente têm apelido próprio. Gerado por `scripts/gerar-apelidos.py` a partir de `supabase/data/apelidos_criterios.csv`.

18. `018_visao_por_unidade.sql` – visão restrita do usuário de unidade (e do admin no modo usuário): RLS e funções `painel`, `preenchimento_criterios` e `historico_criterio` devolvem só os itens em que a unidade é a responsável pelo critério; resultados oficiais, unidades e responsáveis idem. Gestor e admin continuam vendo o tribunal inteiro.
19. `019_stakeholders.sql` – stakeholders do critério: `acompanhamentos.stakeholders` (unidades do próprio tribunal, sem repetição; unidade excluída sai da lista) e a RPC `unidades_do_tribunal` (só sigla e nome), usada para escolher as unidades no diagnóstico.
20. `020_validacao_gestor.sql` – validação do critério pelo gestor: com diagnóstico, plano de ação, situação atual (≠ não iniciado) e pontuação (medição ou resultado oficial), `validar_criterio` grava data/hora e autor (`validado_em`, `validado_por`); a partir daí o usuário da unidade não altera mais o acompanhamento nem as medições (triggers). `desfazer_validacao` reabre. O painel informa a validação de cada critério.
21. `021_selos_colocacao_porte.sql` – selos pela regra completa de cada edição. Revisão de 2020–2027 contra o texto das portarias: limiares, colocações e pisos conferem, com dois ajustes comprovados pelo resultado oficial (Excelência 2023 é única no prêmio, não por ramo; Prata da Justiça Militar 2020 com mínimo de 50%). Cria `selo_faixas.escopo` (colocação contada na categoria, no ramo ou entre todos), `tribunal_portes` (porte por edição), `selos_lista_cnj` + `certames.selos_lista_fonte` (lista oficial de premiados) e `selos_concedidos` (selo de cada tribunal no resultado final, com colocação, categoria e regra atendida); funções `apurar_selos`, `gravar_selos_concedidos` e a RPC de admin `atualizar_selos_concedidos`; `resultados_publicos` passa a devolver o selo concedido e o porte da edição.
22. `022_portes_selos_oficiais.sql` – portes do Justiça em Números 2024, 2025 e 2026 (2027 provisório = JN 2026), listas oficiais de premiados de 2020 a 2026 e cálculo de `selos_concedidos`. Gerado por `scripts/gerar-selos.py` a partir de `supabase/data/portes_tribunais.json` e `supabase/data/selos_oficiais.json`.
23. `023_medicoes_quinzenais.sql` – medições quinzenais (data, pontuação, expectativa e report completo), exibidas na tabela “Medições quinzenais e feedbacks” do critério; as mensais (`medicoes`) continuam sendo a base do gráfico e do cálculo. Mesmas regras de acesso e de bloqueio após a validação.
24. `024_validacao_quatro_itens.sql` – a validação passa a exigir os 4 itens da coluna Situação da lista: Diagnóstico, Plano de Ação, Pontuação Atual e Expectativa Final (antes: Situação Atual no lugar da Expectativa). Na tela, o gestor valida no canto superior direito da página do critério (“Incompleto” enquanto faltar algo; “Validado” com a data depois); a lista mostra só o ✓ Validado.

> `005_alternar_perfil.sql` (admin vinculado a um tribunal pode alternar para o perfil de gestor) e `005_historico_granularidade.sql` vieram de branches paralelas; ambas já estão aplicadas e são independentes.

Os seeds 006, 007 e 010 a 013 são gerados por `scripts/gerar-seed-edicao.py <ano>` a partir de `supabase/data/premio_<ano>.json`; o mesmo script gera `supabase/data/premio_<ano>.xlsx` no formato da planilha-base.

## Padrão de ID e análise histórica
| Nível | Formato | Exemplo |
|---|---|---|
| Requisito | `AAAA.EIXO.AA.INCISO` | `2026.GOV.09.I` |
| Item | `AAAA.EIXO.AA.INCISO.ITEM` | `2026.GOV.09.I.a`, `2026.GOV.09.II.a1`, `2026.DAT.12.I.c7`, `2026.PRO.10.IV.m3` |

`EIXO` = GOV (art. 9º) · PRO (art. 10) · TRA (art. 11) · DAT (art. 12); `ITEM` = alínea, subitens sem ponto (a.1 → `a1`), Metas Nacionais `m1…m10`.
Cada requisito/item guarda `codigo_anterior` (a coluna “ID2025” da planilha); o banco resolve a FK e calcula `serie` = ID mais antigo da cadeia
(ex.: `2027.GOV.09.V → 2026.GOV.09.V → 2025.GOV.09.VI`, série `2025.GOV.09.VI`). Hoje: 2027 → 2026 em 145 de 148 itens; 2026 → 2025 em 118 de 150; 2025 → 2024 em 138 de 150; 2024 → 2023 em 102 de 142; 2023 → 2022 em 95 de 117. 65 itens de 2027 têm série completa de 2022 a 2027.
Para comparar edições, agrupe por `serie` (item) ou por `requisitos.serie` quando a granularidade mudar entre anos — ver `vw_estrutura_historica`
e a RPC `historico_criterio`. `copiar_certame` já cria a próxima edição com IDs do novo ano e `codigo_anterior` preenchido.

| Pontuação máxima 2027 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 825 | 780 | 140 | 660 | **2.405** |
| Justiça Federal | 645 | 660 | 140 | 640 | **2.085** |
| Justiça do Trabalho | 470 | 410 | 140 | 580 | **1.600** |
| Justiça Eleitoral | 345 | 270 | 140 | 520 | **1.275** |
| Justiça Militar Estadual | 415 | 280 | 140 | 575 | **1.410** |
| STJ / TST / STM / TSE | 295 / 295 / 295 / 285 | 260 / 220 / 230 / 160 | 140 | 480 | **1.175 / 1.135 / 1.145 / 1.065** |

| Pontuação máxima 2026 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 825 | 775 | 140 | 660 | **2.400** |
| Justiça Federal | 635 | 655 | 140 | 640 | **2.070** |
| Justiça do Trabalho | 460 | 415 | 140 | 580 | **1.595** |
| Justiça Eleitoral | 335 | 270 | 140 | 520 | **1.265** |
| Justiça Militar Estadual | 405 | 280 | 140 | 575 | **1.400** |
| STJ / TST / STM / TSE | 295 / 295 / 295 / 285 | 260 / 220 / 230 / 160 | 140 | 485 / 480 / 480 / 480 | **1.180 / 1.135 / 1.145 / 1.065** |

| Pontuação máxima 2025 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 780 | 795 | 140 | 609 | **2.324** |
| Justiça Federal | 640 | 625 | 140 | 589 | **1.994** |
| Justiça do Trabalho | 505 | 425 | 140 | 589 | **1.659** |
| Justiça Eleitoral | 415 | 280 | 140 | 472 | **1.307** |
| Justiça Militar Estadual | 495 | 290 | 140 | 507 | **1.432** |
| STJ / TST / STM / TSE | 335 / 335 / 335 / 325 | 280 / 240 / 240 / 170 | 140 | 479 / 479 / 477 / 477 | **1.234 / 1.194 / 1.192 / 1.112** |

| Pontuação máxima 2024 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 680 | 715 | 120 | 649 | **2.164** |
| Justiça Federal | 500 | 585 | 120 | 599 | **1.804** |
| Justiça do Trabalho | 405 | 425 | 120 | 569 | **1.519** |
| Justiça Eleitoral | 345 | 280 | 120 | 557 | **1.302** |
| Justiça Militar Estadual | 395 | 290 | 120 | 557 | **1.362** |
| STJ / TST / STM / TSE | 265 | 280 / 240 / 240 / 170 | 120 | 479 / 479 / 477 / 477 | **1.144 / 1.104 / 1.102 / 1.032** |

| Pontuação máxima 2023 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 410 | 615 | 120 | 580 | **1.725** |
| Justiça Federal | 340 | 535 | 120 | 560 | **1.555** |
| Justiça do Trabalho | 265 | 395 | 120 | 550 | **1.330** |
| Justiça Eleitoral | 175 | 250 | 120 | 495 | **1.040** |
| Justiça Militar Estadual | 255 | 260 | 120 | 495 | **1.130** |
| STJ / TST / STM / TSE | 165 / 165 / 165 / 145 | 240 / 210 / 210 / 170 | 120 | 405 / 400 / 405 / 405 | **930 / 895 / 900 / 840** |

| Pontuação máxima 2022 (após impugnações) | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 485 | 655 | 120 | 755 | **2.015** |
| Justiça Federal | 395 | 535 | 120 | 660 | **1.710** |
| Justiça do Trabalho | 300 | 425 | 120 | 650 | **1.495** |
| Justiça Eleitoral | 240 | 260 | 120 | 615 | **1.235** |
| Justiça Militar Estadual | 265 | 280 | 120 | 635 | **1.300** |
| STJ / TST / STM / TSE | 190 / 190 / 210 / 190 | 250 / 220 / 220 / 120 | 120 | 605 / 600 / 605 / 605 | **1.165 / 1.130 / 1.155 / 1.035** |

Selos: faixas por ramo e porte em `selo_faixas`, conforme o artigo de premiação de cada edição (art. 13 até 2023, art. 14 depois):

| Edição | Regra | Porte |
|---|---|---|
| 2020–2022 | colocação no ramo **e** pontuação acima do limiar (Diamante > 70%, Ouro > 60%, Prata > 50%; Superiores só pelo limiar); Excelência única no prêmio (> 90% em 2020, > 80% em 2021, > 85% em 2022) | não |
| 2023 | idem, com Diamante até a 5ª colocação (Estadual, Trabalho, Eleitoral); Excelência única no prêmio (> 85%) | não |
| 2024–2025 | acima do limiar **ou** até a N-ª colocação da categoria com o piso; Excelência = 1º do ramo acima de 90% (Eleitoral 95%) | Estadual, Trabalho e Eleitoral (Justiça em Números do ano) |
| 2026–2027 | idem, sem Excelência | idem |

No resultado final, o painel mostra o **selo concedido** (`selos_concedidos`): a apuração pelo regulamento (colocação no ramo/porte, limiar e piso, com penalidades) conferida com a lista oficial do CNJ, que prevalece. A apuração reproduz exatamente as listas de 2023, 2025 e 2026 e a outorga de 2020–2022; as diferenças (notas revistas em recurso em 2020–2022; Ouro do TRF4 e do TRT4 em 2024, fora da regra escrita) ficam em `observacao`. Em certame em andamento, o selo projetado usa só o limiar da categoria (“acima de”), já que a colocação depende dos demais tribunais. Depois de importar ou corrigir resultados oficiais, rode `select atualizar_selos_concedidos('<certame>')` (o `importar-fichas.py` já inclui o recálculo).
Itens marcados como “não se aplica” no acompanhamento saem da pontuação máxima (art. 7º e art. 14, § 1º).

## Resultados finais oficiais (fichas avaliativas do CNJ)
As edições já apuradas não têm medição mensal: o resultado final é importado das fichas (CSV por tribunal) com
```bash
python3 scripts/importar-fichas.py 2026 Ficha_CSV_PremioCNJ_2026.zip
```
O script gera SQL idempotente em `supabase/data/resultados_oficiais/` (fora do controle de versão: são dados de terceiros) e um relatório.
O desdobramento por item só é gravado sem ambiguidade (nota própria na ficha; dedução quando o requisito teve nota zero ou máxima;
ou nota de cada item no comentário com soma conferida). O restante fica no nível publicado, e o painel usa a nota do conjunto.
Carregado: 2025 (90 tribunais, 6.035 linhas) e 2026 (89 tribunais, 5.956 linhas); TSE não consta das fichas e o TRT16 não consta em 2026.

## Acompanhamento importado da planilha do tribunal
A PLANILHA_MESTRE do tribunal (abas MATRIZ, DIAGNÓSTICOS e MEDICOES) é carregada com
```bash
python3 scripts/importar-planilha-mestre.py 2025 TJSC PLANILHA_MESTRE.xlsx
```
O script gera SQL idempotente e um relatório em `supabase/data/acompanhamentos/` (fora do controle de versão: dados internos do tribunal).
Grava meta (expectativa final do diagnóstico), diagnóstico (situação, stakeholders e diagnóstico final; os reports quinzenais ficam só nas medições),
plano de ação (inclui o plano para a edição seguinte), situação, resultado do ano anterior e uma medição por mês (a última quinzena do mês,
com o report em até 200 caracteres) e os stakeholders (só nomes iguais à sigla de uma unidade cadastrada ou com equivalência, sem a unidade responsável; acrescenta sem apagar e não mexe em critério validado). Não altera as unidades responsáveis. Itens divididos em 1º/2º grau na planilha são somados no item oficial;
os que a planilha junta são repartidos (VII.b, VIII.b e PIDs → art. 12, VIII, b), com a regra registrada no diagnóstico.
Carregado: TJSC 2025 (144 itens, 715 medições de 03/2025 a 07/2025).

## Responsáveis das unidades
Cada unidade tem um histórico de responsáveis (`unidade_responsaveis`: nome, e-mail, início e fim), editado em
**Unidades › Editar**. *Trocar responsável* encerra o período vigente na véspera do início do novo (RPC
`trocar_responsavel_unidade`); o banco não aceita períodos sobrepostos. `unidades.responsavel` e
`email_responsavel` são preenchidos automaticamente com o responsável vigente (compatibilidade).

## E-mails de autenticação
Os links de confirmação de cadastro e de redefinição de senha apontam para `/confirmar?token_hash=…&type=…`
(modelos em Supabase › Authentication › Emails). A página só valida o link quando a pessoa clica no botão —
os filtros de segurança de e-mail dos tribunais abrem os links automaticamente e, com o link padrão do Supabase
(`{{ .ConfirmationURL }}`), gastariam o link de uso único antes da pessoa.

## Rodando localmente
```bash
cp .env.example .env.local   # preencha URL e chave anon do Supabase
npm install
npm run dev
```

## Importação mensal
Modelo CSV em **Importar resultados › Baixar modelo**. Colunas: `codigo; competencia; pontuacao; expectativa_final; feedback` (`codigo` aceita o ID anual ou a referência legal, ex.: `Art. 9º, I, a`)
(aceita .xlsx, .csv ou colar do Excel; competência em `2026-08`, `08/2026` ou `ago/2026`).
