// Ilustração do cabeçalho das páginas (.page-head.com-arte): uma versão para o tema claro e outra para o escuro,
// em src/assets/cabecalhos/<nome>-claro.webp e <nome>-escuro.webp (geradas por scripts/preparar-cabecalhos.py).
// As imagens entram como variáveis CSS (definidas pelo CSSOM, permitido pela CSP); o CSS escolhe a do tema
// ativo, e o navegador só baixa a que estiver em uso.
const URLS = import.meta.glob('../assets/cabecalhos/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export type NomeArte =
  | 'painel' | 'medicao' | 'criterios' | 'unidades' | 'usuarios' | 'tribunal' | 'perfil' | 'publico'
  | 'certames' | 'regras' | 'subpremios' | 'tribunais' | 'ajuda' | 'gestao' | 'admin';

const url = (nome: NomeArte, tema: 'claro' | 'escuro') => URLS[`../assets/cabecalhos/${nome}-${tema}.webp`];

export function ArteCabecalho({ nome }: { nome: NomeArte }) {
  return <div class="arte" aria-hidden="true" style={{ '--arte-claro': `url(${url(nome, 'claro')})`, '--arte-escuro': `url(${url(nome, 'escuro')})` }} />;
}
