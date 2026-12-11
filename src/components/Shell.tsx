import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, getTema, setTema, type Tema, type ModoPerfil } from '../lib/app';
import { useCiclos } from '../lib/ciclos';
import { PAPEL } from '../lib/format';
import { Icon, Marca } from './icons';
import { toast } from './ui';

/** Admin vinculado a um tribunal (e, opcionalmente, a uma unidade) escolhe com que perfil usar o sistema. */
export function TrocaPerfil({ compacto = false }: { compacto?: boolean }) {
  const { podeAlternar, podeUsuario, papelAtivo, perfil, tribunais, alternarPerfil } = useApp();
  const { route } = useLocation();
  const [carregando, setCarregando] = useState(false);
  const selId = useId();
  if (!podeAlternar) return null;
  const sigla = tribunais.find((t) => t.id === perfil?.tribunal_id)?.sigla ?? 'tribunal';
  const unidade = perfil?.unidade?.sigla ?? 'unidade';
  const atual: ModoPerfil = papelAtivo === 'gestor' || papelAtivo === 'usuario' ? papelAtivo : 'admin';
  const trocar = async (modo: ModoPerfil) => {
    if (modo === atual || carregando) return;
    setCarregando(true);
    const erro = await alternarPerfil(modo);
    setCarregando(false);
    if (erro) { toast(erro, 'error'); return; }
    toast(modo === 'gestor' ? `Você está vendo o sistema como Gestor do Prêmio do ${sigla}.`
      : modo === 'usuario' ? `Você está vendo o sistema como Ponto Focal da unidade ${unidade} (${sigla}).`
      : 'Você voltou ao perfil de administrador.');
    route('/');
  };
  return (
    <div class={'troca-perfil' + (compacto ? ' compacto' : '')}>
      <label class="small muted" for={selId}>Ver como</label>
      <select id={selId} class="select sm" value={atual} disabled={carregando} aria-busy={carregando}
        onChange={(e) => trocar((e.target as HTMLSelectElement).value as ModoPerfil)}>
        <option value="admin">Administrador</option>
        <option value="gestor">Gestor do Prêmio · {sigla}</option>
        {podeUsuario && <option value="usuario">Ponto Focal · {unidade}</option>}
      </select>
    </div>
  );
}

export function TemaToggle() {
  const [t, setT] = useState<Tema>(getTema());
  const prox: Record<Tema, Tema> = { auto: 'light', light: 'dark', dark: 'auto' };
  const rot: Record<Tema, string> = { auto: 'Tema automático', light: 'Tema claro', dark: 'Tema escuro' };
  const ic: Record<Tema, string> = { auto: 'auto', light: 'sol', dark: 'lua' };
  return (
    <button class="btn ghost icon" title={rot[t] + ' (clique para alternar)'} aria-label={rot[t]}
      onClick={() => { const n = prox[t]; setTema(n); setT(n); }}>
      <Icon n={ic[t]} />
    </button>
  );
}

function NavLink({ href, icone, children }: { href: string; icone: string; children: ComponentChildren }) {
  const { path } = useLocation();
  const ativo = href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
  return <a href={href} aria-current={ativo ? 'page' : undefined}><Icon n={icone} />{children}</a>;
}

/** Item do menu da medição do período, com aviso quando há período aberto (e, para a unidade, ainda não enviado). */
function NavMedicao() {
  const { papelAtivo } = useApp();
  const { abertos } = useCiclos();
  const pendente = papelAtivo === 'usuario' ? abertos.some((c) => !c.enviados) : abertos.length > 0;
  return (
    <NavLink href="/medicao" icone="calendario">
      <span class="grow">Medição do período</span>
      {pendente && <span class="badge accent" style={{ fontSize: 10.5, padding: '0 6px' }}>{papelAtivo === 'usuario' ? 'pendente' : 'aberta'}</span>}
    </NavLink>
  );
}

const CHAVE_MENU = 'menu-recolhido';
const GAVETA = '(max-width: 900px)';

export function Shell({ children }: { children: ComponentChildren }) {
  const { perfil, tribunal, tribunais, certames, certame, isAdmin, isGestor, papelAtivo, modoGestor, modoUsuario, alternarPerfil, setCertameId, setTribunalId, sair } = useApp();
  const { route } = useLocation();
  // Celular/tablet (até 900 px): o menu é uma gaveta (aberto). Computador: o menu pode ser recolhido (lembrado no navegador).
  const [aberto, setAberto] = useState(false);
  const [recolhido, setRecolhido] = useState(() => localStorage.getItem(CHAVE_MENU) === '1');
  const { path } = useLocation();
  useEffect(() => setAberto(false), [path]);
  useEffect(() => {
    if (!aberto) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aberto]);
  const gaveta = () => window.matchMedia(GAVETA).matches;
  const alternarMenu = () => {
    if (gaveta()) { setAberto((a) => !a); return; }
    setRecolhido((r) => { localStorage.setItem(CHAVE_MENU, r ? '0' : '1'); return !r; });
  };
  const menuVisivel = gaveta() ? aberto : !recolhido;
  const voltarAdmin = async () => {
    const erro = await alternarPerfil('admin');
    if (erro) toast(erro, 'error'); else { toast('Você voltou ao perfil de administrador.'); route('/'); }
  };

  return (
    <div class={'app' + (recolhido ? ' recolhido' : '')}>
      <aside id="menu-lateral" class={'sidebar' + (aberto ? ' open' : '')} aria-label="Navegação principal">
        <div class="brand"><Marca /><div><b>Prêmio CNJ de Qualidade</b><span>Acompanhamento e gestão</span></div></div>
        <nav class="nav">
          {isAdmin ? <>
            <NavLink href="/" icone="painel">Painel do Administrador</NavLink>
            {/* tudo o que é de um tribunal: o tribunal em foco é escolhido na barra superior */}
            <div class="nav-sec">Visão dos Tribunais</div>
            <NavLink href="/visao-tribunais" icone="predio">Painel do tribunal</NavLink>
            <NavLink href="/gestao" icone="medalha">Gestão do Prêmio</NavLink>
            <NavMedicao />
            <NavLink href="/criterios" icone="lista">Critérios</NavLink>
            <NavLink href="/unidades" icone="camadas">Unidades</NavLink>
            <NavLink href="/usuarios" icone="usuarios">Usuários</NavLink>
            <NavLink href="/tribunal" icone="engrenagem">Página pública</NavLink>
          </> : <>
            <NavLink href="/" icone="painel">Painel</NavLink>
            <NavMedicao />
            <NavLink href="/criterios" icone="lista">{isGestor ? 'Critérios' : 'Meus critérios'}</NavLink>
            {isGestor && <>
              <div class="nav-sec">Gestão do tribunal</div>
              <NavLink href="/gestao" icone="medalha">Gestão do Prêmio</NavLink>
              <NavLink href="/unidades" icone="predio">Unidades</NavLink>
              <NavLink href="/usuarios" icone="usuarios">Usuários</NavLink>
              <NavLink href="/tribunal" icone="engrenagem">Página pública</NavLink>
            </>}
          </>}
          {isAdmin && <>
            <div class="nav-sec">Administração</div>
            <NavLink href="/admin/certames" icone="calendario">Certames</NavLink>
            <NavLink href="/admin/criterios" icone="regua">Critérios do certame</NavLink>
            <NavLink href="/admin/subpremios" icone="trofeu">Sub-prêmios</NavLink>
            <NavLink href="/admin/tribunais" icone="globo">Tribunais</NavLink>
            <NavLink href="/admin/usuarios" icone="usuarios">Todos os usuários</NavLink>
          </>}
          <div class="nav-sec">Público</div>
          <NavLink href="/publico" icone="globo">Resultados públicos</NavLink>
          <NavLink href="/ajuda" icone="ajuda">Central de Ajuda</NavLink>
        </nav>
        <div class="sidebar-foot">
          <a href="/perfil" class="row" style={{ padding: '8px', borderRadius: 10, color: 'inherit', textDecoration: 'none' }}>
            <div style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--accent)', display: 'grid', placeItems: 'center', fontWeight: 600, flex: 'none' }}>
              {(perfil?.nome || '?').slice(0, 1).toUpperCase()}
            </div>
            <div class="grow">
              <div style={{ fontWeight: 500, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{perfil?.nome}</div>
              <div class="small muted">{papelAtivo ? PAPEL[papelAtivo] : ''}{modoGestor && tribunal ? ` · ${tribunal.sigla}` : ''}{modoUsuario ? ` · ${perfil?.unidade?.sigla ?? ''}` : ''}</div>
            </div>
          </a>
          <TrocaPerfil />
          <button class="btn ghost sm" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={sair}><Icon n="sair" />Sair</button>
          <div class="small faint" style={{ paddingLeft: 10, fontSize: 11 }}>versão {__VERSAO__}</div>
        </div>
      </aside>
      {aberto && <div class="sidebar-fundo" aria-hidden="true" onClick={() => setAberto(false)} />}
      <div class="main">
        <header class="topbar">
          <button class="btn ghost icon menu-btn" aria-controls="menu-lateral" aria-expanded={menuVisivel}
            aria-label={menuVisivel ? 'Esconder menu lateral' : 'Mostrar menu lateral'} title={menuVisivel ? 'Esconder menu' : 'Mostrar menu'}
            onClick={alternarMenu}><Icon n="menu" /></button>
          {isAdmin && path === '/' ? (
            <span class="badge accent" title="O Painel do Administrador mostra todos os tribunais ativos">Todos os tribunais</span>
          ) : isAdmin ? (
            <select class="select sm" style={{ width: 'auto', maxWidth: 220 }} aria-label="Tribunal em foco" value={tribunal?.id}
              onChange={(e) => setTribunalId((e.target as HTMLSelectElement).value)}>
              {tribunais.map((t) => <option value={t.id}>{t.sigla} — {t.nome.replace(/^Tribunal de Justiça d[oaes]+ (Estado d[oae]s? )?/, '')}</option>)}
            </select>
          ) : (
            <span class="badge accent" title={tribunal?.nome}>{tribunal?.sigla}</span>
          )}
          <select class="select sm" style={{ width: 'auto' }} aria-label="Certame" value={certame?.id}
            onChange={(e) => setCertameId((e.target as HTMLSelectElement).value)}>
            {certames.map((c) => <option value={c.id}>{c.nome}{c.ativo ? '' : ' (encerrado)'}</option>)}
          </select>
          <div class="grow" />
          {(modoGestor || modoUsuario) && (
            <button type="button" class="badge modo-gestor" onClick={voltarAdmin}
              title={`Você está vendo o sistema como ${modoGestor ? 'Gestor do Prêmio' : `Ponto Focal da unidade ${perfil?.unidade?.sigla ?? ''}`}. Clique para voltar ao perfil de administrador.`}>
              <span class="dot" />{modoGestor ? 'Visão de gestor' : `Visão de Ponto Focal · ${perfil?.unidade?.sigla ?? ''}`}<span class="acao">· voltar a administrador</span>
            </button>
          )}
          <TemaToggle />
        </header>
        <main class="content" id="conteudo">{children}</main>
      </div>
    </div>
  );
}
