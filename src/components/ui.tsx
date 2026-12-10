import type { ComponentChildren, ButtonHTMLAttributes } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from './icons';
import { SITUACAO } from '../lib/format';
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
export function Modal({ titulo, onClose, children, rodape, largo }: {
  titulo: string; onClose: () => void; children: ComponentChildren; rodape?: ComponentChildren; largo?: boolean;
}) {
  const fundo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Esc fecha apenas o modal mais acima (um popup pode abrir sobre outro)
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const abertos = document.querySelectorAll('.modal-back');
      if (abertos[abertos.length - 1] === fundo.current) onClose();
    };
    document.addEventListener('keydown', f);
    const ov = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', f); document.body.style.overflow = ov; };
  }, []);
  return (
    <div class="modal-back" ref={fundo} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class={'modal' + (largo ? ' lg' : '')} role="dialog" aria-modal="true" aria-label={titulo}>
        <div class="modal-head">
          <h2>{titulo}</h2>
          <button type="button" class="btn ghost icon" onClick={onClose} aria-label="Fechar"><Icon n="x" /></button>
        </div>
        <div class="modal-body">{children}</div>
        {rodape && <div class="modal-foot">{rodape}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, dica }: { label: string; children: ComponentChildren; dica?: string }) {
  return (
    <label class="field">
      <span>{label}</span>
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
export function CardRecolhivel({ id, titulo, rotulo, sub, acoes, inicial = true, flush, children }: {
  id: string;                    // chave do estado salvo (localStorage "criterio.<id>") e base dos ids de acessibilidade
  titulo: ComponentChildren;     // conteúdo do cabeçalho (sempre visível)
  rotulo: string;                // nome do card para o leitor de tela ("Recolher <rotulo>")
  sub?: ComponentChildren;
  acoes?: ComponentChildren;     // botões à direita, antes do + / −
  inicial?: boolean;             // aberto por padrão?
  flush?: boolean;
  children: ComponentChildren;
}) {
  const chave = 'criterio.' + id;
  const [aberto, setAberto] = useState(() => {
    try { const v = localStorage.getItem(chave); return v ? v === 'aberto' : inicial; } catch { return inicial; }
  });
  const alternar = () => setAberto((v) => { try { localStorage.setItem(chave, v ? 'recolhido' : 'aberto'); } catch { /* */ } return !v; });
  return (
    <section class={'card recolhivel' + (flush ? ' flush' : '') + (aberto ? '' : ' recolhido')} aria-labelledby={id + '-titulo'}>
      <div class="card-head">
        <div class="card-titulo" id={id + '-titulo'}>{titulo}{sub && <p>{sub}</p>}</div>
        <div class="card-acoes">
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
