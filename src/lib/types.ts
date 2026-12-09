export type Papel = 'admin' | 'gestor' | 'usuario';
export type StatusUsuario = 'pendente' | 'ativo' | 'inativo';
export type Temporalidade = 'mensal' | 'bimestral' | 'trimestral' | 'semestral' | 'anual' | 'unica';
export type Preenchimento = 'manual' | 'importacao';
export type Situacao = 'nao_iniciado' | 'em_andamento' | 'em_risco' | 'concluido' | 'nao_se_aplica';

export interface Ramo { codigo: string; nome: string; ordem: number }
export interface Tribunal {
  id: string; sigla: string; nome: string; ramo: string; uf: string | null;
  porte: string | null; pagina_publica: boolean; ativo: boolean;
}
export interface Certame {
  id: string; ano: number; nome: string; portaria: string | null; url_regulamento: string | null;
  data_inicio: string; data_fim: string; ativo: boolean;
}
export interface Selo { id: string; certame_id: string; nome: string; percentual_minimo: number; ordem: number }
export interface Eixo { id: string; certame_id: string; nome: string; descricao: string | null; ordem: number }
export interface SubPremio {
  id: string; certame_id: string; nome: string; descricao: string | null; regras: string | null;
  url: string | null; criterio_id: string | null;
}
export interface CriterioRamo { criterio_id: string; ramo: string; pontuacao_maxima: number }
export interface Criterio {
  id: string; certame_id: string; eixo_id: string | null; subpremio_id: string | null;
  codigo: string; titulo: string; descricao: string | null; regras: string | null;
  /** nome curto exibido no lugar do código: "Apelido (código)" */
  apelido: string | null;
  temporalidade: Temporalidade; unidade_medida: string; preenchimento: Preenchimento;
  ordem: number; ativo: boolean; criterio_ramos: CriterioRamo[];
}
export interface Unidade {
  id: string; tribunal_id: string; nome: string; sigla: string;
  responsavel: string | null; email_responsavel: string | null;
}
export interface Perfil {
  id: string; nome: string; email: string; papel: Papel; status: StatusUsuario;
  tribunal_id: string | null; unidade_id: string | null; created_at: string;
  /** admin vinculado a um tribunal usando o sistema como gestor dele */
  atuando_como_gestor?: boolean;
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
}
export interface Medicao {
  id: string; tribunal_id: string; criterio_id: string; competencia: string;
  pontuacao: number; expectativa_final: number | null; feedback: string | null;
  origem: Preenchimento; registrado_por: string | null; created_at: string; updated_at: string;
}
export interface PainelAcomp {
  criterio_id: string; meta_pontuacao: number | null; situacao: Situacao;
  unidade_criterio_id: string | null; unidade_informacao_id: string | null;
}
export interface PainelMed { criterio_id: string; competencia: string; pontuacao: number; expectativa_final: number | null }
export interface Painel {
  acompanhamentos: PainelAcomp[]; medicoes: PainelMed[];
  unidades: { id: string; sigla: string; nome: string }[];
}
export interface Estrutura {
  certame: Certame; eixos: Eixo[]; selos: Selo[]; subpremios: SubPremio[]; criterios: Criterio[];
}
