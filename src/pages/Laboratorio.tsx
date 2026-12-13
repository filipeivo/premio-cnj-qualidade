// Laboratório WebGL (/laboratorio): propostas de efeitos para o site, funcionando, para escolha.
// Página pública e sem dados do banco (todos os números são ilustrativos).
import { useEffect, useRef, useState } from 'preact/hooks';
import { Marca } from '../components/icons';
import { TemaToggle } from '../components/Shell';
import { Seg, toast } from '../components/ui';
import { PROPOSTAS, type Proposta } from '../laboratorio/propostas';
import type { Montagem } from '../laboratorio/base';
import './laboratorio.css';

type Voto = '' | 'quero' | 'talvez' | 'nao';
const CHAVE = 'lab-webgl-votos';
const ler = (): Record<string, Voto> => { try { return JSON.parse(localStorage.getItem(CHAVE) || '{}'); } catch { return {}; } };

const FONTES: [string, string][] = [
  ['three.js — WebGPURenderer (fallback automático para WebGL 2)', 'https://threejs.org/docs/pages/WebGPURenderer.html'],
  ['100 dicas de desempenho em three.js (2026)', 'https://www.utsubo.com/blog/threejs-best-practices-100-tips'],
  ['WebGPU × WebGL em cena real (r/threejs)', 'https://www.reddit.com/r/threejs/comments/1vbj3ca/we_tested_webgpu_vs_webgl_in_a_real_threejs_scene/'],
  ['Limite de contextos WebGL por página (fórum three.js)', 'https://discourse.threejs.org/t/how-many-renderers-is-too-many/58774'],
  ['Vários canvases, um contexto (WebGL Fundamentals)', 'https://webglfundamentals.org/webgl/lessons/webgl-multiple-views.html'],
  ['Vitrine de visualização de dados com three.js', 'https://threejsresources.com/showcase/categories/data-visualization'],
  ['Demos three.js no Codrops', 'https://tympanus.net/codrops/hub/tag/three-js/'],
  ['Exemplos oficiais do three.js', 'https://threejs.org/examples/'],
];

export default function Laboratorio() {
  const reduzido = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [animar, setAnimar] = useState(!reduzido);
  const [votos, setVotos] = useState<Record<string, Voto>>(ler);
  const webgl = useRef<boolean | null>(null);
  if (webgl.current === null) { try { webgl.current = !!document.createElement('canvas').getContext('webgl2'); } catch { webgl.current = false; } }
  useEffect(() => { document.title = 'Laboratório WebGL · Prêmio CNJ de Qualidade'; }, []);

  const votar = (id: string, v: Voto) => {
    const n = { ...votos, [id]: votos[id] === v ? '' : v };
    setVotos(n);
    try { localStorage.setItem(CHAVE, JSON.stringify(n)); } catch { /* */ }
  };
  const contagem = (v: Voto) => PROPOSTAS.filter((p) => votos[p.id] === v).length;
  const copiar = async () => {
    const linha = (v: Voto, rot: string) => {
      const l = PROPOSTAS.filter((p) => votos[p.id] === v).map((p) => `${PROPOSTAS.indexOf(p) + 1}. ${p.titulo}`);
      return l.length ? `${rot}:\n${l.map((x) => '  - ' + x).join('\n')}` : '';
    };
    const txt = ['Escolhas do Laboratório WebGL', linha('quero', 'Quero'), linha('talvez', 'Talvez'), linha('nao', 'Não quero')].filter(Boolean).join('\n\n');
    try { await navigator.clipboard.writeText(txt); toast('Escolhas copiadas. Cole na conversa com o Claude.'); }
    catch { toast('Não foi possível copiar; selecione o texto manualmente.', 'error'); }
  };

  return (
    <div class="lab">
      <header class="lab-topo">
        <a href="/" class="row lab-marca"><Marca size={28} /><b>Prêmio CNJ de Qualidade</b><span class="lab-tag">Laboratório WebGL</span></a>
        <div class="row">
          <button class="btn sm" aria-pressed={animar} onClick={() => setAnimar(!animar)}>{animar ? 'Pausar animações' : 'Ligar animações'}</button>
          <TemaToggle />
        </div>
      </header>

      <section class="lab-intro">
        <p class="lab-eyebrow">Propostas · dezembro de 2026</p>
        <h1>10 recursos WebGL para deixar a plataforma <em>mais bonita e dinâmica</em></h1>
        <p class="muted">
          Cada cartão abaixo está funcionando de verdade, com three.js (a mesma biblioteca da página de entrada) e as cores da marca.
          Interaja, troque o tema (claro/escuro) no canto superior e marque <b>Quero</b>, <b>Talvez</b> ou <b>Não</b>.
          No fim, copie suas escolhas. <b>Todos os números são ilustrativos</b>; nenhuma demo lê o banco.
        </p>
        {!webgl.current && <div class="alert error">Este navegador não oferece WebGL 2: as demonstrações não vão aparecer.</div>}
        {reduzido && <div class="alert info">Seu sistema pede <i>reduzir movimento</i>: as animações começam pausadas (cada interação desenha alguns quadros).</div>}
      </section>

      <section class="card lab-pesquisa">
        <h2>O que a pesquisa mostrou</h2>
        <ul>
          <li><b>WebGL 2 continua sendo a base segura.</b> O three.js já tem o <i>WebGPURenderer</i>, que cai para WebGL 2 sozinho; em cenas reais ele reduz chamadas de desenho, mas ainda tem regressões em alguns casos. Recomendação: manter WebGL 2 agora e migrar depois, quando a plataforma tiver cenas pesadas.</li>
          <li><b>Efeitos que mais funcionam em painéis de dados:</b> fundos em shader (ruído/aurora), mapas e gráficos 3D com seleção, partículas para números de destaque, materiais físicos (PBR) para "troféus" e pós-processamento de brilho (bloom).</li>
          <li><b>Limite de ~16 contextos WebGL por página:</b> esta página só cria o contexto do cartão visível e o descarta ao sair da tela. No site, cada página deve ter no máximo 1–2 canvases (ou um canvas compartilhado com <i>scissor</i>).</li>
          <li><b>Desempenho:</b> pixel ratio limitado a 2, animação pausada fora da tela/aba, <i>InstancedMesh</i> para muitos objetos iguais, cálculo na GPU (shaders) em vez de JavaScript por quadro e carregamento sob demanda (o three.js só baixa nas páginas que o usam).</li>
          <li><b>Acessibilidade e órgãos públicos:</b> respeitar <i>prefers-reduced-motion</i>, nunca colocar informação só no 3D (sempre há a tabela/texto equivalente), ter alternativa sem WebGL (como o hero 2D atual) e não usar recursos externos (a CSP do site bloqueia).</li>
        </ul>
        <details>
          <summary>Fontes consultadas</summary>
          <ul class="lab-fontes">{FONTES.map(([t, u]) => <li><a href={u} target="_blank" rel="noopener noreferrer">{t}</a></li>)}</ul>
        </details>
      </section>

      <div class="lab-lista">
        {PROPOSTAS.map((p, i) => <Cartao key={p.id} p={p} n={i + 1} animar={animar} voto={votos[p.id] ?? ''} onVoto={(v) => votar(p.id, v)} />)}
      </div>

      <section class="card lab-proximo">
        <h2>Como seguir</h2>
        <ol>
          <li>Marque as propostas e clique em <b>Copiar escolhas</b> (barra no rodapé).</li>
          <li>Cole o texto na conversa: cada escolha vira uma tarefa de integração na página indicada em "Onde".</li>
          <li>As recomendadas para começar (maior efeito, menor custo): <b>1. Aurora</b>, <b>4. Indicador em partículas</b> e <b>6. Celebração</b>; em seguida <b>2. Mapa 3D</b> no painel do administrador.</li>
        </ol>
      </section>

      <div class="lab-barra" role="region" aria-label="Suas escolhas">
        <span><b>{contagem('quero')}</b> quero · <b>{contagem('talvez')}</b> talvez · <b>{contagem('nao')}</b> não · {PROPOSTAS.length - contagem('quero') - contagem('talvez') - contagem('nao')} sem resposta</span>
        <div class="row">
          <button class="btn sm ghost" onClick={() => { setVotos({}); try { localStorage.removeItem(CHAVE); } catch { /* */ } }}>Limpar</button>
          <button class="btn sm primary" onClick={copiar}>Copiar escolhas</button>
        </div>
      </div>
    </div>
  );
}

const ESTRELAS = (n: number) => '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
const ESFORCO = { P: 'Pequeno (≤ 1 dia)', M: 'Médio (2–3 dias)', G: 'Grande (1 semana)' };

function Cartao({ p, n, animar, voto, onVoto }: { p: Proposta; n: number; animar: boolean; voto: Voto; onVoto: (v: Voto) => void }) {
  const palco = useRef<HTMLDivElement>(null);
  const dica = useRef<HTMLDivElement>(null);
  const legenda = useRef<HTMLDivElement>(null);
  const mont = useRef<Montagem | null>(null);
  const animarRef = useRef(animar);
  const [fps, setFps] = useState<number | null>(null);
  const [erro, setErro] = useState('');
  animarRef.current = animar;

  useEffect(() => { mont.current?.setAnimar(animar); }, [animar]);
  useEffect(() => {
    let vivo = true, carregando = false;
    const ligar = async () => {
      if (mont.current || carregando) return;
      carregando = true;
      try {
        const [fab, base] = await Promise.all([p.carregar(), import('../laboratorio/base')]);
        if (!vivo || !visivel) return;
        // canvas novo a cada montagem: um canvas cujo contexto foi descartado (forceContextLoss) não serve mais
        const cv = document.createElement('canvas');
        cv.setAttribute('role', 'img');
        cv.setAttribute('aria-label', 'Demonstração: ' + p.titulo);
        palco.current!.prepend(cv);
        try { mont.current = base.montar(cv, dica.current, legenda.current, fab, { animar: animarRef.current, onFps: setFps }); }
        catch (e) { cv.remove(); throw e; }
      } catch (e) { setErro('Não foi possível iniciar esta demonstração: ' + (e as Error).message); }
      finally { carregando = false; }
    };
    const desligar = () => {
      mont.current?.destroy(); mont.current = null; setFps(null);
      palco.current?.querySelectorAll('canvas').forEach((c) => c.remove());
    };
    let visivel = false;
    const io = new IntersectionObserver(([e]) => {
      visivel = e.isIntersecting;
      if (visivel) ligar(); else desligar();
    }, { rootMargin: '150px 0px' });
    io.observe(palco.current!);
    return () => { vivo = false; io.disconnect(); desligar(); };
  }, []);

  return (
    <article class={'card lab-card' + (voto ? ' voto-' + voto : '')} id={p.id}>
      <header class="lab-card-topo">
        <div>
          <span class="lab-num">{String(n).padStart(2, '0')}</span>
          <h2>{p.titulo}</h2>
          <p class="lab-onde"><b>Onde:</b> {p.onde}</p>
        </div>
        <Seg<Voto> label={'Sua escolha para ' + p.titulo} valor={voto}
          opcoes={[['quero', 'Quero'], ['talvez', 'Talvez'], ['nao', 'Não']]} onChange={onVoto} />
      </header>
      <div class={'lab-palco lab-palco-' + p.id} ref={palco} style={{ height: (p.altura ?? 320) + 'px' }}>
        {p.id === 'aurora' && <div class="lab-aurora-texto"><h3>Painel do tribunal</h3><p>Acompanhe a pontuação, a expectativa e as pendências do certame 2027.</p></div>}
        <div class="lab-dica" ref={dica} aria-hidden="true" />
        <div class="lab-legenda" ref={legenda} aria-hidden="true" />
        {fps !== null && <span class="lab-fps" title="Quadros por segundo nesta máquina">{fps} fps</span>}
        {erro && <div class="alert error lab-erro">{erro}</div>}
      </div>
      <div class="lab-controles row wrap">
        <span class="muted lab-uso">{p.dicaUso}</span>
        {p.acoes?.map((a) => <button class="btn sm" onClick={() => mont.current?.acao(a.id)}>{a.rotulo}</button>)}
      </div>
      <div class="lab-info">
        <p>{p.resumo}</p>
        <p><b>Por que:</b> {p.porque}</p>
        <dl>
          <div><dt>Impacto visual</dt><dd class="lab-estrelas" aria-label={p.impacto + ' de 5'}>{ESTRELAS(p.impacto)}</dd></div>
          <div><dt>Custo de GPU</dt><dd>{p.custo}</dd></div>
          <div><dt>Esforço de integração</dt><dd>{ESFORCO[p.esforco]}</dd></div>
        </dl>
        <p class="lab-cuidados"><b>Cuidados:</b> {p.cuidados}</p>
      </div>
    </article>
  );
}
