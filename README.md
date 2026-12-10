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
| Gestor do Prêmio (até 2 por tribunal) | Unidades, usuários (1 por unidade), acompanhamento e medições de todos os critérios do seu tribunal, página pública |
| Usuário de unidade | Vê a pontuação geral do tribunal; edita apenas os critérios em que sua unidade é responsável |

Nenhum gestor/usuário acessa dados de outro tribunal (testado em `supabase/tests/rls_test.sql`).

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
14. `014_seed_2021.sql` – certame 2021 (Portaria CNJ 135/2021 com as Portarias 151/2021 e 262/2021): 42 requisitos, 135 itens (4 desconsiderados pela Comissão, inativos), Metas Nacionais 2020; grava o ID 2021 em 2022.
15. `015_seed_2020.sql` – certame 2020 (Portaria CNJ 88/2020): 41 requisitos, 80 itens (4 inativos), Metas Nacionais 2019; grava o ID 2020 em 2021.
16. `016_seed_2019.sql` – certame 2019 (Portaria CNJ 88/2019 com a errata do DJe 118/2019): 3 eixos (Governança, Produtividade, Transparência e Informação), 27 requisitos, 65 itens, selos Excelência, Melhor do Ano, Diamante, Ouro e Prata; grava o ID 2019 em 2020.
17. `017_resultados_penalidades.sql` – `resultados_oficiais.tipo` (`criterio`, `penalidade`, `bonus`): penalidades do art. 13 e pontos extras entram só no total; nota negativa admitida quando a portaria prevê desconto no próprio requisito (2024, art. 10, XV – SEEU); o painel devolve o tipo.
18. `018_correcoes_resultados_2022_2024.sql` – sincroniza em bancos existentes os critérios de 2022–2024 corrigidos pelo resultado oficial (itens retirados pela Comissão, ramos e tribunais sem o item, teto). Gerado por `scripts/gerar-sync-itens.py`.

Os seeds 006, 007 e 010 a 016 são gerados por `scripts/gerar-seed-edicao.py <ano>` a partir de `supabase/data/premio_<ano>.json`; o mesmo script gera `supabase/data/premio_<ano>.xlsx` no formato da planilha-base.

## Padrão de ID e análise histórica
| Nível | Formato | Exemplo |
|---|---|---|
| Requisito | `AAAA.EIXO.AA.INCISO` | `2026.GOV.09.I` |
| Item | `AAAA.EIXO.AA.INCISO.ITEM` | `2026.GOV.09.I.a`, `2026.GOV.09.II.a1`, `2026.DAT.12.I.c7`, `2026.PRO.10.IV.m3` |

`EIXO` = GOV (art. 9º) · PRO (art. 10) · TRA (art. 11) · DAT (art. 12); `ITEM` = alínea, subitens sem ponto (a.1 → `a1`), Metas Nacionais `m1…m10`.
Cada requisito/item guarda `codigo_anterior` (a coluna “ID2025” da planilha); o banco resolve a FK e calcula `serie` = ID mais antigo da cadeia
(ex.: `2027.GOV.09.V → 2026.GOV.09.V → 2025.GOV.09.VI`, série `2025.GOV.09.VI`). Hoje: 2027 → 2026 em 145 de 148 itens; 2022 → 2021 em 108 de 173; 2021 → 2020 em 94 de 135; 2020 → 2019 em 56 de 80; 2026 → 2025 em 118 de 150; 2025 → 2024 em 138 de 150; 2024 → 2023 em 102 de 142; 2023 → 2022 em 95 de 117. a série histórica vai de 2019 a 2027.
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

| Pontuação máxima 2021 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 385 | 450 | 120 | 720 | **1.675** |
| Justiça Federal | 345 | 360 | 120 | 625 | **1.450** |
| Justiça do Trabalho | 230 | 330 | 120 | 590 | **1.270** |
| Justiça Eleitoral | 155 | 150 | 120 | 585 | **1.010** |
| Justiça Militar Estadual | 200 | 170 | 120 | 585 | **1.075** |
| STJ / TST / STM / TSE | 135 | 160 / 130 / 150 / 100 | 120 | 565 / 560 / 565 / 565 | **980 / 945 / 970 / 920** |

| Pontuação máxima 2020 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 310 | 450 | 120 | 530 | **1.410** |
| Justiça Federal | 290 | 360 | 120 | 470 | **1.240** |
| Justiça do Trabalho | 245 | 320 | 120 | 470 | **1.155** |
| Justiça Eleitoral | 200 | 150 | 120 | 470 | **940** |
| Justiça Militar Estadual | 245 | 150 | 110 | 470 | **975** |
| STJ / TST / STM / TSE | 190 | 170 / 160 / 150 / 120 | 120 | 470 | **950 / 940 / 930 / 900** |

| Pontuação máxima 2019 | Gov. | Prod. | Transp. e Informação | Total |
|---|---:|---:|---:|---:|
| Justiça Estadual | 395 | 425 | 355 | **1.175** |
| Justiça Federal / do Trabalho | 375 | 350 | 355 | **1.080** |
| Justiça Eleitoral | 290 | 170 | 340 | **800** |
| Justiça Militar Estadual | 375 | 180 | 350 | **905** |
| STJ / TST / STM / TSE | 315 / 315 / 315 / 305 | 200 / 190 / 180 / 120 | 355 / 355 / 355 / 340 | **870 / 860 / 850 / 765** |

Selos: faixas por ramo e porte do Art. 14 da Portaria 471/2025 (comuns a 2026 e 2027) e das portarias de cada edição (2019: ranking geral de todos os tribunais + Melhor do Ano por segmento; 2020 a 2023: colocação no grupo + percentual mínimo, sem porte; 2024 e 2025: limiar, colocação alternativa e piso por ramo/porte) em `selo_faixas`; o painel usa o limiar da categoria do tribunal (“acima de”).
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

Para 2019–2021 a fonte é a planilha consolidada (aba BASE) — `python3 scripts/importar-fichas.py 2021 2021.xlsx` —, com
`supabase/data/mapa_resultados_<ano>.json` ligando cada linha aos itens. Nas planilhas o importador confere o máximo com a portaria:
máximo acima do previsto para o tribunal é reduzido, linha aplicável sem máximo entra com 0, e `ajustes_resultados_<ano>.json`
corrige linhas específicas (cada ajuste fica no campo `fonte`). Carregado: 2021 (89 tribunais, 6.537 linhas; reproduz os percentuais
oficiais) e 2020 (90 tribunais, 3.038 linhas; 81 tribunais reproduzem o percentual oficial e 9 ficam até 1,9 p.p. abaixo, sem
explicação publicada). A planilha de 2019 está corrompida (só 270 registros distintos, repetidos 9 vezes): 2019 tem só a estrutura.
2022 a 2024 (planilhas do usuário): 2022 (89 tribunais, 6.926 linhas; reproduz a 1ª divulgação oficial — 14 recursos deferidos depois
não constam da planilha), 2023 (90 tribunais, 4.712 linhas, com 1 penalidade; igual às 90 fichas oficiais) e 2024 (91 tribunais, 6.026
linhas, com 36 penalidades e 2 pontos extras; os 73 premiados conferem com o resultado oficial; o CJF, que não concorre, foi ignorado).
Nos mapas de 2024 as linhas sem alínea são separadas por regras sobre o texto do comentário, e a troca de letras do art. 9º, I nas
fichas (b/e = cargos em comissão; c/f = funções comissionadas) é corrigida no desdobramento.

## Rodando localmente
```bash
cp .env.example .env.local   # preencha URL e chave anon do Supabase
npm install
npm run dev
```

## Importação mensal
Modelo CSV em **Importar resultados › Baixar modelo**. Colunas: `codigo; competencia; pontuacao; expectativa_final; feedback` (`codigo` aceita o ID anual ou a referência legal, ex.: `Art. 9º, I, a`)
(aceita .xlsx, .csv ou colar do Excel; competência em `2026-08`, `08/2026` ou `ago/2026`).
