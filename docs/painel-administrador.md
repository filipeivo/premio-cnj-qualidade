# Painel do Administrador

Proposta implementada em 11/12/2026 (migração `042_painel_admin.sql`, página `src/pages/PainelAdmin.tsx`).

## Objetivo
O administrador deixa de abrir o sistema no painel de um tribunal. A tela inicial dele mostra o sistema inteiro:
- **gestão:** o que pede ação agora (aprovações, tribunais parados, falhas de e-mail e de integração);
- **comportamento dos tribunais:** adesão, uso, calendário da medição escolhido, envios e qualidade dos dados;
- **análise do Prêmio:** resultados gerais, por ramo, por porte e por tribunal, por eixo e por requisito, e a série histórica.

## Navegação
| Antes | Agora (perfil administrador) |
|---|---|
| Painel = painel do tribunal em foco | **Painel do Administrador** (`/`): todos os tribunais ativos |
| Medição, Critérios, Unidades, Usuários e Página pública soltos no menu | Seção **Visão dos Tribunais**: Painel do tribunal (`/visao-tribunais`, o painel de antes), Medição do período, Critérios, Unidades, Usuários e Página pública. O tribunal é escolhido na barra superior |
| — | Clicar num tribunal em qualquer tabela ou gráfico do Painel do Administrador abre a Visão dos Tribunais dele |

Gestor e ponto focal não mudam: o painel deles continua sendo o do próprio tribunal. O admin no modo "Ver como gestor/ponto focal" também vê o painel do tribunal.

## Recorte
- **Certame:** o da barra superior (o painel funciona para o certame em andamento e para os encerrados).
- **Ramo e porte:** filtros no topo, aplicados a todas as abas (porte da edição, quando o regulamento o define).

## Indicadores do topo
| Indicador | Definição |
|---|---|
| Tribunais medindo | tribunais com medição registrada no certame ÷ tribunais ativos; abaixo, quantos estão estruturados, em cadastro e sem gestor |
| Pessoas ativas | gestores + pontos focais ativos; pendentes de aprovação |
| Envio da medição | envios das unidades nos períodos encerrados ÷ envios esperados; percentual no prazo; tribunais com calendário definido |
| Qualidade dos dados | média do índice de qualidade; tribunais abaixo de 50% |
| Resultado médio | percentual médio da pontuação máxima (só tribunais com medição ou resultado oficial); projeção final |

## Abas
### 1. Visão geral
- **Pendências da administração** (crítico, atenção, informação), cada uma com os tribunais envolvidos e, quando há, o atalho para agir:
  gestores aguardando aprovação, tribunais sem gestor, sem calendário de medição, com menos da metade dos envios,
  com qualidade abaixo de 50%, cadastros aguardando o gestor do tribunal, integração com erro, e-mails com falha ou atrasados,
  verificação em duas etapas não exigida dos administradores e relatórios do Prêmio que faltam publicar.
- **Adesão por ramo:** estágio de cada tribunal (sem gestor → em cadastro → estruturado → medindo).
- **Atividade no sistema:** alterações por dia nos últimos 90 dias (trilha de auditoria), tribunais e pessoas ativos em cada dia, acessos em 7 e 30 dias.
- **Agenda das medições:** períodos abertos e os dos próximos 60 dias, com quantos e quais tribunais medem em cada data.
- **Saúde do sistema:** pessoas, e-mails automáticos, integrações, segurança e relatórios.

### 2. Adesão e uso
Por tribunal: estágio, gestores (x/2), pontos focais, pendentes, unidades (com ponto focal / cadastradas), itens com unidade
responsável, último acesso, alterações em 30 dias e página pública. Tabela ordenável e com busca.

### 3. Medição do período
- Calendário escolhido pelos tribunais: quinzenal × mensal, dia fixo × dia da semana, **dias do mês escolhidos**, **dias da semana**,
  **prazo para envio** e reaberturas concedidas.
- Por tribunal: regra das datas ("dia 15 e último dia de cada mês", "2ª quinta-feira de cada mês"…), prazo, períodos encerrados/total,
  próxima medição, envio, envio no prazo, reaberturas, itens de coleta automática e situação da integração.

### 4. Qualidade dos dados
Índice de 0 a 100% por tribunal = média dos componentes que já se aplicam a ele:

| Componente | Cálculo |
|---|---|
| Unidade responsável | itens com unidade responsável ÷ itens acompanhados |
| Meta | itens com meta de pontuação ÷ itens |
| Diagnóstico | itens com diagnóstico ÷ itens |
| Plano de ação | itens com plano de ação ÷ itens |
| Itens com medição | itens com ao menos uma medição no certame ÷ itens |
| Medições completas | registros da medição do período com pontuação, expectativa e feedback ÷ registros |
| Envio da medição | envios nos períodos encerrados ÷ (períodos encerrados × unidades com itens), limitado a 100% |

"Itens acompanhados" = itens do certame aplicáveis ao tribunal (máximo definido para o ramo ou para o tribunal) e não marcados
"não se aplica". Tribunal sem gestor ou sem itens fica fora do índice. Telas: média de cada componente, distribuição do índice,
mapa de calor tribunal × componente e a lista dos tribunais com mais ajustes manuais da pontuação (a conferir).

### 5. Resultados do Prêmio
- Medida: pontuação atual ou projeção final (certame em andamento); resultado oficial (certame encerrado).
- Agrupamento: por ramo, por porte ou ramo e porte.
- Média, mediana (com o intervalo da metade central), maior e menor resultado.
- **Distribuição dos resultados:** um ponto por tribunal em cada grupo, mediana e o limiar geral de cada selo.
- **Selos:** concedidos (resultado oficial) ou projetados pelo limiar da categoria (sem a regra de colocação).
- **Desempenho por eixo** e **requisitos com menor e maior desempenho** (média, tribunais com a pontuação máxima e zerados): onde orientar os tribunais.
- **Classificação dos tribunais** no recorte.

Entram só os tribunais com resultado oficial ou com alguma medição no certame (um 0% sem dado não é desempenho).

### 6. Série histórica
Resultado oficial (com penalidades e pontos extras, como na apuração do selo) de 2019 em diante:
média por ramo em cada edição, selos concedidos por edição e a trajetória de um tribunal frente à média do seu ramo, com selo e colocação.

## Dados e segurança
- Uma chamada: `painel_admin(certame)`, `security definer`, só para `is_admin()` (com a exigência de verificação em duas etapas, quando ligada).
  Gestor recebe erro; `anon` não executa. Testado em `supabase/tests/rls_test.sql`.
- Não devolve e-mails, diagnósticos nem planos: só contagens, datas e o nome de quem aguarda aprovação.
- Resultados de todos os tribunais pela mesma regra da página pública: `calcular_resultados(certame, somente_publicos)`.
  `calcular_resultados_publicos` passou a chamá-lo e a equivalência app × banco continua verde.
- Tempo: ~0,8 s para 91 tribunais e 431 itens com 22 mil medições (banco de teste com dados sintéticos); o resultado fica em memória até "Atualizar".

## Limitações conhecidas
- **Último acesso** vem de `auth.users.last_sign_in_at` (só existe no Supabase; no banco de teste fica vazio).
- **Envios esperados** usam a atribuição atual de unidades: se a unidade responsável mudou, o histórico de envios é aproximado.
- **Selo projetado** considera só o limiar da categoria; a colocação depende dos demais tribunais e só entra no resultado oficial.
- A série histórica depende das fichas oficiais importadas (`scripts/importar-fichas.py`).

## Próximos passos sugeridos
1. Exportar cada tabela em CSV/planilha.
2. Envio semanal das pendências da administração por e-mail.
3. Evolução da adesão e da qualidade ao longo do certame (guardar uma fotografia diária dos indicadores).
4. Comparar a projeção do sistema com o resultado oficial ao fim de cada certame (acurácia da medição de cada tribunal).
