import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { useApp } from '../lib/app';
import { AJUDA, passosDe, type PerfilAjuda, type TopicoAjuda } from '../lib/ajuda';
import { Icon } from './icons';
import { Modal } from './ui';

/** Perfil cujos textos de ajuda valem agora: o Ponto Focal vê os seus; gestor e administrador, os do gestor. */
export function usePerfilAjuda(): PerfilAjuda {
  const { papelAtivo } = useApp();
  return papelAtivo === 'usuario' ? 'pontoFocal' : 'gestor';
}

/** Conteúdo de um tópico: para que serve, passos do perfil e dica. */
export function ConteudoAjuda({ t, perfil, completo = false }: { t: TopicoAjuda; perfil: PerfilAjuda; completo?: boolean }) {
  const passos = passosDe(t, perfil);
  return (
    <div class="ajuda-conteudo">
      <p>{t.oque}</p>
      {passos?.length ? (
        <>
          <span class="ajuda-sub">{completo ? 'Passo a passo' : 'Como usar'}{perfil === 'pontoFocal' ? ' (Ponto Focal)' : ' (Gestor)'}</span>
          {passos.length > 1 ? <ol>{passos.map((p) => <li>{p}</li>)}</ol> : <p>{passos[0]}</p>}
        </>
      ) : null}
      {t.dica && <p class="ajuda-dica"><Icon n="alerta" />{t.dica}</p>}
    </div>
  );
}

const LARGURA = 340;

/**
 * Botão "?" ao lado de um card ou campo: abre um balão com a explicação do tópico.
 * O balão fica no <body> (portal) com posição fixa, para não ser cortado por tabelas e cards nem acionar o <label> do campo.
 */
export function BotaoAjuda({ id, rotulo }: { id: string; rotulo?: string }) {
  const t = AJUDA[id];
  const perfil = usePerfilAjuda();
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const balao = useRef<HTMLDivElement>(null);
  const idBalao = useId();
  const aberto = !!pos;

  useEffect(() => {
    if (!aberto) return;
    const fechar = () => setPos(null);
    const fora = (e: MouseEvent) => {
      const alvo = e.target as Node;
      if (!balao.current?.contains(alvo) && !btn.current?.contains(alvo)) fechar();
    };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); fechar(); btn.current?.focus(); } };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla, true);
    window.addEventListener('resize', fechar);
    window.addEventListener('scroll', fechar, true);
    balao.current?.focus();
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', tecla, true);
      window.removeEventListener('resize', fechar);
      window.removeEventListener('scroll', fechar, true);
    };
  }, [aberto]);

  if (!t || (t.so && t.so !== perfil)) return null;

  const alternar = (e: Event) => {
    e.preventDefault(); e.stopPropagation();
    if (aberto || !btn.current) { setPos(null); return; }
    const r = btn.current.getBoundingClientRect();
    const larg = Math.min(LARGURA, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - larg / 2, window.innerWidth - larg - 8));
    // abre para cima quando não há espaço embaixo
    setPos(window.innerHeight - r.bottom < 260 && r.top > window.innerHeight - r.bottom
      ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
  };

  return (
    <>
      <button type="button" ref={btn} class="btn-ajuda" aria-label={`Ajuda: ${rotulo ?? t.titulo}`} title="O que é isto?"
        aria-expanded={aberto} aria-controls={aberto ? idBalao : undefined} onClick={alternar}>?</button>
      {pos && createPortal(
        <div ref={balao} id={idBalao} class="ajuda-balao" role="dialog" aria-label={t.titulo} tabIndex={-1}
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: Math.min(LARGURA, window.innerWidth - 16) }}
          onClick={(e) => e.stopPropagation()}>
          <div class="ajuda-topo"><b>{t.titulo}</b>
            <button type="button" class="btn ghost icon sm" aria-label="Fechar ajuda" onClick={() => { setPos(null); btn.current?.focus(); }}><Icon n="x" /></button>
          </div>
          <ConteudoAjuda t={t} perfil={perfil} />
          <a class="small" href={'/ajuda#' + id}>Ver na Central de Ajuda</a>
        </div>,
        document.body,
      )}
    </>
  );
}

/** Botão "Como usar esta tela", no cabeçalho de cada página: abre o passo a passo da tela para o perfil. */
export function AjudaPagina({ id }: { id: string }) {
  const t = AJUDA[id];
  const perfil = usePerfilAjuda();
  const [aberto, setAberto] = useState(false);
  if (!t || (t.so && t.so !== perfil)) return null;
  return (
    <>
      <button type="button" class="btn sm ghost ajuda-pagina no-print" onClick={() => setAberto(true)}><Icon n="ajuda" />Como usar esta tela</button>
      {aberto && (
        <Modal titulo={`Como usar: ${t.titulo}`} onClose={() => setAberto(false)}
          rodape={<><a class="btn ghost" href="/ajuda">Central de Ajuda</a><button type="button" class="btn primary" onClick={() => setAberto(false)}>Entendi</button></>}>
          <ConteudoAjuda t={t} perfil={perfil} completo />
          <p class="small muted" style={{ marginTop: 12 }}>Procure também o botão <span class="btn-ajuda estatico" aria-hidden="true">?</span> ao lado de cada card e campo desta tela.</p>
        </Modal>
      )}
    </>
  );
}
