# Medição mensal automática dos critérios do DataJud – Prêmio CNJ 2027

Verificação feita em 10/12/2026 sobre os itens de `supabase/data/premio_2027.json` que citam o DataJud
(68 itens, **1.080 dos 2.405 pontos** da Justiça Estadual).

## Conclusão

**Dá para medir todo mês, mas não tudo, e não pela API pública.**

| Situação | Itens | Pontos (Est.) |
|---|---:|---:|
| A API Pública calcula, de forma **aproximada** (exclui processos sigilosos e exige reproduzir a parametrização do CNJ) | 29 | 525 |
| **Só os painéis do CNJ** (ou o acesso autenticado ao DataJud) têm o dado: partes, CPF do magistrado, KML, prioridade, classe do movimento, processos sigilosos, Metas | 28 | 355 |
| **Fonte fora do DataJud**, sem dado público: Codex, Domicílio Judicial, DJEN, CNIUPS, Meta 9 | 11 | 200 |

- **API Pública do DataJud:** a chave publicada na wiki do CNJ (`datajud-wiki.cnj.jus.br/api-publica/acesso`) está
  **invalidada**: HTTP 401 *“api key has been invalidated”* em 10/12/2026, nos índices do TJDFT, TJMG e TRF1. Hoje ela não serve de base.
- **Painéis do CNJ (Power BI):** cobrem os 880 pontos ligados ao DataJud, com o cálculo do próprio CNJ e incluindo os processos
  sigilosos. O de Estatísticas é mensal, com defasagem de 1 a 2 meses. Não têm API oficial: dá para baixar à mão, e um robô seria frágil.
- **Caminho para automatizar de fato:** pedir ao CNJ (DPJ) acesso autenticado ao DataJud do tribunal (Elastic/Kibana, só para
  usuários autorizados com IP cadastrado) ou calcular sobre a extração que o próprio tribunal envia ao DataJud.

## Fontes do CNJ verificadas

| Fonte | Atualização | O que cobre | Automação |
|---|---|---|---|
| API Pública (`api-publica.datajud.cnj.jus.br`) | contínua | metadados de processos **públicos**: classe, assuntos, grau, órgão julgador, formato, movimentos com complementos tabelados e órgão do movimento. **Não tem** processos sigilosos, partes, documentos (KML), CPF do magistrado, prioridade nem classe do movimento | por script, mas a **chave está invalidada**. Exige baixar todas as capas do tribunal (10 mil por página) e reproduzir a parametrização |
| Painel de Estatísticas (`justica-em-numeros.cnj.jus.br/painel-estatisticas`) | mensal: versão de 19/11/2026 com dados processados até 22/09/2026 e situações até 31/10/2026 | pendentes líquidos, tempos, conciliação, IAD por unidade, temas (saúde, ambiental, infância e juventude), +15 anos, Excel por unidade (aba Downloads) | sem API; exportação manual |
| Painel de Qualidade de Dados (`justica-em-numeros.cnj.jus.br/painel-qualidade-de-dados`) | última versão de 06/10/2026 | todas as validações do art. 12, I, com filtro por tribunal | sem API; o painel mede % de movimentos ou partes, e alguns itens do prêmio medem % de processos |
| Painéis de Saneamento (tribunal e unidade), Metas, Violência contra a Mulher, Júri e Medidas Protetivas | mensal | recortes do prêmio, Metas Nacionais, VD/feminicídio, júri, MPU | sem API |
| Elastic/Kibana do DataJud (`api.datajud.cnj.jus.br`) | contínua | base do tribunal (confirmar com o DPJ quais campos vêm) | **sim**: é a base do CNJ, com credencial e IP cadastrado |

## Matriz por item (2027, pontos da Justiça Estadual)

“API Pública calcula?” = cálculo próprio aproximado a partir dos metadados públicos. A coluna de fonte indica onde o CNJ já publica o número.

| Item | Apelido | Pts (Est.) | API Pública calcula? | Fonte mensal do CNJ que já mostra o número | Observação |
|---|---|---:|---|---|---|
| `2027.GOV.09.I.a` | Priorização 1G - Servidores | 20 | Não | Painel de Estatísticas (casos novos 1º grau por ano) | DataJud só no denominador (anos já fechados: 1 apuração basta); numerador vem do MPM/JN |
| `2027.GOV.09.I.b` | Priorização 1G - Funções | 20 | Não | Painel de Estatísticas (casos novos 1º grau por ano) | idem; FC/CJ vêm do Justiça em Números |
| `2027.GOV.09.I.e` | Priorização 1G - Orçamento | 15 | Não | Painel de Estatísticas (casos novos 1º grau por ano) | idem; orçamento vem da LOA |
| `2027.PRO.10.II` | Processos pendentes | 70 | Sim (aprox.) | Painel de Estatísticas – aba Tempos | API: exige reproduzir a parametrização de “pendente líquido” sobre todas as capas e movimentos; sem sigilosos |
| `2027.PRO.10.III.a` | Conciliação - Indic I | 15 | Sim (aprox.) | Painel de Estatísticas – aba Conciliação | API: sentenças homologatórias ÷ sentenças, regras do Conciliar é Legal; sem sigilosos |
| `2027.PRO.10.III.b` | Conciliação - Indic II | 15 | Sim (aprox.) | Painel de Estatísticas – aba Conciliação | idem |
| `2027.PRO.10.III.c` | Conciliação - Indic IV | 10 | Sim (aprox.) | Painel de Estatísticas – aba Conciliação | idem |
| `2027.PRO.10.III.d` | Conciliação - Indic V | 10 | Sim (aprox.) | Painel de Estatísticas – aba Conciliação | idem |
| `2027.PRO.10.III.e` | Conciliação - Indic VI | 10 | Sim (aprox.) | Painel de Estatísticas – aba Conciliação | idem |
| `2027.PRO.10.IV.m1` | Meta 1 | 20 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m2` | Meta 2 | 20 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m3` | Meta 3 | 20 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m4` | Meta 4 | 10 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m5` | Meta 5 | 10 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m6` | Meta 6 | 10 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m7` | Meta 7 | 10 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m8` | Meta 8 | 10 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.IV.m9` | Meta 9 | 10 | Não | Formulário (projetos de inovação) | Meta 9 não usa DataJud |
| `2027.PRO.10.IV.m10` | Meta 10 | 10 | Não | Painel de Metas | API: glossário de cada meta é complexo; usar o painel |
| `2027.PRO.10.V` | Processos Antigos | 70 | Sim (aprox.) | Painel de Estatísticas – pendentes líquidos por ano de ajuizamento | API: aproximação (mesma parametrização do II) |
| `2027.PRO.10.VI.a` | Violência doméstica - familiar | 20 | Não | Painel Violência contra a Mulher | API não serve: ações de violência doméstica são em grande parte sigilosas |
| `2027.PRO.10.VI.b` | Violência doméstica - feminicídio | 20 | Não | Painel Violência contra a Mulher | idem |
| `2027.PRO.10.VI.c` | Violência doméstica - medidas | 20 | Não | Painel de Monitoramento das Medidas Protetivas | idem (medidas protetivas são sigilosas) |
| `2027.PRO.10.VII.a` | Saúde - Tempo | 20 | Sim (aprox.) | Painel de Estatísticas – Temas Saúde | API: aproximação pelos assuntos do Painel da Saúde |
| `2027.PRO.10.VII.b1` | Conciliação - Saúde Pública | 10 | Sim (aprox.) | Painel de Estatísticas – Conciliação Saúde | idem |
| `2027.PRO.10.VII.b2` | Conciliação - Saúde Suplementar | 10 | Sim (aprox.) | Painel de Estatísticas – Conciliação Saúde | idem |
| `2027.PRO.10.VIII` | Direito Assistencial | 0 | Sim (aprox.) | Painel de Estatísticas – Tempos | não se aplica à Justiça Estadual |
| `2027.PRO.10.IX.a` | Ações Penais | 20 | Sim (aprox.) | Painel de Estatísticas – Tempos (classes criminais) | API: aproximação; parte dos processos penais é sigilosa |
| `2027.PRO.10.IX.b` | Tribunal do Júri | 20 | Sim (aprox.) | Painel Júri | idem |
| `2027.PRO.10.XI.a` | IAD - 1G | 30 | Sim (aprox.) | Painel de Estatísticas – aba Indicadores (por órgão julgador) | API: IAD e TCL por unidade, mesma parametrização |
| `2027.PRO.10.XI.b` | IAD - 2G | 20 | Sim (aprox.) | Painel de Estatísticas – aba Indicadores (por órgão julgador) | idem |
| `2027.PRO.10.XII.a` | Ambiental - IAD | 15 | Sim (aprox.) | Painel de Estatísticas – aba Temas (Ambiental) | API: aproximação pela lista de assuntos do tema |
| `2027.PRO.10.XII.b` | Ambiental - Redução | 15 | Sim (aprox.) | Painel de Estatísticas – aba Temas (Ambiental) | idem |
| `2027.PRO.10.XII.c` | Ambiental - Tempo | 15 | Sim (aprox.) | Painel de Estatísticas – aba Temas (Ambiental) | idem |
| `2027.PRO.10.XIV.b` | Audiências socio-educativas - reavaliação | 15 | Não | DataJud (mov. 15050) + CNIUPS | API não serve (ECA é sigiloso) e o denominador vem do CNIUPS |
| `2027.PRO.10.XV` | Atos Infracionais | 20 | Não | Painel de Estatísticas – Temas Infância e Juventude | API não serve (ECA é sigiloso) |
| `2027.DAT.12.I.a1` | DataJud Assunto | 10 | Sim (aprox.) | Painel de Qualidade de Dados / Saneamento | API: assuntos × tabela SGT; sem sigilosos |
| `2027.DAT.12.I.a2` | DataJud Movim | 10 | Sim (aprox.) | Painel de Qualidade de Dados (Código, Último Nível) | API: movimentos × tabela SGT |
| `2027.DAT.12.I.a3` | DataJud Compl | 10 | Sim (aprox.) | Painel de Qualidade de Dados (Complementos) | API: complementosTabelados |
| `2027.DAT.12.I.b1` | DataJud Polo AT | 10 | Não | Painel de Qualidade de Dados (Documento CPF/CNPJ) | API não traz partes |
| `2027.DAT.12.I.b2` | DataJud Polo PA | 10 | Não | Painel de Qualidade de Dados (Documento CPF/CNPJ) | API não traz partes |
| `2027.DAT.12.I.b3` | DataJud Repres | 10 | Não | Painel de Qualidade de Dados (Representante) | API não traz partes |
| `2027.DAT.12.I.b4` | DataJud OAB | 10 | Não | Painel de Qualidade de Dados (Inscrição do Advogado) | API não traz partes |
| `2027.DAT.12.I.b5` | DataJud Raça | 10 | Não | Painel de Qualidade de Dados (Raça/Cor) | API não traz partes |
| `2027.DAT.12.I.c1` | Datajud - Remessa | 10 | Sim (aprox.) | Painel de Qualidade de Dados (Remessa) | API: complemento motivo_remessa |
| `2027.DAT.12.I.c2` | Datajud - Classe | 10 | Sim (aprox.) | Painel de Qualidade de Dados (Mudança de Classe) | API: complementos classe_nova/classe_anterior |
| `2027.DAT.12.I.c3` | Datajud - Suspens | 10 | Sim (aprox.) | Painel de Saneamento | API: complemento sim; conferir o tema no BNP à parte |
| `2027.DAT.12.I.c4` | Datajud - Medid Protetiva | 10 | Não | Painel de Qualidade de Dados (Medida Protetiva) | API não serve (sigiloso) |
| `2027.DAT.12.I.c5` | Datajud - mov sessão juri | 10 | Sim (aprox.) | Painel de Qualidade de Dados (Sessão do Júri) | API: complemento situacao_da_audiencia |
| `2027.DAT.12.I.c6` | Datajud - CPF Mag | 10 | Não | Painel de Qualidade de Dados (Responsável pelo Julgamento) | API não traz CPF do magistrado |
| `2027.DAT.12.I.c7` | DataJud Geoesp | 5 | Não | Painel de Qualidade de Dados (KML) | API não traz documentos |
| `2027.DAT.12.I.d1` | Datajud - Mov Cl | 10 | Não | Painel de Qualidade de Dados (Classe Processual do movimento) | API não traz a classe do movimento |
| `2027.DAT.12.I.d2` | Datajud - Org Jul | 10 | Sim (aprox.) | Painel de Qualidade de Dados (Órgão Julgador do movimento) | API traz o código; validar contra a lista de serventias do MPM |
| `2027.DAT.12.I.d3` | Datajud - Priorid | 5 | Não | Painel de Qualidade de Dados (Prioridade) | API não traz prioridade |
| `2027.DAT.12.III.a` | DataJud Unid Cl | 10 | Sim (aprox.) | Painel de Saneamento por Unidade | API: classes por órgão julgador |
| `2027.DAT.12.III.b` | DataJud Unid As | 10 | Sim (aprox.) | Painel de Saneamento por Unidade | API: assuntos por órgão julgador |
| `2027.DAT.12.III.c1` | DataJud Unid AT | 5 | Não | Painel de Saneamento por Unidade | API não traz partes |
| `2027.DAT.12.III.c2` | DataJud Unid PA | 5 | Não | Painel de Saneamento por Unidade | API não traz partes |
| `2027.DAT.12.IV` | Proc Eletrônico | 50 | Sim (aprox.) | Painel de Estatísticas (filtro Formato) | API: campo formato + situação pendente |
| `2027.DAT.12.VII.a` | Codex - casos novos | 25 | Não | Codex (CNJ) | compara Codex × DataJud: sem fonte pública |
| `2027.DAT.12.VII.b` | Codex - casos baixados | 25 | Não | Codex (CNJ) | idem |
| `2027.DAT.12.VII.c` | Codex - SCA/MPM | 10 | Não | Codex / MPM | idem |
| `2027.DAT.12.VII.d` | Codex - classe processual | 10 | Não | Codex (CNJ) | idem |
| `2027.DAT.12.VII.e` | Codex - assunto processual | 10 | Não | Codex (CNJ) | idem |
| `2027.DAT.12.VII.f` | Codex - latência | 35 | Não | Codex (CNJ) | latência de transmissão: só o CNJ/tribunal medem |
| `2027.DAT.12.VII.g` | Codex Download | 20 | Não | Codex / Jus.br | idem |
| `2027.DAT.12.X` | Domicílio Jud. | 20 | Não | Domicílio Judicial Eletrônico | sem fonte pública; dá para medir na base do tribunal |
| `2027.DAT.12.XI` | DJEN | 20 | Não | DJEN | sem fonte pública; dá para medir na base do tribunal |

## Recomendação

1. **Agora, sem depender do CNJ:** fazer uma rotina mensal que consulta os painéis (Estatísticas, Qualidade de Dados, Metas,
   Saneamento) filtrando o tribunal e importa pelo CSV que a plataforma já aceita (*Importar resultados*). Melhoria sugerida:
   importar o **valor do indicador** e deixar a plataforma calcular a pontuação pelas faixas do item. Hoje o CSV recebe a pontuação pronta.
2. **Automação completa:** pedir ao DPJ/CNJ acesso ao Elastic do DataJud para o índice do tribunal, ou usar a extração que o tribunal
   envia ao DataJud. Um job mensal calcularia os indicadores dos 880 pontos ligados ao DataJud e gravaria as medições no Supabase.
3. **API Pública:** usar só como complemento para os 525 pontos marcados “Sim (aprox.)”, e só quando o CNJ publicar a nova chave.
   Os números não serão iguais aos oficiais, porque a API não tem os processos sigilosos.
4. **Robô nos painéis Power BI:** é tecnicamente possível, mas não é oficial e quebra quando o CNJ altera o painel. Não serve de base.

## Cuidados

- A medição mensal é uma **projeção**: o resultado oficial usa a situação em 30/6/2027 e os dados enviados até 15/7/2027.
- Itens com nota de apuração em data fixa (`temporalidade = unica`) só se fecham no fim do período. Nos itens de casos novos
  trienais (art. 9º, I), o DataJud entra só com anos já encerrados e basta uma apuração.
- O painel de qualidade conta movimentos e partes, mas vários itens do art. 12, I contam **processos**: os percentuais podem diferir.

## Coleta pela API Pública: pronta e desligada (10/12/2026)

A coleta automática está implementada e aguarda a API voltar a aceitar a chave pública do CNJ. Os comandos e o passo a passo
para ligar estão no README, em “Coleta automática pela API Pública do DataJud”.

| Item | Pts (Est.) | Medido pela API Pública |
|---|---:|---|
| `DAT.12.I.a1` assuntos válidos | 10 | sim: assunto na TPU, folha ou nível 3+ |
| `DAT.12.I.a2` movimentos válidos e de último nível | 10 | sim: movimento na TPU e folha (sem as exceções da parametrização) |
| `DAT.12.I.a3` complementos tabelados válidos | 10 | sim: complemento exigido pela TPU com valor da tabela |
| `DAT.12.I.c1` remessa com complemento | 10 | sim: `motivo_da_remessa` válido nos movimentos 123 e 982 |
| `DAT.12.I.c5` sessão do júri com complemento | 10 | sim: `situacao_da_audiencia` válida no movimento 313 |
| `DAT.12.I.d2` órgão julgador do movimento | 10 | só o preenchimento (a validade no MPM não é pública) |
| `DAT.12.III.a` unidades com 100% de classes válidas | 10 | sim, por órgão julgador, processos eletrônicos |
| `DAT.12.III.b` unidades com 99% de assuntos válidos | 10 | sim, por órgão julgador, processos eletrônicos |

Mudou em relação à estimativa inicial: c.2 (classe anterior e nova) e c.3 (tema da suspensão) usam complementos **identificadores**,
que a API Pública não publica (ela só traz os complementos tabelados); c.4 (medidas protetivas) tramita em sigilo. Os indicadores de
produtividade (tempos, pendentes líquidos, conciliação, IAD, Metas) dependem da parametrização do CNJ e ficam para uma segunda etapa,
a ser conferida com o Painel de Estatísticas quando a API voltar.
