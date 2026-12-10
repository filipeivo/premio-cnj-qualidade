// Coleta automática pela API Pública do DataJud (scripts/coletar-datajud.py, tabela datajud_coletas – 028).
import { sb } from './supabase';
import { useAsync } from './app';

/** Itens que o coletor mede pela API Pública (sufixo do código, sem o ano). Manter igual a COLETAVEIS do script. */
export const COLETAVEIS_DATAJUD: Record<string, string> = {
  'DAT.12.I.a1': 'Processos com assuntos válidos',
  'DAT.12.I.a2': 'Processos com movimentos válidos e de último nível',
  'DAT.12.I.a3': 'Movimentos com complementos tabelados válidos',
  'DAT.12.I.c1': 'Remessas com complemento válido',
  'DAT.12.I.c5': 'Processos com sessão do júri com complemento válido',
  'DAT.12.I.d2': 'Movimentos com órgão julgador',
  'DAT.12.III.a': 'Unidades com 100% de classes válidas',
  'DAT.12.III.b': 'Unidades com 99% de assuntos válidos',
};
export const sufixoItem = (codigo: string) => codigo.replace(/^\d{4}\./, '');
export const coletavelDatajud = (codigo: string) => sufixoItem(codigo) in COLETAVEIS_DATAJUD;

export interface ItemColetado {
  item: string; nome: string; valor: number | null; numerador: number; denominador: number; base: string; regra: string;
  gravado?: boolean; motivo?: string; data?: string;
}
export interface ColetaDatajud {
  id: string; tribunal_id: string; certame_id: string | null; executada_em: string;
  modo: 'verificacao' | 'amostra' | 'completo'; status: 'ok' | 'chave_invalida' | 'indisponivel' | 'erro';
  mensagem: string | null; documentos_indice: number | null; processos: number | null; data_referencia: string | null;
  itens: ItemColetado[];
}
export const STATUS_COLETA: Record<ColetaDatajud['status'], string> = {
  ok: 'API funcionando', chave_invalida: 'Chave da API invalidada pelo CNJ', indisponivel: 'API indisponível', erro: 'Erro na coleta',
};

/** Última execução do coletor (qualquer tipo) e última coleta concluída do tribunal. null = banco sem a migração 028. */
export function useColetaDatajud(tribunalId: string | undefined, ativo = true) {
  return useAsync(async () => {
    if (!tribunalId || !ativo) return null;
    const { data, error } = await sb.from('datajud_coletas').select('*').eq('tribunal_id', tribunalId)
      .order('executada_em', { ascending: false }).limit(30);
    if (error) return null;
    const lista = (data ?? []) as ColetaDatajud[];
    return { ultima: lista[0] ?? null, coleta: lista.find((x) => x.status === 'ok' && x.modo !== 'verificacao') ?? null };
  }, [tribunalId, ativo]);
}
