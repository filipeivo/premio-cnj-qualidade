import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const configurado = Boolean(url && key);

export const sb = createClient(url || 'http://localhost', key || 'anon', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** Converte erros do Supabase/Postgres em mensagens legíveis. */
export function msgErro(e: unknown): string {
  const err = e as { message?: string; code?: string; details?: string } | null;
  const m = err?.message || String(e);
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha inválidos.';
  if (/User already registered/i.test(m)) return 'Este e-mail já está cadastrado.';
  if (/Password should be at least/i.test(m)) return 'A senha deve ter pelo menos 8 caracteres.';
  if (/row-level security/i.test(m)) return 'Você não tem permissão para esta operação.';
  if (/duplicate key/i.test(m)) return 'Registro já existente (duplicado).';
  if (/Database error saving new user/i.test(m)) return 'Não foi possível concluir o cadastro. Verifique o tribunal selecionado.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Falha de conexão. Verifique sua internet.';
  return m;
}
