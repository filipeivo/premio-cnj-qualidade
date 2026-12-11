import type { ComponentChildren, ButtonHTMLAttributes } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons';
import { SITUACAO } from '../lib/format';
import { BotaoAjuda } from './Ajuda';
import type { Criterio, Selo, Situacao } from '../lib/types';

// ---------- Nome do critério: apelido em negrito e o código entre parênteses ----------
export function NomeCriterio({ c }: { c: Pick<Criterio, 'codigo'> & { apelido?: string | null } }) {
  const apelido = c.apelido?.trim();
  return apelido ? <><b>{apelido}</b> <span class="muted nowrap">({c.codigo})</span></> : <b>{c.codigo}</b>;
}

// ---------- Toasts ----------
type T = { id: number; msg: string; tipo: 'ok' | 'error' };
let push: ((t: T) => void) | null = null;
let seq = 0;
export const toast = (msg: string, tipo: 'ok' | 'error' = 'ok') => push?.({ id: ++seq, msg, tipo });
export function Toasts() {
  const [lista, setLista] = useState<T[]>([]);
  useEffect(() => {
    push = (t) => {
      setLista((l) => [...l, t]);
      setTimeout(() => setLista((l) => l.filter((x) => x.id !== t.id)), t.tipo === 'error' ? 6000 : 3200);
    };
    return () => { push = null; };
  }, []);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {lista.map((t) => <div key={t.id} class={'toast ' + t.tipo}>{t.msg}</div>)}
    </div>
  );
}

// ---------- Modal ----------
const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Janela modal. `sujo`: há alterações não salvas — fechar (Esc, clique fora ou ×) pede confirmação antes de descartar.
 * Acessibilidade: foco vai para o primeiro campo ao abrir, fica preso na janela (Tab) e volta ao elemento de origem ao fechar.
 */
export function Modal({ titulo, onClose, children, rodape, largo, sujo }: {
  titulo: string; onClose: () => void; children: ComponentChildren; rodape?: ComponentChildren; largo?: boolean; sujo?: boolean;
}) {
  const fundo = useRef<HTMLDivElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const sujoRef = useRef(!!sujo);
  sujoRef.current = !!sujo;
  const pedirFechar = () => { if (sujoRef.current) setConfirmarSaida(true); else onClose(); };
  const fecharRef = useRef(pedirFechar);
  fecharRef.current = pedirFechar;
  useEffect(() => {
    const origem = document.activeElement as HTMLElement | null;
    const ehTopo = () => { const abertos = document.querySelectorAll('.modal-back'); return abertos[abertos.length - 1] === fundo.current; };
    // Esc fecha apenas o modal mais acima (um popup pode abrir sobre outro); Tab circula dentro dele
    const f = (e: KeyboardEvent) => {
      if (!ehTopo()) return;
      if (e.key === 'Escape') { e.preventDefault(); fecharRef.current(); return; }
      if (e.key === 'Tab' && caixa.current) {
        const els = [...caixa.current.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((x) => x.offsetParent !== null);
        if (!els.length) return;
        const [prim, ult] = [els[0], els[els.length - 1]];
        if (e.shiftKey && document.activeElement === prim) { e.preventDefault(); ult.focus(); }
        else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); prim.focus(); }
      }
    };
    document.addEventListener('keydown', f);
    const ov = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const campo = caixa.current?.querySelector<HTMLElement>('.modal-body ' + FOCAVEIS) ?? caixa.current?.querySelector<HTMLElement>(FOCAVEIS);
    campo?.focus();
    return () => { document.removeEventListener('keydown', f); document.body.style.overflow = ov; origem?.focus?.(); };
  }, []);
  return (
    <div class="modal-back" ref={fundo} onMouseDown={(e) => e.target === e.currentTarget && pedirFechar()}>
      <div class={'modal' + (largo ? ' lg' : '')} role="dialog" aria-modal="true" aria-label={titulo} ref={caixa}>
        <div class="modal-head">
          <h2>{titulo}</h2>
          <button type="button" class="btn ghost icon" onClick={pedirFechar} aria-label="Fechar"><Icon n="x" /></button>
        </div>
        <div class="modal-body">{children}</div>
        {confirmarSaida ? (
          <div class="modal-foot descartar" role="alertdialog" aria-label="Descartar alterações?">
            <span class="small" style={{ marginRight: 'auto' }}>Há alterações não salvas. Descartar?</span>
            <button type="button" class="btn" onClick={() => setConfirmarSaida(false)}>Continuar editando</button>
            <button type="button" class="btn danger" onClick={onClose}>Descartar</button>
          </div>
        ) : rodape && <div class="modal-foot">{rodape}</div>}
      </div>
    </div>
  );
}

/** Campo de formulário. `ajuda`: id do tópico em lib/ajuda (botão "?" ao lado do rótulo). */
export function Field({ label, children, dica, ajuda }: { label: string; children: ComponentChildren; dica?: string; ajuda?: string }) {
  return (
    <label class="field">
      <span>{label}{ajuda && <BotaoAjuda id={ajuda} rotulo={label} />}</span>
      {children}
      {dica && <small>{dica}</small>}
    </label>
  );
}

export const Loading = ({ texto = 'Carregando…' }: { texto?: string }) => (
  <div class="loading"><span class="spinner" />{texto}</div>
);

export const Empty = ({ icone = 'arquivo', children }: { icone?: string; children: ComponentChildren }) => (
  <div class="empty"><Icon n={icone} /><div>{children}</div></div>
);

export const Erro = ({ msg }: { msg: string }) => <div class="alert error" role="alert">{msg}</div>;

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label class="switch" title={label}>
      <input type="checkbox" checked={checked} aria-label={label} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
      <i />
    </label>
  );
}

// ---------- Situação (status com ícone + rótulo, nunca só cor) ----------
const SIT_ICONE: Record<Situacao, [string, string]> = {
  concluido: ['checkc', 'var(--good)'],
  em_andamento: ['relogio', 'var(--info)'],
  em_risco: ['alerta', 'var(--critical)'],
  nao_iniciado: ['circulo', 'var(--neutral)'],
  nao_se_aplica: ['menos', 'var(--neutral)'],
};
export const corSituacao = (s: Situacao) => SIT_ICONE[s][1];
export function StatusSituacao({ s }: { s: Situacao }) {
  const [ic, cor] = SIT_ICONE[s];
  return <span class="status"><Icon n={ic} style={{ color: cor }} />{SITUACAO[s]}</span>;
}

// ---------- Selo ----------
export const corSelo = (nome?: string | null) => {
  const n = (nome || '').toLowerCase();
  if (n.includes('excel')) return 'var(--selo-excelencia)';
  if (n.includes('diamante')) return 'var(--selo-diamante)';
  if (n.includes('ouro')) return 'var(--selo-ouro)';
  if (n.includes('prata')) return 'var(--selo-prata)';
  return 'var(--neutral)';
};
export function SeloChip({ selo, vazio = 'Sem selo' }: { selo: Selo | null; vazio?: string }) {
  if (!selo) return <span class="selo-chip muted"><Icon n="circulo" style={{ color: 'var(--neutral)' }} />{vazio}</span>;
  const diamante = selo.nome.toLowerCase().includes('diamante');
  return (
    <span class="selo-chip">
      <Icon n={diamante ? 'diamante' : 'medalha'} style={{ color: corSelo(selo.nome) }} />
      Selo {selo.nome}
    </span>
  );
}

export function ProgressCell({ valor, max, cor = 'var(--s1)' }: { valor: number; max: number; cor?: string }) {
  const p = max > 0 ? Math.min(100, (valor / max) * 100) : 0;
  return (
    <div class="prog-cell">
      <div class="bar-track"><div class="bar-fill" style={{ width: p + '%', background: cor }} /></div>
      <span class="num small muted" style={{ minWidth: 38, textAlign: 'right' }}>{Math.round(p)}%</span>
    </div>
  );
}

export function Seg<T extends string>({ valor, opcoes, onChange, label }: {
  valor: T; opcoes: [T, string][]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div class="seg" role="group" aria-label={label}>
      {opcoes.map(([v, t]) => (
        <button type="button" aria-pressed={valor === v} onClick={() => onChange(v)}>{t}</button>
      ))}
    </div>
  );
}

export function Btn({ carregando, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { carregando?: boolean }) {
  return (
    <button {...p} disabled={!!p.disabled || carregando}>
      {carregando && <span class="spinner" style={{ width: 14, height: 14 }} />}
      {children}
    </button>
  );
}

// ---------- Card recolhível: botão + / − no canto; a escolha fica salva no navegador ----------
export function CardRecolhivel({ id, titulo, rotulo, sub, acoes, inicial = true, persistir = true, flush, ajuda, children }: {
  id: string;                    // chave do estado salvo (localStorage "criterio.<id>") e base dos ids de acessibilidade
  titulo: ComponentChildren;     // conteúdo do cabeçalho (sempre visível)
  rotulo: string;                // nome do card para o leitor de tela ("Recolher <rotulo>")
  sub?: ComponentChildren;
  acoes?: ComponentChildren;     // botões à direita, antes do + / −
  inicial?: boolean;             // aberto por padrão?
  persistir?: boolean;           // lembra aberto/recolhido entre visitas (false: sempre começa em `inicial`)
  flush?: boolean;
  ajuda?: string;                // id do tópico de ajuda (botão "?" no cabeçalho)
  children: ComponentChildren;
}) {
  const chave = 'criterio.' + id;
  const [aberto, setAberto] = useState(() => {
    if (!persistir) return inicial;
    try { const v = localStorage.getItem(chave); return v ? v === 'aberto' : inicial; } catch { return inicial; }
  });
  const alternar = () => setAberto((v) => { if (persistir) { try { localStorage.setItem(chave, v ? 'recolhido' : 'aberto'); } catch { /* */ } } return !v; });
  return (
    <section class={'card recolhivel' + (flush ? ' flush' : '') + (aberto ? '' : ' recolhido')} aria-labelledby={id + '-titulo'}>
      <div class="card-head">
        <div class="card-titulo" id={id + '-titulo'}>{titulo}{sub && <p>{sub}</p>}</div>
        <div class="card-acoes">
          {ajuda && <BotaoAjuda id={ajuda} rotulo={rotulo} />}
          {acoes}
          <button type="button" class="btn sm icon alternar" aria-expanded={aberto} aria-controls={id + '-corpo'}
            aria-label={(aberto ? 'Recolher ' : 'Expandir ') + rotulo} title={aberto ? 'Recolher' : 'Expandir'} onClick={alternar}>
            <Icon n={aberto ? 'traco' : 'mais'} />
          </button>
        </div>
      </div>
      {aberto && <div id={id + '-corpo'} class="card-corpo">{children}</div>}
    </section>
  );
}

// ---------- Unidades como tags (ex.: stakeholders) ----------
export function TagsUnidades({ ids, unidades, vazio }: {
  ids: string[]; unidades: Map<string, { sigla: string; nome: string }>; vazio?: ComponentChildren;
}) {
  const lista = ids.map((id) => ({ id, u: unidades.get(id) }))
    .sort((a, b) => (a.u?.sigla ?? '').localeCompare(b.u?.sigla ?? '', 'pt-BR'));
  if (!lista.length) return <span class="faint small">{vazio ?? 'Nenhuma unidade'}</span>;
  return (
    <ul class="tags" role="list">
      {lista.map(({ id, u }) => <li key={id} class="badge accent" title={u?.nome}>{u?.sigla ?? 'unidade removida'}</li>)}
    </ul>
  );
}
