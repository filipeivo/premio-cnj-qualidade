// Simulação mínima do Supabase para o teste de layout no celular (scripts/ux-celular/rodar.sh):
//   /rest/v1/*  → PostgREST local (banco com as migrações e o seed.sql)
//   /auth/v1/*  → usuário fixo (o admin de teste), sem senha
// Também exporta o segredo e os JWTs usados pelo PostgREST, pelo app (chave anon) e pelo navegador (sessão).
import crypto from 'node:crypto';
import http from 'node:http';

export const SEGREDO = 'segredo-local-do-teste-de-layout-com-32-caracteres';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const assinar = (p) => {
  const h = b64({ alg: 'HS256', typ: 'JWT' }), c = b64(p);
  return `${h}.${c}.${crypto.createHmac('sha256', SEGREDO).update(`${h}.${c}`).digest('base64url')}`;
};
export const USUARIO_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
export const ANON = assinar({ role: 'anon', iss: 'supabase', exp: 4102444800 });
export const ACESSO = assinar({ sub: USUARIO_ID, role: 'authenticated', aud: 'authenticated', aal: 'aal1',
  amr: [{ method: 'password', timestamp: 1765000000 }], email: 'admin@teste.jus.br', session_id: 'teste', exp: 4102444800 });
export const USUARIO = { id: USUARIO_ID, aud: 'authenticated', role: 'authenticated', email: 'admin@teste.jus.br',
  app_metadata: { provider: 'email' }, user_metadata: { nome: 'Admin de Teste' }, factors: [], created_at: '2026-01-01T00:00:00Z' };
export const SESSAO = { access_token: ACESSO, refresh_token: 'teste', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: USUARIO };

export function iniciar(porta, portaPostgrest) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const json = (res, cod, corpo) => { res.writeHead(cod, { 'content-type': 'application/json', ...cors }); res.end(JSON.stringify(corpo)); };
  return http.createServer((req, res) => {
    if (req.method === 'OPTIONS') return json(res, 200, {});
    if (req.url.startsWith('/rest/v1/')) {
      const p = http.request({ host: '127.0.0.1', port: portaPostgrest, path: req.url.slice(8), method: req.method,
        headers: { ...req.headers, host: `127.0.0.1:${portaPostgrest}` } }, (r) => { res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res); });
      p.on('error', (e) => json(res, 502, { message: String(e) }));
      return req.pipe(p);
    }
    if (req.url.startsWith('/auth/v1/user')) return json(res, 200, USUARIO);
    if (req.url.startsWith('/auth/v1/token')) return json(res, 200, SESSAO);
    if (req.url.startsWith('/auth/v1/factors')) return json(res, 200, []);
    return json(res, 404, { message: 'não simulado: ' + req.url });
  }).listen(porta);
}

// node servidor.mjs <porta> <porta do PostgREST>: sobe o proxy; "node servidor.mjs env" imprime as variáveis
if (process.argv[1]?.endsWith('servidor.mjs')) {
  if (process.argv[2] === 'env') {
    console.log(`SEGREDO_JWT='${SEGREDO}'\nANON_KEY='${ANON}'`);
  } else {
    iniciar(Number(process.argv[2] || 54400), Number(process.argv[3] || 3100));
    console.log(`proxy do Supabase em :${process.argv[2] || 54400}`);
  }
}
