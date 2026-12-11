import { frases, secoesRegras, type ItemRegra, type SecaoRegras } from '../lib/regrasSubpremio';
import type { SubPremio } from '../lib/types';
import { Icon } from './icons';
import { CardRecolhivel } from './ui';

/** Regras do sub-prêmio ligado ao item, num card próprio que sempre abre recolhido: primeiro o uso no Prêmio
 *  (item, regra e máximo), depois o cálculo em etapas, e as normas e pendências recolhidas. */
export function CardSubpremio({ s, vinculado }: { s: SubPremio; vinculado: boolean }) {
  const secoes = secoesRegras(s.regras);
  if (!secoes.length && !s.descricao) return null;
  return (
    <CardRecolhivel id="subpremio-regras" rotulo={`regras do sub-prêmio ${s.nome}`} inicial={false} persistir={false}
      titulo={<h3>Sub-prêmio · {s.nome}</h3>}
      sub={vinculado ? 'O item é aferido por este sub-prêmio: como ele é calculado, quanto vale no Prêmio e as normas' : 'Critério próprio do sub-prêmio: como ele é calculado, quanto vale no Prêmio e as normas'}
      acoes={s.url ? <a class="btn ghost sm" href={s.url} target="_blank" rel="noopener">Página oficial <Icon n="externo" style={{ width: 12, height: 12 }} /></a> : null}>
      <div class="regras-sub">
        {s.descricao && <p class="muted">{s.descricao}</p>}
        {secoes.map((sec, k) => <Secao key={k} sec={sec} />)}
      </div>
    </CardRecolhivel>
  );
}

function Rotulado({ i }: { i: ItemRegra }) {
  return <>{i.titulo && <b>{i.titulo}: </b>}{i.texto}</>;
}

/** Etapa do cálculo: as longas viram uma frase por linha, para não formar um bloco de texto. */
function Etapa({ i }: { i: ItemRegra }) {
  const fs = i.texto.length > 280 ? frases(i.texto) : [i.texto];
  if (fs.length < 3) return <span><Rotulado i={i} /></span>;
  return (
    <div>
      {i.titulo && <b>{i.titulo}</b>}
      <ul class="regras-lista sub">{fs.map((f, k) => <li key={k}><span>{f}</span></li>)}</ul>
    </div>
  );
}

function Secao({ sec }: { sec: SecaoRegras }) {
  if (sec.tipo === 'premio') return (
    <section>
      <h4>{sec.titulo}</h4>
      {sec.intro && <p class="small muted">{sec.intro}</p>}
      <ul class="regras-itens">{sec.itens.map((i) => (
        <li key={i.marcador ?? i.texto}>
          <div class="regras-item-topo">{i.marcador && <code class="badge">{i.marcador}</code>}{i.titulo && <b>{i.titulo}</b>}</div>
          <div>{i.texto}</div>
          {i.extra && <div class="small faint">{i.extra.replace(/^máximo:/, 'Máximo por ramo:')}</div>}
        </li>
      ))}</ul>
    </section>
  );
  if (sec.tipo === 'calculo') {
    const numerado = sec.itens.some((i) => i.marcador);
    return (
      <section>
        <h4>{sec.titulo}</h4>
        {sec.intro && <p>{sec.intro}</p>}
        <ul class={'regras-lista' + (numerado ? ' numerada' : '')}>{sec.itens.map((i, k) => (
          <li key={k}>{i.marcador && <span class="regras-marcador">{i.marcador}</span>}<Etapa i={i} /></li>
        ))}</ul>
      </section>
    );
  }
  if (sec.tipo === 'normas' || sec.tipo === 'pendencias') return (
    <details class={'regras-det' + (sec.tipo === 'pendencias' ? ' regras-pend' : '')}>
      <summary>{sec.titulo} <span class="faint">({sec.itens.length})</span></summary>
      <ul class="regras-lista small">{sec.itens.map((i, k) => <li key={k}><span><Rotulado i={i} /></span></li>)}</ul>
    </details>
  );
  return <p class="prose">{sec.itens.map((i) => i.texto).join('\n')}</p>;
}
