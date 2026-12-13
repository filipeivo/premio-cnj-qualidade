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
| Administrador | Tudo: certames, critérios (tabela fato), sub-prêmios, tribunais, aprovação de gestores. Abre no **Painel do Administrador** (todos os tribunais: adesão, medição, qualidade dos dados, resultados e série histórica — [docs/painel-administrador.md](docs/painel-administrador.md)); o painel de cada tribunal fica na **Visão dos Tribunais** |
| Gestor do Prêmio (até 2 por tribunal) | Unidades, usuários (1 por unidade), acompanhamento e medições de todos os critérios do seu tribunal, **validação** de cada critério (bloqueia a unidade; pode desfazer), página pública |
| Usuário de unidade | Vê e edita **somente** os critérios em que sua unidade é a responsável pelo critério; o painel, a lista, os resultados oficiais e o histórico mostram só esses itens. Ser apenas a “unidade da informação” não dá acesso |

Nenhum gestor/usuário acessa dados de outro tribunal, e nenhum usuário de unidade acessa itens de outra unidade (testado em `supabase/tests/rls_test.sql`).

**Administrador que também é gestor ou usuário:** vinculando o admin a um tribunal (Administração › Todos os usuários › campo *Tribunal*), ele passa a contar como um dos 2 gestores desse tribunal; vinculando-o também a uma unidade (campo *Unidade*), pode ver o sistema como usuário dela — esse vínculo é só de visualização e não ocupa a vaga da unidade. A troca fica em **Ver como: Administrador | Gestor | Usuário de unidade**; no modo escolhido o próprio banco aplica as permissões daquele perfil (`perfis.perfil_ativo`).

## Estrutura do banco (`supabase/migrations`)
Diagrama das tabelas e relacionamentos: [`docs/esquema-banco.png`](docs/esquema-banco.png) (ou `.svg`), gerado por
`python3 scripts/gerar-diagrama-er.py` (requer Graphviz); ao criar tabela ou chave estrangeira, acrescente-a no script e confira
com `--conferir` contra a lista de FKs do banco.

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
15. `015_perfil_usuario.sql` – administrador vinculado a uma unidade pode ver o sistema como Ponto Focal dela (`perfis.perfil_ativo`: admin, gestor ou usuario = Ponto Focal).
16. `016_responsaveis_unidade.sql` – histórico de responsáveis das unidades (`unidade_responsaveis`), com a RPC `trocar_responsavel_unidade`.
17. `017_preenchimento_criterios.sql` – RPC `preenchimento_criterios`: diz se o diagnóstico e o plano de ação de cada critério foram preenchidos, sem expor o texto.
18. `018_visao_por_unidade.sql` – visão restrita do usuário de unidade (e do admin no modo usuário): RLS e funções `painel`, `preenchimento_criterios` e `historico_criterio` devolvem só os itens em que a unidade é a responsável pelo critério; resultados oficiais, unidades e responsáveis idem. Gestor e admin continuam vendo o tribunal inteiro.
19. `019_stakeholders.sql` – stakeholders do critério: `acompanhamentos.stakeholders` (unidades do próprio tribunal, sem repetição; unidade excluída sai da lista) e a RPC `unidades_do_tribunal` (só sigla e nome), usada para escolher as unidades no diagnóstico.
20. `020_validacao_gestor.sql` – validação do critério pelo gestor: com diagnóstico, plano de ação, situação atual (≠ não iniciado) e pontuação (medição ou resultado oficial), `validar_criterio` grava data/hora e autor (`validado_em`, `validado_por`); a partir daí o usuário da unidade não altera mais o acompanhamento nem as medições (triggers). `desfazer_validacao` reabre. O painel informa a validação de cada critério.
- 20a. `020a_seed_2021.sql` – certame 2021 (Portaria CNJ 135/2021 com as Portarias 151/2021 e 262/2021): 42 requisitos, 135 itens (4 desconsiderados pela Comissão, inativos), Metas Nacionais 2020; grava o ID 2021 em 2022.
- 20b. `020b_seed_2020.sql` – certame 2020 (Portaria CNJ 88/2020): 41 requisitos, 80 itens (4 inativos), Metas Nacionais 2019; grava o ID 2020 em 2021.
- 20c. `020c_seed_2019.sql` – certame 2019 (Portaria CNJ 88/2019 com a errata do DJe 118/2019): 3 eixos (Governança, Produtividade, Transparência e Informação), 27 requisitos, 65 itens, selos Excelência, Melhor do Ano, Diamante, Ouro e Prata; grava o ID 2019 em 2020.
- 20d. `020d_resultados_penalidades.sql` – `resultados_oficiais.tipo` (`criterio`, `penalidade`, `bonus`): penalidades do art. 13 e pontos extras entram só no total; nota negativa admitida quando a portaria prevê desconto no próprio requisito (2024, art. 10, XV – SEEU); o painel devolve o tipo (sobre a versão da 020, com visão por unidade e validação).
- 20e. `020e_correcoes_resultados_2022_2024.sql` – sincroniza em bancos existentes os critérios de 2022–2024 corrigidos pelo resultado oficial (itens retirados pela Comissão, ramos e tribunais sem o item, teto). Gerado por `scripts/gerar-sync-itens.py`.
21. `021_selos_colocacao_porte.sql` – selos pela regra completa de cada edição. Revisão de 2020–2027 contra o texto das portarias: limiares, colocações e pisos conferem, com dois ajustes comprovados pelo resultado oficial (Excelência 2023 é única no prêmio, não por ramo; Prata da Justiça Militar 2020 com mínimo de 50%). Cria `selo_faixas.escopo` (colocação contada na categoria, no ramo ou entre todos), `tribunal_portes` (porte por edição), `selos_lista_cnj` + `certames.selos_lista_fonte` (lista oficial de premiados) e `selos_concedidos` (selo de cada tribunal no resultado final, com colocação, categoria e regra atendida); funções `apurar_selos`, `gravar_selos_concedidos` e a RPC de admin `atualizar_selos_concedidos`; `resultados_publicos` passa a devolver o selo concedido e o porte da edição.
22. `022_portes_selos_oficiais.sql` – portes do Justiça em Números 2024, 2025 e 2026 (2027 provisório = JN 2026), listas oficiais de premiados de 2020 a 2026 e cálculo de `selos_concedidos`. Gerado por `scripts/gerar-selos.py` a partir de `supabase/data/portes_tribunais.json` e `supabase/data/selos_oficiais.json`.
23. `023_medicoes_quinzenais.sql` – medições quinzenais (data, pontuação, expectativa e report completo), exibidas no gráfico “Histórico de pontuação” e na tabela “Histórico de medições” do critério; as mensais (`medicoes`) continuam sendo a base do cálculo e do painel. Mesmas regras de acesso e de bloqueio após a validação.
24. `024_validacao_quatro_itens.sql` – a validação passa a exigir os 4 itens da coluna Situação da lista: Diagnóstico, Plano de Ação, Pontuação Atual e Expectativa Final (antes: Situação Atual no lugar da Expectativa). Na tela, o gestor valida no canto superior direito da página do critério (“Incompleto” enquanto faltar algo; “Validado” com a data depois); a lista mostra só o ✓ Validado.
27. `027_ciclos_medicao.sql` – **medição do período** e **fonte de cada critério**. `criterios.fonte` (manual, DataJud ou sistema do tribunal, definida pelo admin) e `acompanhamentos.fonte` (o gestor troca para `tribunal`); `certames.medicao_periodicidade` (quinzenal: dia 15 e último dia do mês; mensal: último dia) e `medicao_prazo_dias`; `ciclos_medicao` (gerados por `gerar_ciclos_medicao`), `ciclo_envios`, `ciclo_reaberturas`; regras em `medicoes_quinzenais` (a unidade só registra no período aberto, na data de referência, e não digita a pontuação de critério automático) e cópia da última medição do mês para `medicoes`; fila `emails_fila` + rotina diária `processar_ciclos_medicao` (pg_cron) e Edge Function `enviar-emails` (Gmail). RPCs `medicao_ciclo`, `ciclos_tribunal`, `enviar_medicao_ciclo`, `reabrir_ciclo`, `lembrar_pendentes`.
28. `028_medicao_por_tribunal.sql` – a medição do período passa a ser **do gestor de cada tribunal**: `medicao_config` (periodicidade, prazo e primeira medição por certame e tribunal) e `ciclos_medicao.tribunal_id`; RPC `configurar_medicao` (gera de novo os períodos futuros sem medição) e remoção de `certames.medicao_*`. O gestor pode trocar a fonte de um critério para qualquer opção (`acompanhamentos.fonte`).
29. `029_seguranca_convites_medicao.sql` – correções de segurança da [análise de 12/2026](docs/analise-melhorias-2026-12.md): **convite por e-mail** (a conta do convite nasce sem senha pela Edge Function `convidar`; o perfil é ativado quando a pessoa abre o link; cadastro com senha para e-mail convidado é recusado; `verificar_convite` só diz se há convite); a **unidade não grava `medicoes` direto** (só pela Medição do período; gestor e admin continuam livres); a quinzenal usa o máximo do item **para o tribunal** (`criterio_tribunais`); `disparar_emails` envia o segredo da função de e-mails; `convites_guard` também em alterações; `responsavel_vigente`, `fonte_efetiva`, `ciclo_aberto`, `vincular_historico` e `pontuar_indicador` deixam de ser chamáveis pelo app; índices das colunas usadas pela RLS e pelas exclusões.
30. `030_desempenho_integridade_auditoria.sql` – **RLS sem função por linha** (as políticas comparam com valores calculados uma vez por consulta: de 24,6 s para ~10 ms ao listar 112 mil medições); **página pública** calculada em conjunto (3,1 s → 0,6 s, mesmo resultado) e em cache por 10 minutos (`resultados_publicos_cache`); `acompanhamento_stakeholders` e `resultados_oficiais_cobertura` no lugar dos arrays de ids; **unidade do mesmo tribunal por FK composta**; responsáveis sem sobreposição por restrição de exclusão (`btree_gist`); `salvar_acompanhamento` (acompanhamento + stakeholders numa transação, recusa se outra pessoa salvou antes); RPCs do admin `salvar_ramos_criterio` (mantém os parâmetros do ramo), `salvar_indicador` e `ativar_certame`; **verificação em duas etapas exigível dos admins** (`definir_mfa_admin`); **auditoria** (`auditoria`, `historico_alteracoes`) e limpeza da fila de e-mails após 180 dias.
31. `031_consistencia_dominios_exclusao.sql` – colunas derivadas mantidas pelo banco (eixo do item = eixo do requisito; porte atual = porte da edição mais recente; e-mail do perfil = e-mail do Auth); feedback da medição mensal sem corte em 200 caracteres; `perfil_ativo` do tipo `papel_t`; **excluir critério, tribunal ou certame com dados é recusado** (inativar em vez de excluir).
32. `032_criterio_tribunais_por_id.sql` – exceções por tribunal (`criterio_tribunais`) ligadas por `tribunal_id`, como as demais tabelas (antes, pela sigla); `max_criterio_tribunal`, `calcular_resultados_publicos` e `copiar_certame` passam a usar o id. Os scripts de seed geram SQL no formato novo.
33. `033_regras_medicao.sql` – **regras de data da medição do período**: mensal (1 por mês) ou quinzenal (2 por mês), cada uma por **dia fixo do mês** (ex.: todo dia 10; dias 15 e último; dia 31 = último dia) ou por **dia da semana** (ex.: 1ª quarta-feira; 1ª e 3ª quarta-feira; última sexta-feira). `medicao_config.regra`, `dias`, `semanas`, `dia_semana`; `inicio` passa a ser “a partir de”. Funções `datas_medicao` e `validar_regra_medicao` (espelhadas em `src/lib/regraMedicao.ts`, com os mesmos casos de teste); `configurar_medicao` aceita a regra (chamada antiga continua valendo: quinzenal = 15 e último dia; mensal = dia do início). As configurações existentes viram “dia fixo” com os mesmos dias. Na tela, prévia das datas geradas e aviso quando o prazo deixa dois períodos abertos ao mesmo tempo.
34. `034_subpremios_criterios_2027.sql` – **critérios próprios dos sub-prêmios de 2027**, pelas normas vigentes em 10/12/2026 (IDS, iGov-TIC-JUD, IPopRuaJud, Conciliar é Legal, Iper, Juízo Verde e Ranking da Transparência): critérios internos (`criterios.subpremio_id`, código `2027.<SIGLA>.<item>`), pontuação ou peso por ramo e exceções por tribunal; atualiza descrição, regras e link de cada sub-prêmio. Gerado por `scripts/gerar-subpremios.py 2027` (exceções por `tribunal_id`, após a 032) a partir de `supabase/data/subpremios_2027.json`; relatório com normas, critérios por segmento e máximos por tribunal em `docs/subpremios-criterios-2027.md`. A 010 passou a preservar os critérios internos dos sub-prêmios ao limpar critérios antigos.
35. `035_subpremio_requisito.sql` – sub-prêmio vinculado ao **requisito** que apura (`subpremios.requisito_id`), para os que medem vários itens (Conciliar é Legal, Juízo Verde, iGov-TIC-JUD): o card do sub-prêmio mostra o requisito e os itens, e os critérios próprios aparecem no detalhe de cada item. Vínculo por `requisitos.fonte_apuracao` = nome do sub-prêmio, em todas as edições; o gatilho `trg_requisitos_vincula_subpremio` liga as próximas (copiar_certame e seeds).
36. `036_cadastro_email_institucional.sql` – **cadastro aberto só com e-mail institucional**: domínios em `config_sistema.cadastro_dominios` (padrão `jus.br`, que cobre tribunais e CNJ; lista separada por vírgula; `*` desliga). Convites do gestor ou do admin aceitam qualquer e-mail; contas existentes não mudam.
37. `037_integracao_tribunal.sql` – **integração com a view do tribunal**: `integracoes_tribunal` (link, formato, autenticação, correspondência das colunas, leitura diária e token de envio), `integracao_segredos` (senha/token do link, nunca devolvido ao navegador), `integracao_execucoes` (histórico de cada leitura); `integracao_ingerir` confere e grava as linhas nos períodos de medição (origem `tribunal`), `coletar_integracoes` (pg_cron, 5h30) e aviso por e-mail ao gestor quando o link falha dois dias seguidos. Edge Function `integracao-tribunal`.
38. `038_envio_criterios_automaticos.sql` – o envio da medição do período passa a conferir também os critérios de **coleta automática** (Sistema do tribunal ou DataJud): a nota vem da coleta, mas a unidade precisa registrar a expectativa (ou o valor esperado) e o feedback. Nos manuais continua exigida a pontuação (ou o valor do indicador). A mensagem lista o que falta em cada critério.
39. `039_subpremio_resultados.sql` – **resultados históricos dos sub-prêmios por tribunal**: `subpremios.sigla` (chave entre edições: IDS, IGOV, POPRUA, CONC, IPER, VERDE, TRANSP; herdada pelo nome nas próximas edições), `subpremio_edicoes` (edição, indicador, unidade, fonte oficial, códigos dos critérios) e `subpremio_resultados` (resultado, classificação, posição, premiação e detalhamento por critério); leitura do admin e do próprio tribunal. O detalhe do item vinculado ao sub-prêmio (e dos critérios próprios dele) mostra o quadro "Resultados anteriores".
40. `040_subpremio_resultados_dados.sql` – edições 2024 a 2026 de cada sub-prêmio levantadas nas fontes do CNJ em 10/12/2026 (20 edições, 1.008 resultados): IDS, iGovTIC-JUD e Iper com todos os tribunais avaliados (e detalhamento por indicador/pergunta/inciso); Ranking da Transparência, Conciliar é Legal, Juízo Verde e IPopRuaJud só com o que o CNJ publica fora dos painéis (nota máxima, vencedores, destaques; IPopRuaJud 2024 = ensaio preliminar). Gerado por `scripts/gerar-historico-subpremios.py` a partir de `supabase/data/subpremios_historico.json` (que guarda também as lacunas de cada sub-prêmio).
41. `041_relatorios_premio.sql` – tabela **relatorios_premio** (PDF e HTML do relatório de resultados por certame e tribunal; leitura pelo administrador e pelo próprio tribunal) e bucket privado `relatorios` no Storage, com as mesmas regras de acesso.
42. `042_painel_admin.sql` – **Painel do Administrador**: `painel_admin(certame)` (só o admin) devolve numa chamada adesão, regra de datas e envios da medição do período, qualidade dos dados, resultados de todos os tribunais (por eixo e por requisito, com ramo e porte), série histórica dos resultados oficiais e a saúde do sistema; `calcular_resultados(certame, somente_publicos)` generaliza o cálculo da página pública (`calcular_resultados_publicos` passa a chamá-lo, mesmo resultado); índice `auditoria (em)`. Detalhes em `docs/painel-administrador.md`.
43. `043_referencias_jn.sql` – **referência do Justiça em Números (CNJ) por item**: `jn_bases` (retrato datado: fonte, data da base, arquivo e sha256), `jn_indicadores` (variável do JN ou fórmula da Res. 219, unidade, sentido, ressalva, `mede_igual` e `compara_faixas`), `criterio_jn` (liga a **série** do item, `criterios.serie`, ao indicador: vale em todas as edições; `faixas_em` diz em que item as faixas se comparam quando vários itens dividem a série) e `jn_series` (valor por tribunal e ano-base). RPC `referencias_jn(criterio, tribunal)` (security invoker). Leitura da série: admin e membros do próprio tribunal; catálogos: qualquer usuário autenticado; anônimo não lê. Ver [Referência do Justiça em Números](#referência-do-justiça-em-números).
44. `044_referencias_jn_dados.sql` – retrato do JN de 23/06/2026 (`JN_23-Jun-2026.csv`, a mesma base do justicaemdados.org): 21 indicadores, 91 tribunais, anos-base 2009–2025, 17.391 valores. Gerado por `scripts/gerar-referencias-jn.py <JN_*.csv>` a partir de `supabase/data/referencias_jn_mapa.json`; registro conferível em `supabase/data/referencias_jn.json`.
45. `045_indicadores_fichas.sql` – **valor do indicador de cada item nas fichas avaliativas do CNJ**: `resultados_indicadores` (valor, unidade, trecho do comentário de onde saiu, `metodo` texto/calculado, `fase` final/preliminar e `coerente` = o valor acompanha a ordem dos pontos dos tribunais do ramo); leitura como a das linhas da ficha. RPC `indicador_fichas(tribunal, critério)`: série do tribunal em todas as edições anteriores do item (cadeia `criterio_anterior_id`), com os pontos do item e a mediana e os quartis do ramo (só agregados). Carga por `scripts/extrair-indicadores-fichas.py --aplicar` (dados fora do controle de versão; cobertura em [docs/indicadores-fichas.md](docs/indicadores-fichas.md)). Na página do critério, card **Indicador nas fichas do CNJ**.
46. `046_subpremio_normas.sql` – **norma de cada edição dos sub-prêmios** (`subpremio_edicoes.norma_ato`, `norma_data`, `norma_url`, `norma_resumo`) e link/regras dos sub-prêmios dos certames 2022–2026, pela norma da edição do mesmo ano. Gerado por `scripts/gerar-historico-subpremios.py`, que também regrava a 040 com as edições **2022 a 2026** (30 edições, 1.849 resultados: IDS e iGovTIC-JUD 2022–2023 com todos os tribunais; Ranking da Transparência 2022–2026 e IPopRuaJud 2026 completados pelo valor citado nas fichas do Prêmio do mesmo ano, conferido com as publicações do CNJ).

25. `025_indicadores.sql` – **indicador de cada item**: `criterio_indicadores` (nome, unidade, tipo `faixas` | `sim_nao` | `manual`, sentido, casas decimais, fonte, observação, conferência) e `criterio_faixas` (faixas de pontuação por ramo: mínimo/máximo com inclusão, pontos; pontos vazios = máximo do item). As medições mensais e quinzenais ganham `valor_indicador`, `valor_esperado`, `pontuacao_calculada`, `ajuste_manual` e `justificativa_ajuste`: sem ajuste, o banco calcula a pontuação e a expectativa pela faixa (`pontuar_indicador`); com ajuste, vale a pontuação informada, com justificativa obrigatória. `recalcular_indicador` (admin) refaz as medições depois de mudar faixas; `copiar_certame` leva indicador e faixas para a nova edição.
26. `026_indicadores_2027.sql` – indicador e faixas dos 148 itens de 2027 (102 por faixas, 44 sim/não, 2 manuais), gerados por `scripts/gerar-indicadores.py 2027` a partir das regras e dos parâmetros por ramo de `supabase/data/premio_2027.json`; registro conferível em `supabase/data/indicadores_2027.json`.

> `020a` a `020e` vieram de uma branch paralela (com os números 014 a 018, já usados aqui) e estão aplicadas no banco; ficam entre 020 e 021 porque 021 e 022 usam `resultados_oficiais.tipo` (020d) e os certames 2019–2021 (020a–020c).
> `005_alternar_perfil.sql` (admin vinculado a um tribunal pode alternar para o perfil de gestor) e `005_historico_granularidade.sql` vieram de branches paralelas; ambas já estão aplicadas e são independentes.

Os seeds 006, 007, 010 a 013 e 020a a 020c são gerados por `scripts/gerar-seed-edicao.py <ano>` a partir de `supabase/data/premio_<ano>.json`; o mesmo script gera `supabase/data/premio_<ano>.xlsx` no formato da planilha-base.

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

Selos: faixas por ramo e porte em `selo_faixas`, conforme o artigo de premiação de cada edição (art. 13 até 2023, art. 14 depois):

| Edição | Regra | Porte |
|---|---|---|
| 2019 | ranking geral único de todos os tribunais (Diamante até 10%, Ouro até 35%, Prata até 65% das colocações, com 70/60/50%), Melhor do Ano = 1º de cada segmento acima de 60%, Excelência a partir de 95% | não |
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

### Valor do indicador nas fichas
O comentário de cada linha da ficha traz, na maioria dos itens quantitativos, o valor apurado pelo CNJ. Para os itens da cadeia
histórica de um item atual com indicador por faixas, o valor é extraído e gravado em `resultados_indicadores` (045):
```bash
python3 scripts/extrair-indicadores-fichas.py --aplicar
```
Regra geral: o primeiro número com a unidade do indicador no trecho do item que não seja limiar nem extremo de faixa
("valor superior a 98%", "de 95% a 99,9%"); regras próprias para iGovTIC-JUD, Ranking da Transparência, PIDs, IRDR/IAC e três
valores calculados das contagens da ficha. Conferência: dentro de cada item, edição e ramo, a ordem dos valores precisa
acompanhar a dos pontos; o que contradiz fica `coerente = false`. Carregado: 23.688 valores de 27.846 linhas (2020–2026, 101 itens
de 2027); os sem valor são, em geral, fichas que só dizem a faixa atingida (Metas de 2020–2022, por exemplo). Os valores de IDS e
iGovTIC-JUD das fichas coincidem com os dos Balanços e Relatórios do CNJ em todos os tribunais.

## Relatório de resultados para a Alta Administração
Relatório analítico (HTML e PDF A4, com capa, sumário, gráficos e apêndice dos critérios) sobre o resultado de um tribunal
numa edição: pontos sensíveis em relação ao ano anterior e aos tribunais do mesmo porte, histórico desde 2020 e
recomendações por selo para a edição seguinte.
```bash
python3 scripts/extrair-dados-relatorio.py                    # fichas, selos e faixas do banco → supabase/data/resultados_oficiais/relatorio/
python3 scripts/gerar-relatorio-premio.py --tribunal TJSC --dossie   # dossiê com os dados e comentários do tribunal (insumo da redação)
python3 scripts/gerar-relatorio-premio.py --tribunal TJSC --validar  # confere o conteúdo com as fichas
python3 scripts/gerar-relatorio-premio.py --tribunal TJSC            # → docs/relatorios/premio-2026/TJSC/ (requer Playwright e pypdf)
```
O gerador vale para qualquer ramo e porte: limiares, colocações e pares saem das faixas de selo da categoria. O conteúdo
analítico de cada tribunal (perdas por item, diagnósticos, ações, causas da variação 2025→2026 e pacotes por selo) fica em
`docs/relatorios/premio-2026/conteudo/<SIGLA>.json`; os textos comuns, em `scripts/relatorio_textos.py`. O gerador confere a
soma das perdas, dos pacotes e das causas com as fichas antes de gerar, e preenche o sumário com as páginas do PDF.

Quando o tribunal tem a planilha mestre do acompanhamento, o relatório ganha o capítulo 7 (execução do ciclo anterior: unidades responsáveis, taxa de sucesso, assertividade das previsões, perdas assumidas e não previstas, ritmo das medições e unidades de referência para as perdas do ano) e uma linha de execução em cada cartão de requisito:
```bash
python3 scripts/extrair-tabela-mestre.py PLANILHA_MESTRE.xlsx --tribunal TJSC   # aba TABELA_MESTRE → supabase/data/acompanhamentos/TJSC/ (não versionado)
```

No painel, o card **Relatório do Prêmio** (gestores e administradores) baixa o PDF do tribunal quando ele existe na tabela
`relatorios_premio` (migração `041_relatorios_premio.sql`, com o bucket privado `relatorios`). A publicação é feita por
```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<chave secreta> python3 scripts/publicar-relatorios.py 2026
```
que envia os PDFs gerados ao bucket e registra cada relatório (aceita a chave `service_role` ou a secreta `sb_secret_`;
no Windows, defina as variáveis com `$env:` no PowerShell, conforme o cabeçalho do script). Rodar de novo substitui os
arquivos; com siglas no fim (`2026 TJSC TJSP`), publica só esses tribunais.

## Gestão do Prêmio (só gestor)
Menu **Gestão do tribunal › Gestão do Prêmio** (`/gestao`): leitura gerencial do acompanhamento, inspirada nos painéis de
gestão de 2025. A rota só existe para o gestor do Prêmio e o administrador (o Ponto Focal não a vê). A página **só lê** dados
que o gestor já acessa (painel, medições do período, stakeholders e preenchimento): não há migração nem gravação.
- **Visão geral:** atual, expectativa, teto alcançável e débito; leitura automática (selo garantido, o que recuperar, o que
  perseguir); distância de cada selo; matriz enfrentamento × situação (clique para ver os itens); jornada por medição.
- **Plano de ação:** 1) cobrar o débito, 2) negociar a expectativa (Fomentar), 3) decidir os zerados (Atuar), por unidade.
- **Unidades** e **Stakeholders:** pontos a buscar por unidade responsável e por unidade colaboradora.
- **Alertas:** quedas de expectativa e de pontuação na última medição, pontos já perdidos e lacunas de dados.

Três modos, conforme os dados do certame:
- **Resultado oficial** (certame apurado pelo CNJ): abre pela nota oficial e pelo selo concedido; mostra onde se perderam os
  pontos (por item, unidade e stakeholder) e, se houve medições, o quadro **Expectativa × resultado oficial**, item a item.
  O seletor no topo alterna para a visão **Medições do período** (como estava durante o certame).
- **Medições:** as abas acima, pela última medição registrada.
- **Planejamento** (certame ainda sem medição): limiares dos selos (e quanto se pode deixar de fazer), carga por unidade,
  apurações que terminam primeiro (90 dias) e lacunas (sem unidade, sem plano de ação, sem stakeholder).

Regras (em `src/lib/gestao.ts`, testadas em `gestao.test.ts`): débito = expectativa − atual; Monitorar/Fomentar/Atuar pela
expectativa frente ao máximo; item com período de apuração (`periodo_fim`) encerrado na data da última medição tem o que
falta perdido; teto alcançável = máximo − perdidos, com o teto de cada requisito. No resultado oficial, as notas publicadas
só em conjunto entram no total, mas não nas listas por item.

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

## Convites (gestor e usuário de unidade)
O admin libera gestores (**Usuários › Liberar gestor**) e o gestor libera um Ponto Focal por unidade (**Unidades › Liberar Ponto Focal**).
O app grava o convite e chama a Edge Function `convidar`, que envia pelo Supabase Auth o e-mail **Aceitar convite**
(`auth.admin.inviteUserByEmail`). A conta nasce sem senha e o perfil fica pendente; quando a pessoa abre o link
(`/confirmar?type=invite`), informa o nome e escolhe a senha, o banco ativa o perfil e encerra o convite. O cadastro pela página
de entrada com um e-mail convidado é recusado (quem não tem acesso à caixa de e-mail não pode escolher a senha da conta).
**Convites abertos** (em Usuários) mostra se o e-mail já foi enviado e tem **Enviar/Reenviar**.

## E-mails de autenticação
Os links de confirmação de cadastro, de convite e de redefinição de senha apontam para `/confirmar?token_hash=…&type=…`
(modelos em Supabase › Authentication › Emails). A página só valida o link quando a pessoa clica no botão —
os filtros de segurança de e-mail dos tribunais abrem os links automaticamente e, com o link padrão do Supabase
(`{{ .ConfirmationURL }}`), gastariam o link de uso único antes da pessoa.

## Rodando localmente
```bash
cp .env.example .env.local   # preencha URL e chave anon do Supabase
npm install
npm run dev
```

## Testes
- `npm test` – cálculo da pontuação e do indicador (`src/lib/*.test.ts`, Vitest) e a **equivalência app × banco** (`score.ts` contra
  `resultados_publicos`), que usa a fixture gerada pelo teste do banco.
- `npm run test:banco` – com um Postgres 15+ acessível pelo `psql` (`PGHOST`, `PGUSER`, `PGPASSWORD`): cria um banco vazio, simula
  o mínimo do Supabase (`supabase/tests/supabase_stub.sql`), aplica todas as migrações, roda `supabase/tests/rls_test.sql` e compara
  a saída com `supabase/tests/rls_test.esperado`; gera também a fixture da equivalência. Mudança de comportamento desejada:
  `ATUALIZAR=1 npm run test:banco` e confira o diff da referência no commit.
- **CI** (`.github/workflows/ci.yml`): a cada push e pull request roda tipos e build, o teste do banco (Postgres 17) e o Vitest.

## Medição do período (quinzenal ou mensal)
1. **Gestor do Prêmio › Medição do período › Configurar medição**: periodicidade (mensal: 1 por mês; quinzenal: 2 por mês), regra da data (dia fixo do mês, ex.: dia 10 ou dias 15 e último; ou dia da semana, ex.: 1ª quarta-feira ou 1ª e 3ª quarta-feira), prazo em dias e a partir de quando valem as medições (a tela mostra a prévia das datas). Os períodos são gerados até o fim do certame; dá para ajustar o prazo de cada um.
2. **Fonte da medição**: o administrador define o padrão em **Administração › Critérios do certame** (Manual, DataJud ou Sistema do tribunal); o gestor pode alterar no seu tribunal em **Medição do período › Fonte dos critérios**.
3. Na abertura de cada período, a rotina diária (6h05 de Brasília) envia um e-mail a cada usuário de unidade com o link `/medicao/<período>`. Numa só tela ele vê o histórico de cada critério e registra o valor do indicador (ou a pontuação), a expectativa e o feedback (salvos ao sair do campo), e clica em **Enviar medição**.
4. No último dia, lembrete a quem não enviou; depois do prazo, resumo aos gestores. A unidade não altera mais; o gestor reabre por unidade (com aviso por e-mail) ou lembra os pendentes na hora.
5. A medição grava em `medicoes_quinzenais` (data = data de referência); a última do mês vira a medição mensal do painel.

Implantação: aplicar `025_indicadores.sql` a `028_medicao_por_tribunal.sql`; publicar `supabase/functions/enviar-emails` com os segredos `SMTP_USER` e `SMTP_PASS` (senha de app do Gmail do sistema; porta 465) e gravar em `config_sistema` as chaves `emails_url` (URL da função) e `emails_chave` (chave anon).

### Implantação da 029 (segurança), nesta ordem
1. Supabase › Authentication › Emails › **Invite user**: link
   `{{ .SiteURL }}/confirmar?token_hash={{ .TokenHash }}&type=invite` e assunto “Convite: Prêmio CNJ de Qualidade”.
   Em URL Configuration, o endereço do app (e `/confirmar`) precisa estar em *Redirect URLs*.
2. Publique `supabase/functions/convidar` (usa só os segredos padrão; `APP_URL` opcional).
3. Gere um segredo longo (`openssl rand -hex 32`) e grave-o no banco:
   `insert into config_sistema values ('emails_segredo', '<valor>') on conflict (chave) do update set valor = excluded.valor;`
   (ou no Vault, com o nome `emails_segredo`).
4. Aplique `029_seguranca_convites_medicao.sql` e publique o front desta versão logo em seguida.
5. Grave o mesmo valor no segredo `EMAILS_SEGREDO` da função `enviar-emails` e publique-a de novo (sem o segredo, ela recusa as
   chamadas). Teste o Gmail com
   `curl -H "Authorization: Bearer <anon>" -H "x-emails-segredo: <valor>" "<url da função>?verificar=1"`.
6. Convites abertos criados antes da 029 não têm e-mail enviado: use **Enviar** em Usuários › Convites abertos.
7. Cabeçalhos (`vercel.json`): a CSP libera `https://*.supabase.co`; com domínio próprio no Supabase, acrescente-o em `connect-src`.

### Implantação da 030 e da 031
1. Aplique `030_desempenho_integridade_auditoria.sql` e `031_consistencia_dominios_exclusao.sql` (nesta ordem) e publique o front
   desta versão logo em seguida (ele grava o acompanhamento por `salvar_acompanhamento` e lê os stakeholders da tabela nova).
   A 030 cria a extensão `btree_gist` e o agendamento `limpar-emails` (pg_cron).
2. Os scripts `importar-fichas.py` e `importar-planilha-mestre.py` desta versão já gravam nas tabelas novas; SQL gerado por
   versões anteriores (com `criterios`/`stakeholders` em arrays) não roda mais.
3. Verificação em duas etapas: cada pessoa ativa em **Meu perfil**; o admin, depois de ativar a sua e entrar com o código, pode
   marcar **Exigir dos administradores** (sem a segunda etapa, as funções de admin ficam bloqueadas pelo banco).
4. CAPTCHA (opcional, Cloudflare Turnstile): crie o site no Turnstile; em Supabase › Authentication › Attack Protection ligue o
   CAPTCHA com a chave secreta; defina `VITE_TURNSTILE_SITE_KEY` na Vercel e acrescente `https://challenges.cloudflare.com` em
   `script-src` e `frame-src` da CSP (`vercel.json`). Com ele ligado, entrar, cadastrar e recuperar a senha exigem o desafio.

### Domínios aceitos no cadastro (036)
Padrão `jus.br`. Para aceitar outro domínio (ex.: parceiro), sem mexer no código:
`insert into config_sistema values ('cadastro_dominios', 'jus.br, parceiro.org.br') on conflict (chave) do update set valor = excluded.valor;`
Quem não tem e-mail aceito entra por convite do gestor do Prêmio (ou do admin, para gestores).

### Implantação da 032
Publique primeiro o front desta versão (o cálculo aceita a exceção pelo id e, até a migração, pela sigla) e depois aplique
`032_criterio_tribunais_por_id.sql`. A migração recusa a conversão se houver sigla sem tribunal cadastrado.

### Implantação da 042
Aplique primeiro `042_painel_admin.sql` (o front atual não é afetado: a página pública dá o mesmo resultado) e depois publique o
front desta versão. Na ordem inversa, o Painel do Administrador mostra erro até a migração ser aplicada.

> Desde a 029, **função nova não é executável por `anon`/`authenticated`**: toda RPC precisa de `grant execute … to authenticated`
> explícito (e a função usada em política de RLS também, para o papel que consulta).

## Formas de registro da medição
Não há importação por planilha. A pontuação de cada critério entra por uma de três fontes, definida no critério (administrador) e ajustável pelo gestor:
- **Manual**: a unidade registra na tela da medição do período;
- **Sistema do tribunal**: leitura automática da view padronizada do tribunal (integração em construção);
- **DataJud**: coleta automática pela API do CNJ, quando a chave voltar a funcionar.

## Integração com a view do tribunal
Em **Medição do período › Integração com o tribunal** (gestor):
1. **Tabela padronizada (contrato v1)** – uma linha por critério e data: `tribunal`, `criterio` (ID do item ou referência legal), `data_referencia`, `valor_indicador` (itens com faixas; o sistema calcula os pontos) ou `pontuacao` (itens sem faixas) e, opcionais, `valor_esperado`, `expectativa_final`, `feedback`, `atualizado_em`. A tela oferece o modelo, a lista de IDs do tribunal e exemplos de view (SQL Server, Oracle, PostgreSQL).
2. **Link** – URL (CSV, JSON ou .xlsx; sem autenticação, token em cabeçalho ou usuário e senha), lida todo dia às 5h30. **Testar** lê e confere sem gravar e permite ajustar a correspondência das colunas.
3. **Envio pelo tribunal** – quando o data warehouse não é acessível pela internet: `POST https://<projeto>.supabase.co/functions/v1/integracao-tribunal` com `Authorization: Bearer pcq_…` (token gerado na tela) e o corpo em JSON ou CSV.

Regras: só critérios com a fonte *Sistema do tribunal*; cada linha vai para o período em que a data cai (depois do período anterior, até a data de referência; vale a mais recente); critério validado pelo gestor não é alterado; expectativa e feedback da unidade prevalecem. Cada leitura fica no histórico com as linhas gravadas, ignoradas e rejeitadas (e o motivo).
Implantação: publicar a função `integracao-tribunal` (`index.ts` + `parse.ts`) sem verificação de JWT (ela confere o token do tribunal, o login do gestor ou o segredo da rotina) e gravar `config_sistema.integracao_url`.

## Referência do Justiça em Números
A página do critério (e o formulário do diagnóstico e do plano de ação) mostra, quando o item tem indicador correspondente no
Justiça em Números, a **série histórica do tribunal** por ano-base: um gráfico pequeno por indicador, todos com o mesmo eixo de
anos e o ano sob o ponteiro sincronizado, a tabela por ano, a fonte, a data da base e o link para `<uf>.justicaemdados.org`.
Quando o indicador é comparável com as faixas do item no ramo do tribunal, as faixas aparecem como linhas de referência, com a
faixa em que o valor cairia.

- **Só o IPC-Jus mede igual ao critério** (art. 10, I). Nos demais o JN mede outra coisa, e o número é **tendência, não
  pontuação**: tempo do pendente bruto × pendente líquido do DataJud; acordos sobre todas as sentenças × sobre as de mérito;
  IAD do tribunal × % de unidades com IAD adequado; processo eletrônico em casos novos × em pendentes; Res. 219 pelo JN do ano ×
  MPM e triênios do DataJud. A ressalva aparece em cada card.
- **Ligação pela série** (`criterios.serie`): o mapa lista os itens de 2027; o gerador resolve a série pela cadeia
  `codigo_anterior`, e a ligação passa a valer nas edições anteriores e nas próximas criadas por `copiar_certame`.
- **Dado embarcado**, sem chamada ao vivo nem dependência do banco do Justiça em Dados.
- **Nova base do JN:** acrescente o ano novo ao CSV, ajuste `base` em `supabase/data/referencias_jn_mapa.json` (id, data,
  arquivo) e rode `python3 scripts/gerar-referencias-jn.py <caminho>/JN_<data>.csv supabase/migrations/<NNN>_referencias_jn_<data>.sql`
  (número novo: não reescreva a 044 já aplicada). O script confere o teste de aceitação do mapa (IPC-Jus do TJSC; atualize os
  valores esperados se o CNJ revisar a série) e a tela passa a usar a base mais recente. Para ligar outro item, acrescente um
  grupo ao mapa e regere.

### Implantação da 043 e da 044
Aplique `043_referencias_jn.sql` e `044_referencias_jn_dados.sql` (nesta ordem) e publique o front. Sem as migrações, o card
simplesmente não aparece (a chamada falha em silêncio), então a ordem não quebra nada.

## Indicador e pontuação automática
Cada item tem um **indicador** (o que se mede e em que unidade) e **faixas de pontuação** por ramo, cadastrados em
**Administração › Critérios › Editar › Indicador do item**. Na medição, a unidade informa o **valor do indicador** do mês e o valor
esperado ao final do período; o banco enquadra o valor na faixa do ramo do tribunal e grava a pontuação e a expectativa.
A página do critério mostra o último valor, a faixa atual, quanto falta para a próxima faixa e a tabela de faixas.
Exceções (dado inconsistente, decisão da Comissão) usam o **ajuste manual**, com justificativa. Para uma nova edição:
`python3 scripts/gerar-indicadores.py <ano>` gera o registro e a migração a partir do JSON da edição; confira as faixas e
marque “Faixas conferidas com o regulamento”.
