// Teste de layout no celular: em cada perfil (admin, gestor, Ponto Focal) e largura (360 e 390 px), abre as telas do app
// num Chromium que emula um celular e falha se:
//   1. a página ficar mais larga que a tela (o celular encolheria tudo para caber);
//   2. algum campo tiver letra menor que 16 px (o iPhone amplia a página ao tocar nele);
//   3. a janela "Nova unidade" passar da tela.
// Uso: scripts/ux-celular/rodar.sh (sobe banco, API e app). Variáveis: APP (URL do app), API (URL do proxy do Supabase).
// CAPTURAS=pasta grava uma captura de cada tela.
import fs from 'node:fs';
import { chromium, devices } from 'playwright';
import { SESSAO, ACESSO, ANON } from './servidor.mjs';

const APP = process.env.APP || 'http://127.0.0.1:5180';
const API = process.env.API || 'http://localhost:54400';
const CAPTURAS = process.env.CAPTURAS || '';
const LARGURAS = [360, 390];
const PERFIS = ['admin', 'gestor', 'usuario'];

const api = async (caminho, corpo) => {
  const r = await fetch(API + '/rest/v1/' + caminho, {
    method: corpo ? 'POST' : 'GET',
    headers: { apikey: ANON, authorization: 'Bearer ' + ACESSO, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (!r.ok) throw new Error(`${caminho}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
};

const [tribunal] = await api('tribunais?select=id&sigla=eq.TJSC');
const [certame] = await api('certames?select=id&ativo=eq.true');
const [criterio] = await api(`acompanhamentos?select=criterio_id&tribunal_id=eq.${tribunal.id}&diagnostico=not.is.null&limit=1`);
const [ciclo] = await api(`ciclos_medicao?select=id&tribunal_id=eq.${tribunal.id}&certame_id=eq.${certame.id}&order=data_referencia.desc&limit=1`);
const ROTAS = ['/', '/criterios', `/criterios/${criterio.criterio_id}`, '/medicao', `/medicao/${ciclo.id}`, '/unidades', '/usuarios',
  '/tribunal', '/perfil', '/admin/certames', '/admin/criterios', '/admin/subpremios', '/admin/tribunais', '/admin/usuarios', '/publico'];

const navegador = await chromium.launch();
const falhas = [];
let telas = 0;
if (CAPTURAS) fs.mkdirSync(CAPTURAS, { recursive: true });

for (const perfil of PERFIS) {
  await api('rpc/usar_perfil', { p_perfil: perfil });
  for (const largura of LARGURAS) {
    const ctx = await navegador.newContext({ viewport: { width: largura, height: 780 }, isMobile: true, hasTouch: true,
      deviceScaleFactor: 1, userAgent: devices['Pixel 7'].userAgent });
    await ctx.addInitScript(([s, t]) => {
      localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s));
      localStorage.setItem('tribunal', t);
    }, [SESSAO, tribunal.id]);
    const pagina = await ctx.newPage();
    const erros = [];
    pagina.on('pageerror', (e) => erros.push(String(e)));
    for (const rota of ROTAS) {
      await pagina.goto(APP + rota, { waitUntil: 'networkidle' });
      await pagina.waitForTimeout(400);
      const m = await pagina.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const largos = [];
        if (document.documentElement.scrollWidth > vw) {
          const temRolagem = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.width && r.right > vw + 1 && !temRolagem(el) && !(el.parentElement && el.parentElement.getBoundingClientRect().right > vw + 1 && el.parentElement !== document.body))
              largos.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')} (${Math.round(r.width)} px)`);
          }
        }
        // só campos de digitação/escolha visíveis (caixa de seleção e campo oculto para leitor de tela não ampliam a página)
        const campos = [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=hidden]), select, textarea')]
          .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 8 && r.height > 8 && parseFloat(getComputedStyle(e).fontSize) < 16; })
          .map((e) => `${e.tagName.toLowerCase()}.${e.className} (${getComputedStyle(e).fontSize})`);
        return { vw, sw: document.documentElement.scrollWidth, largos: largos.slice(0, 5), campos: campos.slice(0, 5) };
      });
      telas++;
      const onde = `${perfil} ${largura}px ${rota}`;
      if (m.sw > m.vw) falhas.push(`${onde}: página com ${m.sw} px numa tela de ${m.vw} px · ${m.largos.join(', ')}`);
      if (m.campos.length) falhas.push(`${onde}: campo com letra < 16 px · ${m.campos.join(', ')}`);
      if (CAPTURAS) await pagina.screenshot({ path: `${CAPTURAS}/${perfil}-${largura}${rota.replace(/\//g, '_') || '_'}.png` });
    }
    if (perfil === 'gestor') {
      await pagina.goto(APP + '/unidades', { waitUntil: 'networkidle' });
      await pagina.getByRole('button', { name: /Nova unidade/ }).click();
      await pagina.waitForTimeout(500);   // a janela sobe com animação (translateY) de 0,2 s
      const j = await pagina.evaluate(() => { const r = document.querySelector('.modal').getBoundingClientRect(); return { l: r.left, r: r.right, b: r.bottom, vw: document.documentElement.clientWidth, vh: innerHeight }; });
      if (j.l < 0 || j.r > j.vw + 1 || j.b > j.vh + 1) falhas.push(`${perfil} ${largura}px janela "Nova unidade" fora da tela: ${JSON.stringify(j)}`);
    }
    if (erros.length) falhas.push(`${perfil} ${largura}px: erro de JavaScript · ${erros.slice(0, 3).join(' | ')}`);
    await ctx.close();
  }
}
await api('rpc/usar_perfil', { p_perfil: 'admin' });
await navegador.close();

console.log(`${telas} telas verificadas (${PERFIS.length} perfis × ${LARGURAS.length} larguras × ${ROTAS.length} rotas).`);
if (falhas.length) {
  console.log(`\n${falhas.length} falha(s):`);
  for (const f of falhas) console.log(' ✗ ' + f);
  process.exit(1);
}
console.log('ok: nenhuma tela mais larga que o celular, nenhum campo com zoom do iPhone, janela dentro da tela.');
