/** Painel do Administrador: dados da RPC painel_admin (migração 042) e os indicadores calculados a partir deles. */
import { sb } from './supabase';
import { q } from './data';
import type { RegraDatas } from './regraMedicao';

export interface PAResultado {
  maximo: number; atual: number; expectativa: number; final: boolean; selo_id: string | null;
  eixos: { eixo_id: string | null; maximo: number; atual: number; expectativa: number }[];
}
export interface PATribunal {
  id: string; sigla: string; nome: string; ramo: string; uf: string | null; porte: string | null; pagina_publica: boolean;
  pessoas: { gestores: number; usuarios: number; pendentes: number; inativos: number; ultimo_acesso: string | null; acessos_30d: number };
  unidades: { total: number; com_ponto_focal: number; com_itens: number };
  itens: {
    total: number; com_unidade: number; com_meta: number; com_diagnostico: number; com_plano: number; validados: number;
    nao_iniciados: number; em_andamento: number; em_risco: number; concluidos: number; automaticos: number;
    nao_se_aplica: number; com_medicao: number;
  };
  medicoes: { registros: number; completos: number; ajustes_manuais: number; ultimo_registro: string | null };
  config: (Partial<RegraDatas> & { periodicidade: 'quinzenal' | 'mensal'; prazo_dias: number; inicio: string; atualizado_em: string }) | null;
  ciclos: {
    total: number; encerrados: number; abertos: number; proxima: string | null; ultima_encerrada: string | null;
    enviados: number; no_prazo: number; reaberturas: number;
  };
  integracao: { coleta_ativa: boolean; token_envio: boolean; ultima_execucao_em: string | null; ultima_execucao_status: string | null; erros_30d: number } | null;
  atividade: { alteracoes_30d: number; ultima_alteracao: string | null };
  relatorio: boolean;
  resultado: PAResultado | null;
}
/** Desempenho de um requisito somado por ramo e porte (resultado oficial ou última medição). */
export interface PARequisito {
  requisito_id: string; ramo: string; porte: string | null; tribunais: number; com_dado: number; oficiais: number;
  atual: number; expectativa: number; maximo: number; cheios: number; zerados: number;
}
export interface PAAgenda { data: string; abre_em: string; fecha_em: string; tribunais: string[] }
export interface PAHistorico {
  id: string; ano: number; nome: string; ativo: boolean;
  selos: { id: string; nome: string; ordem: number }[];
  portes: Record<string, string>;
  /** t = tribunal, p = percentual oficial (com penalidades), s = selo concedido, c = colocação, n = concorrentes */
  resultados: { t: string; p: number; s?: string; c?: number; n?: number }[];
}
export interface PASistema {
  hoje: string;
  usuarios: { admins: number; gestores: number; usuarios: number; pendentes: number; inativos: number; novos_30d: number };
  acessos: { d7: number; d30: number };
  pendentes: { id: string; nome: string; papel: 'admin' | 'gestor' | 'usuario'; tribunal_id: string | null; desde: string }[];
  emails: { enviados_30d: number; na_fila: number; atrasados: number; falhas: number; ultimo_envio: string | null };
  integracoes: { configuradas: number; coleta_ativa: number; token_envio: number; com_erro: number };
  mfa_admin: boolean;
  relatorios: number;
  atividade: { dia: string; alteracoes: number; tribunais: number; pessoas: number }[];
}
export interface PainelAdmin {
  certame_id: string; gerado_em: string;
  tribunais: PATribunal[]; requisitos: PARequisito[]; agenda: PAAgenda[]; historico: PAHistorico[]; sistema: PASistema;
}

const n = (v: unknown) => (v == null ? 0 : Number(v));

/** Números do jsonb chegam como número, mas o numeric pode vir como texto em outras versões do PostgREST: normaliza. */
export function normalizar(d: PainelAdmin): PainelAdmin {
  return {
    ...d,
    tribunais: d.tribunais.map((t) => ({
      ...t,
      resultado: t.resultado ? {
        ...t.resultado, maximo: n(t.resultado.maximo), atual: n(t.resultado.atual), expectativa: n(t.resultado.expectativa),
        eixos: (t.resultado.eixos ?? []).map((e) => ({ ...e, maximo: n(e.maximo), atual: n(e.atual), expectativa: n(e.expectativa) })),
      } : null,
    })),
    requisitos: d.requisitos.map((r) => ({ ...r, atual: n(r.atual), expectativa: n(r.expectativa), maximo: n(r.maximo) })),
    historico: d.historico.map((h) => ({ ...h, resultados: h.resultados.map((r) => ({ ...r, p: n(r.p) })) })),
  };
}

const cache = new Map<string, Promise<PainelAdmin>>();
/** Uma chamada por certame (o resultado fica em memória até recarregar). */
export function getPainelAdmin(certameId: string, recarregar = false): Promise<PainelAdmin> {
  if (recarregar) cache.delete(certameId);
  if (!cache.has(certameId)) {
    cache.set(certameId, q<PainelAdmin>(sb.rpc('painel_admin', { p_certame: certameId })).then(normalizar)
      .catch((e) => { cache.delete(certameId); throw e; }));
  }
  return cache.get(certameId)!;
}

// ---------- Estágio de adesão ----------
export type Estagio = 'sem_gestor' | 'cadastro' | 'estruturado' | 'medindo';
export const ESTAGIOS: { k: Estagio; rotulo: string; dica: string }[] = [
  { k: 'sem_gestor', rotulo: 'Sem gestor', dica: 'Nenhum gestor do Prêmio ativo no tribunal' },
  { k: 'cadastro', rotulo: 'Em cadastro', dica: 'Gestor ativo, mas menos da metade dos itens com unidade responsável' },
  { k: 'estruturado', rotulo: 'Estruturado', dica: 'Metade ou mais dos itens com unidade responsável, ainda sem medição' },
  { k: 'medindo', rotulo: 'Medindo', dica: 'Já registra medições no certame' },
];
export function estagio(t: PATribunal): Estagio {
  if (!t.pessoas.gestores) return 'sem_gestor';
  if (t.itens.com_medicao > 0) return 'medindo';
  if (t.itens.total > 0 && t.itens.com_unidade / t.itens.total >= 0.5) return 'estruturado';
  return 'cadastro';
}

// ---------- Medição do período ----------
/** Envios esperados nos períodos encerrados: períodos × unidades que hoje têm itens (aproximação: a atribuição pode ter mudado). */
export const enviosEsperados = (t: PATribunal) => t.ciclos.encerrados * t.unidades.com_itens;
/** Fração (0–1) dos envios esperados que foram feitos; null sem período encerrado. */
export function taxaEnvio(t: PATribunal, soNoPrazo = false): number | null {
  const esp = enviosEsperados(t);
  if (!esp) return null;
  return Math.min(1, (soNoPrazo ? t.ciclos.no_prazo : t.ciclos.enviados) / esp);
}

// ---------- Qualidade dos dados ----------
export type Componente = 'responsavel' | 'meta' | 'diagnostico' | 'plano' | 'medicao' | 'completude' | 'envio';
export const COMPONENTES: { k: Componente; rotulo: string; curto: string; dica: string }[] = [
  { k: 'responsavel', rotulo: 'Unidade responsável', curto: 'Responsável', dica: 'Itens do certame com unidade responsável definida' },
  { k: 'meta', rotulo: 'Meta definida', curto: 'Meta', dica: 'Itens com meta de pontuação' },
  { k: 'diagnostico', rotulo: 'Diagnóstico', curto: 'Diagnóstico', dica: 'Itens com diagnóstico preenchido' },
  { k: 'plano', rotulo: 'Plano de ação', curto: 'Plano', dica: 'Itens com plano de ação preenchido' },
  { k: 'medicao', rotulo: 'Itens com medição', curto: 'Medição', dica: 'Itens com ao menos uma medição no certame' },
  { k: 'completude', rotulo: 'Medições completas', curto: 'Completas', dica: 'Registros da medição do período com pontuação, expectativa e feedback' },
  { k: 'envio', rotulo: 'Envio da medição', curto: 'Envio', dica: 'Envios das unidades nos períodos de medição encerrados' },
];
export interface Qualidade { componentes: Record<Componente, number | null>; indice: number | null }
const fr = (a: number, b: number) => (b > 0 ? a / b : null);
/** Cada componente de 0 a 1 (null = não se aplica ainda); índice = média dos componentes disponíveis, de 0 a 100.
 *  Tribunal sem gestor ou sem itens não tem índice. */
export function qualidade(t: PATribunal): Qualidade {
  const i = t.itens;
  const componentes: Record<Componente, number | null> = {
    responsavel: fr(i.com_unidade, i.total), meta: fr(i.com_meta, i.total), diagnostico: fr(i.com_diagnostico, i.total),
    plano: fr(i.com_plano, i.total), medicao: fr(i.com_medicao, i.total),
    completude: fr(t.medicoes.completos, t.medicoes.registros), envio: taxaEnvio(t),
  };
  const vals = Object.values(componentes).filter((v): v is number => v != null);
  const indice = !t.pessoas.gestores || !i.total || !vals.length ? null : (vals.reduce((a, b) => a + b, 0) / vals.length) * 100;
  return { componentes, indice };
}

// ---------- Resultado ----------
export const pctResultado = (t: PATribunal, k: 'atual' | 'expectativa' = 'atual') =>
  t.resultado && t.resultado.maximo > 0 ? (t.resultado[k] / t.resultado.maximo) * 100 : null;

// ---------- Estatística ----------
export function mediana(v: number[]): number | null {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

// ---------- Filtros ----------
export interface Filtro { ramo: string; porte: string }
export const PORTES: [string, string][] = [['pequeno', 'Pequeno'], ['medio', 'Médio'], ['grande', 'Grande']];
export const rotuloPorte = (p: string | null | undefined) => PORTES.find(([k]) => k === p)?.[1] ?? 'Sem porte';
export const passaFiltro = (f: Filtro, ramo: string, porte: string | null) =>
  (!f.ramo || f.ramo === ramo) && (!f.porte || f.porte === (porte ?? ''));

/** Desempenho por requisito no recorte: soma dos grupos (ramo × porte) que passam no filtro. */
export function requisitosNoFiltro(lista: PARequisito[], f: Filtro) {
  const por = new Map<string, { requisito_id: string; tribunais: number; com_dado: number; oficiais: number; atual: number; expectativa: number; maximo: number; cheios: number; zerados: number }>();
  for (const r of lista) {
    if (!passaFiltro(f, r.ramo, r.porte)) continue;
    const a = por.get(r.requisito_id) ?? { requisito_id: r.requisito_id, tribunais: 0, com_dado: 0, oficiais: 0, atual: 0, expectativa: 0, maximo: 0, cheios: 0, zerados: 0 };
    a.tribunais += r.tribunais; a.com_dado += r.com_dado; a.oficiais += r.oficiais;
    a.atual += r.atual; a.expectativa += r.expectativa; a.maximo += r.maximo; a.cheios += r.cheios; a.zerados += r.zerados;
    por.set(r.requisito_id, a);
  }
  return [...por.values()].filter((r) => r.com_dado > 0 && r.maximo > 0)
    .map((r) => ({ ...r, pct: (r.atual / r.maximo) * 100, pctExp: (r.expectativa / r.maximo) * 100 }));
}
