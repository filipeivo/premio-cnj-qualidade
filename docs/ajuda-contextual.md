# Ajuda contextual — Gestor do Prêmio e Ponto Focal

## Diagnóstico

- As telas explicavam pouco o **porquê** de cada card: os subtítulos dizem *o que* aparece, não *para que serve* nem *como preencher*.
- Termos próprios do sistema (expectativa, débito, teto alcançável, enfrentamento, stakeholder, fonte, validação) apareciam sem definição. Só a Gestão do Prêmio tinha um card "Como ler esta página".
- Os formulários mais críticos para o Ponto Focal (diagnóstico, plano de ação, medição do período) não diziam **o que escrever** nem davam exemplo.
- O mesmo card serve aos dois perfis com tarefas diferentes (ex.: Medição: o gestor configura e cobra; o Ponto Focal registra e envia).

## Solução implementada

| Peça | Onde | O que faz |
|---|---|---|
| Botão **?** (`BotaoAjuda`) | ao lado do título de cada card, KPI, coluna e campo | Balão com *para que serve* + *como usar* no perfil atual + dica, e link para a Central |
| **Como usar esta tela** (`AjudaPagina`) | cabeçalho de cada página | Modal com o passo a passo da tela para o perfil |
| **Central de Ajuda** (`/ajuda`) | menu lateral | Todos os tópicos por tela, com busca; o gestor alterna entre a visão dele e a do Ponto Focal |
| Catálogo (`src/lib/ajuda.ts`) | um só arquivo | Textos de todos os tópicos; `so: 'gestor'` esconde do Ponto Focal o que ele não vê |
| Teste (`src/lib/ajuda.test.ts`) | CI | Falha se uma tela usar um id de ajuda que não existe no catálogo |

`Field` e `CardRecolhivel` ganharam a prop `ajuda="<id>"`; na Gestão do Prêmio, os cartões e KPIs recebem o tópico pelo título.

## Cobertura por tela

| Tela | Gestor | Ponto Focal |
|---|---|---|
| Painel | página, pendências, 4 KPIs, medidor de selo, trajetória, eixos, situações, relatório, mapa radial, pontos de atenção, mapa de calor, sub-prêmios | página, pendências, KPIs, trajetória, eixos, situações, mapa radial, pontos de atenção, mapa de calor, critérios da unidade |
| Medição do período | página, configuração (periodicidade, data, prazo, início), período aberto, lista de períodos, prazo do período, fonte dos critérios, integração (tabela, link, envio, histórico) | página, período aberto, lista de períodos |
| Tela do período | página, unidades, reabertura, preenchimento, critérios e cada campo | página, preenchimento, critérios, valor atual, valor esperado, pontuação, expectativa, feedback |
| Critérios | página, filtros, responsável, preenchimento, alcance | idem |
| Página do critério | página, validação, descrição, indicador, oficial, diagnóstico, plano, históricos, sub-prêmio, responsáveis, alterações; formulário (unidades, meta, situação, ano anterior, stakeholders, diagnóstico, plano); medição mensal | idem, sem alterações e medição mensal |
| Gestão do Prêmio | página, base da análise, KPIs, leitura, selos, matriz, jornada, calibração, limiares, carga, prazos, cobrar/negociar/decidir/monitorar, unidades, stakeholders, alertas | — |
| Unidades, Usuários, Página pública | página e cada card/campo | — |
| Meu perfil | página, dados pessoais, senha | idem |

## Próximos passos sugeridos

1. **Tour guiado no primeiro acesso** do Ponto Focal (3–4 passos: Meus critérios → Diagnóstico → Medição → Enviar).
2. **Modelos de texto** no diagnóstico e no plano de ação (botão "Inserir modelo" com o roteiro do balão).
3. Revisar os textos com a equipe do Prêmio e registrar no catálogo as dúvidas mais frequentes recebidas pelo gestor.
