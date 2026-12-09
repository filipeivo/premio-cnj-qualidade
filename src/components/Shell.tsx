import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, getTema, setTema, type Tema } from '../lib/app';
import { PAPEL } from '../lib/format';
import { Icon, Marca } from './icons';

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

export function Shell({ children }: { children: ComponentChildren }) {
  const { perfil, tribunal, tribunais, certames, certame, isAdmin, isGestor, setCertameId, setTribunalId, sair } = useApp();
  const [aberto, setAberto] = useState(false);
  const { path } = useLocation();
  useEffect(() => setAberto(false), [path]);

  return (
    <div class="app">
      <aside class={'sidebar' + (aberto ? ' open' : '')} aria-label="Navegação principal">
        <div class="brand"><Marca /><div><b>Prêmio CNJ de Qualidade</b><span>Acompanhamento e gestão</span></div></div>
        <nav class="nav">
          <NavLink href="/" icone="painel">Painel</NavLink>
          <NavLink href="/criterios" icone="lista">{isGestor ? 'Critérios' : 'Meus critérios'}</NavLink>
          <NavLink href="/importar" icone="upload">Importar resultados</NavLink>
          {isGestor && <>
            <div class="nav-sec">Gestão do tribunal</div>
            <NavLink href="/unidades" icone="predio">Unidades</NavLink>
            <NavLink href="/usuarios" icone="usuarios">Usuários</NavLink>
            <NavLink href="/tribunal" icone="engrenagem">Página pública</NavLink>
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
        </nav>
        <div class="sidebar-foot">
          <a href="/perfil" class="row" style={{ padding: '8px', borderRadius: 10, color: 'inherit', textDecoration: 'none' }}>
            <div style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--accent)', display: 'grid', placeItems: 'center', fontWeight: 600, flex: 'none' }}>
              {(perfil?.nome || '?').slice(0, 1).toUpperCase()}
            </div>
            <div class="grow">
              <div style={{ fontWeight: 500, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{perfil?.nome}</div>
              <div class="small muted">{perfil ? PAPEL[perfil.papel] : ''}</div>
            </div>
          </a>
          <button class="btn ghost sm" style={{ width: '100%', justifyContent: 'flex-start' }} onClick={sair}><Icon n="sair" />Sair</button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="btn ghost icon menu-btn" aria-label="Abrir menu" onClick={() => setAberto(true)}><Icon n="menu" /></button>
          {isAdmin ? (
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
          <TemaToggle />
        </header>
        <main class="content" id="conteudo">{children}</main>
      </div>
    </div>
  );
}
