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
  if (/update or delete on table .* violates foreign key constraint/i.test(m))
    return 'Não é possível excluir: o registro está em uso (acompanhamentos, medições ou resultados oficiais de algum tribunal). Inative-o em vez de excluir.';
  if (/Database error saving new user/i.test(m)) return 'Não foi possível concluir o cadastro. Use seu e-mail institucional (.jus.br) e o tribunal correto; se você recebeu um convite, entre pelo link enviado por e-mail.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Falha de conexão. Verifique sua internet.';
  // Mensagens do Supabase Auth (chegam em inglês)
  if (/Error sending .*email/i.test(m)) return 'Não foi possível enviar o e-mail agora. Tente novamente em alguns minutos; se persistir, avise o administrador.';
  const espera = m.match(/only request this after (\d+) seconds?/i);
  if (espera) return `Por segurança, aguarde ${espera[1]} segundos antes de pedir novamente.`;
  if (/rate limit|too many requests/i.test(m)) return 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.';
  if (/Email not confirmed/i.test(m)) return 'Seu e-mail ainda não foi confirmado: abra o link enviado no cadastro. No e-mail institucional ele pode levar alguns minutos para chegar; confira também o spam e a quarentena.';
  if (/Unable to validate email address|invalid format/i.test(m)) return 'E-mail inválido.';
  if (/should be different from the old password/i.test(m)) return 'A nova senha deve ser diferente da atual.';
  if (/Token has expired|link is invalid|has expired/i.test(m)) return 'O link expirou ou já foi usado. Peça um novo.';
  if (/Auth session missing|JWT expired/i.test(m)) return 'Sua sessão expirou. Entre novamente.';
  if (/Signups not allowed/i.test(m)) return 'Novos cadastros estão desativados no momento.';
  if (/weak password|Password should contain/i.test(m)) return 'Senha fraca. Use uma senha mais longa, com letras e números.';
  if (/unidade_responsaveis_check/i.test(m)) return 'A data de fim não pode ser anterior à data de início.';
  // Papel "usuario" é exibido como "Ponto Focal" (as mensagens do banco ainda usam "usuário")
  if (/Usuário de unidade precisa estar vinculado/i.test(m)) return 'O Ponto Focal precisa estar vinculado a uma unidade.';
  if (/Esta unidade já possui um usuário ativo/i.test(m)) return 'Esta unidade já possui um Ponto Focal ativo.';
  if (/atuar como gestor ou usuário/i.test(m)) return 'Vincule seu usuário a um tribunal para atuar como gestor ou Ponto Focal.';
  if (/ver o sistema como usuário dela/i.test(m)) return 'Vincule seu usuário a uma unidade para ver o sistema como Ponto Focal dela.';
  return m;
}

/**
 * Reenvia o link de confirmação do cadastro (o e-mail institucional pode demorar ou ficar retido na quarentena).
 * O link novo invalida o anterior. null = enviado; senão, a mensagem de erro.
 */
export async function reenviarConfirmacao(email: string, captchaToken?: string): Promise<string | null> {
  const { error } = await sb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: location.origin + '/', captchaToken } });
  return error ? msgErro(error) : null;
}

/** Envia (ou reenvia) por e-mail o convite de acesso, pela Edge Function "convidar". null = enviado; senão, a mensagem de erro. */
export async function enviarConvite(conviteId: string): Promise<string | null> {
  const { data, error } = await sb.functions.invoke('convidar', { body: { convite_id: conviteId } });
  if (error) {
    // erro devolvido pela função (FunctionsHttpError traz a resposta em `context`)
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) return String(j.erro); } catch { /* sem corpo */ }
    return msgErro(error);
  }
  return (data as { enviado?: boolean } | null)?.enviado ? null : 'O servidor não confirmou o envio do convite.';
}
