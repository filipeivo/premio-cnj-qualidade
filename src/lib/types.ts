export type Papel = 'admin' | 'gestor' | 'usuario';
export type StatusUsuario = 'pendente' | 'ativo' | 'inativo';
export type Temporalidade = 'mensal' | 'bimestral' | 'trimestral' | 'semestral' | 'anual' | 'unica';
export type Preenchimento = 'manual' | 'importacao';
/** Fonte da pontuação na medição do período: unidade (manual), DataJud ou sistema do tribunal. */
export type FonteMedicao = 'manual' | 'datajud' | 'tribunal';
export type Situacao = 'nao_iniciado' | 'em_andamento' | 'em_risco' | 'concluido' | 'nao_se_aplica';

export interface Ramo { codigo: string; nome: string; ordem: number }
export interface Tribunal {
  id: string; sigla: string; nome: string; ramo: string; uf: string | null;
  porte: string | null; pagina_publica: boolean; ativo: boolean;
}
export interface Certame {
  id: string; ano: number; nome: string; portaria: string | null; url_regulamento: string | null;
  data_inicio: string; data_fim: string; ativo: boolean; observacoes?: string | null;
}
export interface Selo {
  id: string; certame_id: string; nome: string; percentual_minimo: number; ordem: number;
  /** preenchido quando o limiar vem de uma faixa do Art. 14 (ramo/porte): exige pontuação estritamente acima */
  faixa?: SeloFaixa | null;
}
/** Faixa de selo por categoria (ramo + porte).
 *  Com piso (2024 em diante): acima de X% OU até a N-ésima colocação com Y% ou mais.
 *  Sem piso (até 2023 e Excelência): até a N-ésima colocação E acima de X% (sem colocação: só o limiar).
 *  escopo = onde a colocação é contada: categoria (ramo + porte), ramo inteiro ou todos os tribunais (geral). */
export interface SeloFaixa {
  id: string; selo_id: string; ramo: string; porte: string | null;
  acima_de: number; colocacao: number | null; piso: number | null; dispositivo: string | null;
  escopo?: 'categoria' | 'ramo' | 'geral';
}
/** Porte do tribunal na edição (Justiça em Números indicado no regulamento). */
export interface TribunalPorte { certame_id: string; tribunal_id: string; porte: 'pequeno' | 'medio' | 'grande'; fonte: string | null }
/** Selo concedido no resultado final oficial: apurado pelo regulamento (colocação, limiar, piso e porte) ou conferido na lista do CNJ. */
export interface SeloConcedido {
  certame_id: string; tribunal_id: string;
  selo_id: string | null;             // concedido (null = sem selo); com lista oficial do CNJ, vale a lista
  selo_apurado_id: string | null;     // pela regra do regulamento sobre a ficha oficial
  percentual: number; colocacao: number; concorrentes: number; categoria: string; regra: string | null;
  origem: 'apuracao' | 'cnj'; fonte: string | null; observacao: string | null;
}
export interface Eixo { id: string; certame_id: string; nome: string; descricao: string | null; ordem: number }
export interface SubPremio {
  id: string; certame_id: string; nome: string; descricao: string | null; regras: string | null;
  url: string | null;
  /** item do Prêmio apurado pelo sub-prêmio (quando é um item só) */
  criterio_id: string | null;
  /** requisito do Prêmio apurado pelo sub-prêmio: todos os itens dele (035) */
  requisito_id?: string | null;
  /** chave do sub-prêmio entre edições (IDS, IGOV, POPRUA, CONC, IPER, VERDE, TRANSP) — 039 */
  sigla?: string | null;
}
/** Edição publicada de um sub-prêmio (039). codigos: código do critério na edição -> nome curto. */
export interface SubpremioEdicao {
  id: string; sigla: string; ano: number; edicao: string; indicador: string | null; unidade: string;
  maximo: number | null; fonte: string | null; publicado_em: string | null; observacao: string | null;
  codigos: Record<string, string>;
  /** norma que rege a edição (046) */
  norma_ato?: string | null; norma_data?: string | null; norma_url?: string | null; norma_resumo?: string | null;
}
/** Resultado de um tribunal numa edição do sub-prêmio (039). */
export interface SubpremioResultado {
  edicao_id: string; tribunal_id: string; resultado: number | null; maximo: number | null; classificacao: string | null;
  posicao: number | null; posicao_escopo: string | null; premiado: string | null; detalhes: Record<string, number | string | null>;
}
export interface CriterioRamo { criterio_id: string; ramo: string; pontuacao_maxima: number; parametros?: string | null }
/** Exceção por tribunal: pontuação máxima própria (null = não se aplica ao tribunal). */
export interface CriterioTribunal {
  criterio_id: string; tribunal_id: string; pontuacao_maxima: number | null; motivo: string | null;
  /** formato anterior à migração 032 (chave pela sigla); lido só enquanto o banco não a tiver aplicado */
  tribunal_sigla?: string;
}
/** Requisito da portaria (inciso/alínea). Agrupa os itens pontuáveis e carrega o vínculo histórico. */
export interface Requisito {
  id: string; certame_id: string; eixo_id: string | null; codigo: string; referencia: string | null;
  artigo: string | null; inciso: string | null; titulo: string; normas: string | null; tribunais_texto: string | null;
  fonte_apuracao: string | null; anexo: string | null; pagina: number | null; teto: number | null;
  codigo_anterior: string | null; requisito_anterior_id: string | null; serie: string | null; ordem: number;
}
/** Item pontuável (menor granularidade). `codigo` = ID anual (AAAA.EIXO.AA.INCISO.ITEM). */
export interface Criterio {
  id: string; certame_id: string; eixo_id: string | null; subpremio_id: string | null; requisito_id?: string | null;
  codigo: string; titulo: string; descricao: string | null; regras: string | null;
  temporalidade: Temporalidade; unidade_medida: string; preenchimento: Preenchimento;
  /** fonte padrão da pontuação na medição do período (o gestor pode trocar para 'tribunal') */
  fonte?: FonteMedicao;
  ordem: number; ativo: boolean; criterio_ramos: CriterioRamo[]; criterio_tribunais?: CriterioTribunal[];
  /** apelido = nome curto exibido no lugar do código: "Apelido (código)" */
  referencia?: string | null; item?: string | null; apelido?: string | null; comprovacao?: string | null;
  periodo_inicio?: string | null; periodo_fim?: string | null; periodo_texto?: string | null; nota?: string | null;
  codigo_anterior?: string | null; criterio_anterior_id?: string | null; serie?: string | null;
  /** indicador do item e faixas de pontuação (025_indicadores) */
  criterio_indicadores?: CriterioIndicador | null; criterio_faixas?: CriterioFaixa[];
}
/** O que o item mede e como o valor vira pontuação.
 *  faixas = valor enquadrado nas faixas · sim_nao = 1 atendido / 0 não atendido · manual = regra composta, a unidade informa os pontos. */
export type TipoIndicador = 'faixas' | 'sim_nao' | 'manual';
export interface CriterioIndicador {
  criterio_id: string; nome: string; unidade: string; tipo: TipoIndicador;
  sentido: 'maior_melhor' | 'menor_melhor' | null; casas_decimais: number;
  formula: string | null; fonte: string | null; observacao: string | null;
  revisado_em: string | null; revisado_por: string | null; updated_at: string;
}
/** Faixa de pontuação: valor entre mínimo e máximo (null = sem limite) vale `pontos` (null = máximo do item no tribunal).
 *  ramo null = faixa geral; havendo faixas do ramo do tribunal, só elas valem. */
export interface CriterioFaixa {
  id: string; criterio_id: string; ramo: string | null;
  minimo: number | null; minimo_incluso: boolean; maximo: number | null; maximo_incluso: boolean;
  pontos: number | null; ordem: number;
}
export interface Unidade {
  id: string; tribunal_id: string; nome: string; sigla: string;
  responsavel: string | null; email_responsavel: string | null;
  /** histórico de responsáveis (quando carregado junto) */
  unidade_responsaveis?: UnidadeResponsavel[];
}
/** Período em que uma pessoa respondeu pela unidade (início/fim null = não informado/em exercício). */
export interface UnidadeResponsavel {
  id: string; unidade_id: string; nome: string; email: string | null;
  inicio: string | null; fim: string | null; created_at: string;
}
export interface Perfil {
  id: string; nome: string; email: string; papel: Papel; status: StatusUsuario;
  tribunal_id: string | null; unidade_id: string | null; created_at: string;
  /** admin vinculado a um tribunal usando o sistema como gestor dele */
  atuando_como_gestor?: boolean;
  /** perfil em uso pelo admin: admin | gestor (do tribunal) | usuario (da unidade vinculada) */
  perfil_ativo?: 'admin' | 'gestor' | 'usuario';
  /** unidade vinculada (carregada junto com o perfil) */
  unidade?: { sigla: string; nome: string } | null;
}
export interface Convite {
  id: string; email: string; papel: Papel; tribunal_id: string; unidade_id: string | null;
  usado_em: string | null; created_at: string;
}
export interface Acompanhamento {
  id: string; tribunal_id: string; criterio_id: string;
  unidade_criterio_id: string | null; unidade_informacao_id: string | null;
  meta_pontuacao: number | null; diagnostico: string | null; plano_acao: string | null;
  situacao: Situacao; pontuacao_ano_anterior: number | null; updated_at: string;
  stakeholders?: string[] | null;   // unidades que participam do fomento do critério
  validado_em?: string | null;      // validação do gestor do Prêmio (bloqueia a unidade)
  validado_por?: string | null;
  fonte?: FonteMedicao | null;      // escolha do gestor; null = fonte padrão do critério
}
/** Valor do indicador registrado na medição; sem ajuste manual, o banco calcula pontuação e expectativa pelas faixas. */
export interface ValorIndicador {
  valor_indicador?: number | null; valor_esperado?: number | null; pontuacao_calculada?: number | null;
  ajuste_manual?: boolean; justificativa_ajuste?: string | null;
}
export interface Medicao extends ValorIndicador {
  id: string; tribunal_id: string; criterio_id: string; competencia: string;
  pontuacao: number; expectativa_final: number | null; feedback: string | null;
  origem: Preenchimento; registrado_por: string | null; created_at: string; updated_at: string;
}
export interface MedicaoQuinzenal extends ValorIndicador {
  id: string; tribunal_id: string; criterio_id: string; data: string;
  pontuacao: number | null; expectativa_final: number | null; feedback: string | null;
  origem: Preenchimento; updated_at: string;
  ciclo_id?: string | null;          // período de medição em que foi registrada
}

/** Período de medição (ciclo): a unidade registra pontuação, expectativa e feedback de todos os seus critérios. */
export interface CicloMedicao {
  id: string; certame_id: string; data_referencia: string; abre_em: string; fecha_em: string;
  aviso_enviado_em?: string | null; lembrete_enviado_em?: string | null; resumo_enviado_em?: string | null;
}
/** Período com a situação no tribunal (RPC ciclos_tribunal). */
export interface CicloResumo {
  id: string; data_referencia: string; abre_em: string; fecha_em: string;
  unidades: number; enviados: number; medicoes?: number; reaberto_ate: string | null;
}
/** Medição do período no tribunal, definida pelo gestor: mensal (1 por mês) ou quinzenal (2 por mês), por dia fixo do mês
 *  (dias; 31 = último dia) ou por dia da semana (semanas 1–4 ou 5 = última, do dia_semana 0–6), a partir de `inicio`,
 *  aberta por N dias a partir da data de referência. Os campos da regra vêm da migração 033 (ver lib/regraMedicao). */
export interface MedicaoConfig {
  certame_id: string; tribunal_id: string; periodicidade: 'quinzenal' | 'mensal'; prazo_dias: number; inicio: string;
  regra?: 'dia_fixo' | 'dia_semana'; dias?: number[] | null; semanas?: number[] | null; dia_semana?: number | null;
  atualizado_em: string; atualizado_por_nome?: string | null;
}
export interface CicloItem {
  criterio_id: string; unidade_id: string; fonte: FonteMedicao; fonte_padrao: FonteMedicao;
  situacao: Situacao; validado_em: string | null; maximo: number;
}
/** Dados da tela da medição do período (RPC medicao_ciclo). */
export interface MedicaoCicloDados {
  ciclo: CicloMedicao & { hoje: string };
  itens: CicloItem[];
  medicoes: MedicaoQuinzenal[];      // as últimas de cada item até a data de referência (inclui a do período)
  envios: { unidade_id: string; enviado_em: string; por: string | null }[];
  reaberturas: { unidade_id: string; ate: string }[];
}
export interface PainelAcomp {
  criterio_id: string; meta_pontuacao: number | null; situacao: Situacao;
  unidade_criterio_id: string | null; unidade_informacao_id: string | null;
  validado_em?: string | null; validado_por_nome?: string | null;
}
export interface PainelMed { criterio_id: string; competencia: string; pontuacao: number; expectativa_final: number | null }
/** Linha da ficha avaliativa oficial do CNJ (resultado final), com o desdobramento por item quando inequívoco. */
export interface PainelOficial {
  id: string; tipo?: 'criterio' | 'penalidade' | 'bonus'; requisito_id: string | null; inciso: string; alinea: string; descricao: string | null;
  maximo: number; pontuacao: number; comentario: string | null; criterios: string[];
  itens: { criterio_id: string; pontuacao: number; maximo: number; origem: 'ficha' | 'comentario' | 'inferencia' }[];
}
export interface Painel {
  acompanhamentos: PainelAcomp[]; medicoes: PainelMed[];
  unidades: { id: string; sigla: string; nome: string }[];
  oficiais?: PainelOficial[];
}
export interface Estrutura {
  certame: Certame; eixos: Eixo[]; selos: Selo[]; selo_faixas: SeloFaixa[]; subpremios: SubPremio[];
  portes?: TribunalPorte[];
  requisitos: Requisito[]; criterios: Criterio[];
}
export interface HistoricoLinha {
  ano: number; codigo: string; referencia: string | null; titulo: string;
  maximo: number | null; pontuacao: number | null; expectativa?: number | null; itens?: number;
  oficial?: boolean; comentario?: string | null;
}
export interface Historico { itens: HistoricoLinha[]; requisitos: HistoricoLinha[] }

/** Valor do indicador do item numa edição anterior, extraído da ficha avaliativa do CNJ (045), com o quadro do ramo. */
export interface IndicadorFicha {
  ano: number; codigo: string; apelido: string | null; referencia: string | null;
  valor: number; unidade: string; trecho: string; metodo: 'texto' | 'calculado'; fase: 'final' | 'preliminar'; coerente: boolean | null;
  pontos: number | null; maximo: number | null;
  ramo: { mediana: number; q1: number; q3: number; n: number } | null;
}

/** Referência do Justiça em Números (CNJ) para um item (043): série do tribunal por ano-base, num retrato datado. */
export interface ReferenciaJNIndicador {
  codigo: string; grupo: string; nome: string; variavel: string; unidade: string; casas: number;
  sentido: 'maior_melhor' | 'menor_melhor' | null; mede_igual: boolean; compara_faixas: boolean; ressalva: string | null;
  valores: { ano: number; valor: number }[];
}
export interface ReferenciasJN {
  base: { id: string; fonte: string; data_base: string; url: string | null } | null;
  indicadores: ReferenciaJNIndicador[];
}
