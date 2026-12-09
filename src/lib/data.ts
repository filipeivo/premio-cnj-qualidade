import { sb } from './supabase';
import type { Certame, Criterio, Eixo, Estrutura, Painel, Ramo, Selo, SubPremio, Tribunal, Unidade } from './types';

const cache = new Map<string, Promise<unknown>>();
function memo<T>(k: string, f: () => Promise<T>): Promise<T> {
  if (!cache.has(k)) cache.set(k, f().catch((e) => { cache.delete(k); throw e; }));
  return cache.get(k) as Promise<T>;
}
export const invalidar = (prefixo = '') => { for (const k of [...cache.keys()]) if (k.startsWith(prefixo)) cache.delete(k); };

async function q<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export const getRamos = () => memo('ramos', () => q<Ramo[]>(sb.from('ramos').select('*').order('ordem')));
export const getTribunais = () => memo('tribunais', () => q<Tribunal[]>(sb.from('tribunais').select('*').order('sigla')));
export const getCertames = () => memo('certames', () => q<Certame[]>(sb.from('certames').select('*').order('ano', { ascending: false })));

export const getEstrutura = (certameId: string) => memo('estrutura:' + certameId, async (): Promise<Estrutura> => {
  const [certame, eixos, selos, subpremios, criterios] = await Promise.all([
    q<Certame>(sb.from('certames').select('*').eq('id', certameId).single()),
    q<Eixo[]>(sb.from('eixos').select('*').eq('certame_id', certameId).order('ordem')),
    q<Selo[]>(sb.from('selos').select('*').eq('certame_id', certameId).order('ordem')),
    q<SubPremio[]>(sb.from('subpremios').select('*').eq('certame_id', certameId).order('nome')),
    q<Criterio[]>(sb.from('criterios').select('*, criterio_ramos(*)').eq('certame_id', certameId).order('ordem').order('codigo')),
  ]);
  return { certame, eixos, selos: selos.map((s) => ({ ...s, percentual_minimo: Number(s.percentual_minimo) })), subpremios, criterios };
});

export const getPainel = (certameId: string, tribunalId: string) =>
  memo(`painel:${certameId}:${tribunalId}`, () =>
    q<Painel>(sb.rpc('painel', { p_certame: certameId, p_tribunal: tribunalId })));

export const getUnidades = (tribunalId: string) =>
  memo('unidades:' + tribunalId, () => q<Unidade[]>(sb.from('unidades').select('*').eq('tribunal_id', tribunalId).order('sigla')));

export { q };
