import { options } from 'preact';

/**
 * O Preact 11 deixou de acrescentar "px" a números em `style={{ ... }}` (a conversão
 * ficou só em preact/compat), e o navegador ignora valores como `width: 30`.
 * Este gancho restaura o comportamento do Preact 10 para todo o app, com a mesma
 * regra do preact/compat: propriedades sem unidade (opacity, flex, fontWeight,
 * zIndex, lineHeight…) e variáveis CSS (--x) ficam como estão.
 */
const SEM_UNIDADE =
  /^(-|f[lo].*[^se]$|g.{5,}[^ps]$|z|o[pr]|(W.{5})?[lL]i.*(t|mp)$|an|(bo|s).{4}Im|sca|m.{6}[ds]|ta|c.*[st]$|wido|ini|asp|fill|st)/;

const anterior = options.vnode;
options.vnode = (vnode) => {
  const props = vnode.props as { style?: unknown } | null;
  const estilo = props?.style;
  if (typeof vnode.type === 'string' && estilo && (estilo as object).constructor === Object) {
    let copia: Record<string, unknown> | null = null;
    for (const k in estilo as Record<string, unknown>) {
      const v = (estilo as Record<string, unknown>)[k];
      if (typeof v === 'number' && !SEM_UNIDADE.test(k)) (copia ??= { ...(estilo as Record<string, unknown>) })[k] = v + 'px';
    }
    if (copia) props!.style = copia;
  }
  anterior?.(vnode);
};
