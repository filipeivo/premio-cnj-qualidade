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
4. `004_seed_2027.sql` – certame 2027 (Portaria CNJ 471/2025 + Anexos V–VIII da Portaria 554/2026): 4 eixos, 56 critérios, 2.405 pts na Justiça Estadual. Gerado por `scripts/gerar-seed.py` a partir de `supabase/data/premio_2027.json`.
5. `005_historico_granularidade.sql` – requisitos (incisos) × itens pontuáveis, vínculo histórico entre edições (`codigo_anterior` → `serie`), exceções por tribunal (`criterio_tribunais`), parâmetros por ramo, teto por requisito, faixas de selo por categoria do Art. 14 (`selo_faixas`), RPC `historico_criterio`, visão `vw_estrutura_historica` e os tribunais dos demais ramos (TRFs, TRTs, TREs, TJMs e Superiores). Recodifica 2027 no novo padrão de ID.
6. `006_seed_2026.sql` – certame 2026 (Portaria CNJ 471/2025, Anexos I–IV) na menor granularidade: 53 requisitos, 151 itens, pontuação de todos os ramos; liga 2027 → 2026. Gerado por `scripts/gerar-seed-2026.py` a partir de `supabase/data/premio_2026.json` (o mesmo script gera `supabase/data/premio_2026.xlsx`).

## Padrão de ID e análise histórica
| Nível | Formato | Exemplo |
|---|---|---|
| Requisito | `AAAA.EIXO.AA.INCISO` | `2026.GOV.09.I` |
| Item | `AAAA.EIXO.AA.INCISO.ITEM` | `2026.GOV.09.I.a`, `2026.GOV.09.II.a1`, `2026.DAT.12.I.c7`, `2026.PRO.10.IV.m3` |

`EIXO` = GOV (art. 9º) · PRO (art. 10) · TRA (art. 11) · DAT (art. 12); `ITEM` = alínea, subitens sem ponto (a.1 → `a1`), Metas Nacionais `m1…m10`.
Cada requisito/item guarda `codigo_anterior` (o “ID2025” da planilha); o banco resolve a FK e calcula `serie` = ID mais antigo da cadeia.
Para comparar edições, agrupe por `serie` (item) ou por `requisitos.serie` quando a granularidade mudar entre anos — ver `vw_estrutura_historica`
e a RPC `historico_criterio`. `copiar_certame` já cria a próxima edição com IDs do novo ano e `codigo_anterior` preenchido.

| Pontuação máxima 2026 | Gov. | Prod. | Transp. | Dados | Total |
|---|---:|---:|---:|---:|---:|
| Justiça Estadual | 825 | 775 | 140 | 660 | **2.400** |
| Justiça Federal | 635 | 655 | 140 | 640 | **2.070** |
| Justiça do Trabalho | 460 | 415 | 140 | 580 | **1.595** |
| Justiça Eleitoral | 335 | 270 | 140 | 520 | **1.265** |
| Justiça Militar Estadual | 405 | 280 | 140 | 575 | **1.400** |
| STJ / TST / STM / TSE | 295 / 295 / 295 / 285 | 260 / 220 / 230 / 160 | 140 | 485 / 480 / 480 / 480 | **1.180 / 1.135 / 1.145 / 1.065** |

Selos: faixas por ramo e porte do Art. 14 da Portaria 471/2025 (comuns a 2026 e 2027) em `selo_faixas`; o painel usa o limiar da categoria do tribunal (“acima de”).
Itens marcados como “não se aplica” no acompanhamento saem da pontuação máxima (art. 7º e art. 14, § 1º).

## Rodando localmente
```bash
cp .env.example .env.local   # preencha URL e chave anon do Supabase
npm install
npm run dev
```

## Importação mensal
Modelo CSV em **Importar resultados › Baixar modelo**. Colunas: `codigo; competencia; pontuacao; expectativa_final; feedback` (`codigo` aceita o ID anual ou a referência legal, ex.: `Art. 9º, I, a`)
(aceita .xlsx, .csv ou colar do Excel; competência em `2026-08`, `08/2026` ou `ago/2026`).
