import { useEffect, useMemo, useState } from 'preact/hooks';
import { topicosDoPerfil } from '../lib/ajuda';
import { ConteudoAjuda, usePerfilAjuda } from '../components/Ajuda';
import { Seg } from '../components/ui';
import { ArteCabecalho } from '../components/ArteCabecalho';
import { Icon } from '../components/icons';
import { useApp } from '../lib/app';
import type { PerfilAjuda } from '../lib/ajuda';

/** Central de Ajuda: todos os tópicos de ajuda, por tela, com busca. O gestor pode ver também o que o Ponto Focal vê. */
export default function Ajuda() {
  const proprio = usePerfilAjuda();
  const { isGestor } = useApp();
  const [perfil, setPerfil] = useState<PerfilAjuda>(proprio);
  const [busca, setBusca] = useState('');
  const b = busca.trim().toLowerCase();

  const telas = useMemo(() => {
    const m = new Map<string, [string, ReturnType<typeof topicosDoPerfil>[number][1]][]>();
    for (const [id, t] of topicosDoPerfil(perfil)) {
      const texto = [t.titulo, t.oque, t.dica, ...(t.gestor ?? []), ...(t.pontoFocal ?? [])].join(' ').toLowerCase();
      if (b && !texto.includes(b)) continue;
      m.set(t.tela, [...(m.get(t.tela) ?? []), [id, t]]);
    }
    return [...m.entries()];
  }, [perfil, b]);

  // link vindo de um balão (/ajuda#id): rola até o tópico
  useEffect(() => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 50);
  }, []);

  return (
    <>
      <div class="page-head com-arte">
        <ArteCabecalho nome="ajuda" />
        <div>
          <h1>Central de Ajuda</h1>
          <p>Para que serve cada tela, card e campo, e como preencher — {perfil === 'pontoFocal' ? 'visão do Ponto Focal' : 'visão do Gestor do Prêmio'}.</p>
        </div>
      </div>
      <div class="row wrap">
        <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 360 }}>
          <Icon n="busca" style={{ position: 'absolute', left: 11, top: 8, width: 15, color: 'var(--text-3)' }} />
          <input class="input sm" style={{ paddingLeft: 32 }} placeholder="Buscar na ajuda (ex.: expectativa, prazo)" aria-label="Buscar na ajuda"
            value={busca} onInput={(e) => setBusca((e.target as HTMLInputElement).value)} />
        </div>
        {isGestor && <Seg<PerfilAjuda> label="Perfil" valor={perfil} onChange={setPerfil} opcoes={[['gestor', 'Gestor do Prêmio'], ['pontoFocal', 'Ponto Focal']]} />}
      </div>
      {telas.length ? telas.map(([tela, topicos]) => (
        <section class="card central-ajuda" aria-label={tela}>
          <h2>{tela}</h2>
          {topicos.map(([id, t]) => (
            <div class="topico" id={id} key={id}>
              <h3>{t.pagina ? 'Visão geral da tela' : t.titulo}</h3>
              <ConteudoAjuda t={t} perfil={perfil} completo={t.pagina} />
            </div>
          ))}
        </section>
      )) : <div class="empty"><Icon n="busca" /><div>Nenhum tópico encontrado para “{busca}”.</div></div>}
    </>
  );
}
