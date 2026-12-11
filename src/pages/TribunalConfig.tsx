import { AjudaPagina } from '../components/Ajuda';
import { useState } from 'preact/hooks';
import { useApp } from '../lib/app';
import { sb, msgErro } from '../lib/supabase';
import { Empty, Switch, toast } from '../components/ui';
import { Icon } from '../components/icons';
import { ArteCabecalho } from '../components/ArteCabecalho';

export default function TribunalConfig() {
  const { tribunal, isGestor, recarregarBase } = useApp();
  const [salvando, setSalvando] = useState(false);
  if (!isGestor) return <Empty icone="cadeado">Área restrita ao gestor do Prêmio.</Empty>;
  if (!tribunal) return null;

  const alterar = async (v: boolean) => {
    setSalvando(true);
    const { error } = await sb.rpc('definir_pagina_publica', { p_tribunal: tribunal.id, p_valor: v });
    setSalvando(false);
    if (error) toast(msgErro(error), 'error');
    else { toast(v ? 'Resultados do tribunal publicados.' : 'Página pública ocultada.'); recarregarBase(); }
  };

  return (
    <>
      <div class="page-head com-arte"><ArteCabecalho nome="tribunal" /><div><h1>Página pública</h1><p>{tribunal.nome}</p><AjudaPagina id="pagina.publica" /></div></div>
      <div class="card stack" style={{ maxWidth: 760 }}>
        <div class="row between" style={{ alignItems: 'flex-start', gap: 16 }}>
          <div>
            <h3>Publicar resultados consolidados do {tribunal.sigla}</h3>
            <p class="muted" style={{ marginTop: 4 }}>
              Quando ativado, a página pública passa a exibir a pontuação atual, a expectativa de pontuação final,
              o desempenho por eixo e a evolução mensal do tribunal. Diagnósticos, planos de ação, feedbacks,
              unidades e usuários <b>nunca</b> são publicados.
            </p>
          </div>
          <div class="row">{salvando && <span class="spinner" />}<Switch checked={tribunal.pagina_publica} onChange={alterar} label="Publicar resultados" /></div>
        </div>
        <div class="alert info small row"><Icon n="globo" style={{ width: 16 }} />
          Situação atual: <b>{tribunal.pagina_publica ? 'publicado' : 'não publicado'}</b>. <a href="/publico" target="_blank">Abrir página pública</a>
        </div>
      </div>
    </>
  );
}
