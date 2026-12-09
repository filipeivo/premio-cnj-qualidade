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

**Administrador que também é gestor:** vinculando o admin a um tribunal (Administração › Todos os usuários › campo *Tribunal*), ele passa a contar como um dos 2 gestores desse tribunal e ganha o seletor **Ver como: Administrador | Gestor**. No modo gestor o próprio banco o trata como gestor (`is_admin()` = falso), então ele vê e usa o sistema exatamente como um gestor do Prêmio.

## Estrutura do banco (`supabase/migrations`)
1. `001_schema.sql` – tabelas, validações (pontuação ≤ máxima do ramo, competência dentro do certame, limites de usuários)
2. `002_security.sql` – RLS, cadastro via trigger em `auth.users`, RPCs (`painel`, `resultados_publicos`, aprovações, `copiar_certame`)
3. `003_seed_base.sql` – ramos da Justiça e os 27 TJs
4. `004_seed_2027.sql` – certame 2027 (Portaria CNJ 471/2025 + Anexos V–VIII da Portaria 554/2026): 4 eixos, 56 critérios, 2.405 pts na Justiça Estadual. Gerado por `scripts/gerar-seed.py` a partir de `supabase/data/premio_2027.json`.
5. `005_alternar_perfil.sql` – admin vinculado a um tribunal pode alternar para o perfil de gestor (`alternar_perfil`)
6. `010_apelido_criterios.sql` – coluna `apelido` e apelido curto (até 3 palavras) de cada critério de 2025, 2026 e 2027, exibido como **Apelido (código)**. Gerado por `scripts/gerar-apelidos.py` a partir de `supabase/data/apelidos_criterios.csv` (base: coluna APELIDO das matrizes do TJSC). Numerada 010 para não colidir com as migrações 006–009 de outra branch.

> As faixas de selo (Diamante 85%, Ouro 80%, Prata 75%) vieram de fontes secundárias e devem ser conferidas no Art. 14 da Portaria 471/2025 — editáveis em **Administração › Certames**.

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
Modelo CSV em **Importar resultados › Baixar modelo**. Colunas: `codigo; competencia; pontuacao; expectativa_final; feedback`
(aceita .xlsx, .csv ou colar do Excel; competência em `2026-08`, `08/2026` ou `ago/2026`).
