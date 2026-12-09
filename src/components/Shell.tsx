import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { useApp, getTema, setTema, type Tema } from '../lib/app';
import { PAPEL } from '../lib/format';
import { Icon, Marca } from './icons';
import { toast } from './ui';

/** Admin vinculado a um tribunal alterna entre "Administrador" e "Gestor do Prêmio" desse tribunal. */
export function TrocaPerfil({ compacto = false }: { compacto?: boolean }) {
  const { podeAlternar, modoGestor, perfil, tribunais, alternarPerfil } = useApp();
  const { route } = useLocation();
  const [carregando, setCarregando] = useState(false);
  const rotId = useId();
  if (!podeAlternar) return null;
  const sigla = tribunais.find((t) => t.id === perfil?.tribunal_id)?.sigla ?? 'tribunal';
  const trocar = async (gestor: boolean) => {
    if (gestor === modoGestor || carregando) return;
    setCarregando(true);
    const erro = await alternarPerfil(gestor);
    setCarregando(false);
    if (erro) { toast(erro, 'error'); return; }
    toast(gestor ? `Você está vendo o sistema como Gestor do Prêmio do ${sigla}.` : 'Você voltou ao perfil de administrador.');
    route('/');
  };
  return (
    <div class={'troca-perfil' + (compacto ? ' compacto' : '')}>
      <span class="small muted" id={rotId}>Ver como</span>
      <div class="seg" role="group" aria-labelledby={rotId} aria-busy={carregando}>
        <button type="button" aria-pressed={!modoGestor} disabled={carregando} onClick={() => trocar(false)}>Administrador</button>
        <button type="button" aria-pressed={modoGestor} disabled={carregando} onClick={() => trocar(true)}>Gestor · {sigla}</button>
      </div>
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

export function Shell({ children }: { children: ComponentChildren }) {
  const { perfil, tribunal, tribunais, certames, certame, isAdmin, isGestor, papelAtivo, modoGestor, alternarPerfil, setCertameId, setTribunalId, sair } = useApp();
  const { route } = useLocation();
  const [aberto, setAberto] = useState(false);
  const { path } = useLocation();
  useEffect(() => setAberto(false), [path]);
  const voltarAdmin = async () => {
    const erro = await alternarPerfil(false);
    if (erro) toast(erro, 'error'); else { toast('Você voltou ao perfil de administrador.'); route('/'); }
  };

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
              <div class="small muted">{papelAtivo ? PAPEL[papelAtivo] : ''}{modoGestor && tribunal ? ` · ${tribunal.sigla}` : ''}</div>
            </div>
          </a>
          <TrocaPerfil />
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
          {modoGestor && (
            <button type="button" class="badge modo-gestor" onClick={voltarAdmin} title="Você está vendo o sistema como Gestor do Prêmio. Clique para voltar ao perfil de administrador.">
              <span class="dot" />Visão de gestor<span class="acao">· voltar a administrador</span>
            </button>
          )}
          <TemaToggle />
        </header>
        <main class="content" id="conteudo">{children}</main>
      </div>
    </div>
  );
}
