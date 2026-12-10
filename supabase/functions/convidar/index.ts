// Edge Function "convidar" (Supabase, Deno): envia por e-mail o convite de acesso de um registro de `convites`.
// Chamada pelo app (gestor ou admin) com o JWT de quem está logado. A função só envia se ESSA pessoa enxerga o convite
// pela RLS de `convites` (admin; gestor do tribunal para convite de usuário de unidade).
// O convite usa o Supabase Auth (auth.admin.inviteUserByEmail): a conta nasce sem senha e só quem abre o link do e-mail
// entra, define a senha (/confirmar?type=invite) e tem o perfil ativado (migração 028). Reenviar = chamar de novo.
// Segredos padrão da função: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY. Opcional: APP_URL.
import { createClient } from 'npm:@supabase/supabase-js@2';

const APP_URL = (Deno.env.get('APP_URL') || 'https://premio-cnj-qualidade.vercel.app').replace(/\/$/, '');
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405);

  const auth = req.headers.get('Authorization') ?? '';
  let conviteId = '';
  try { conviteId = String((await req.json())?.convite_id ?? ''); } catch { /* corpo inválido */ }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conviteId)) return json({ erro: 'Convite inválido.' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  // consulta com o JWT de quem chamou: a RLS decide se essa pessoa pode gerir o convite (chave anon = ninguém)
  const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: conv, error } = await comoUsuario.from('convites').select('id, email, usado_em').eq('id', conviteId).maybeSingle();
  if (error) return json({ erro: 'Não foi possível consultar o convite.' }, 500);
  if (!conv) return json({ erro: 'Convite não encontrado ou sem permissão para enviá-lo.' }, 403);
  if (conv.usado_em) return json({ erro: 'Este convite já foi aceito.' }, 409);

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { error: e2 } = await admin.auth.admin.inviteUserByEmail(conv.email, { redirectTo: `${APP_URL}/confirmar` });
  if (e2) {
    const jaTem = /already (been )?registered|email_exists/i.test(e2.message);
    return json({ erro: jaTem ? 'Este e-mail já tem conta na plataforma: aprove o cadastro pendente em Usuários.' : e2.message }, jaTem ? 409 : 502);
  }
  return json({ enviado: true, email: conv.email });
});
