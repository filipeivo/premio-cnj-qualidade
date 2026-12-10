// Ilustração do cabeçalho das páginas (.page-head.com-arte): uma versão para o tema claro e outra para o escuro.
// As imagens entram como variáveis CSS (definidas pelo CSSOM, permitido pela CSP); o CSS escolhe a do tema
// ativo, e o navegador só baixa a que estiver em uso.
import painelClaro from '../assets/cabecalhos/painel-claro.webp';
import painelEscuro from '../assets/cabecalhos/painel-escuro.webp';
import medicaoClaro from '../assets/cabecalhos/medicao-claro.webp';
import medicaoEscuro from '../assets/cabecalhos/medicao-escuro.webp';
import criteriosClaro from '../assets/cabecalhos/criterios-claro.webp';
import criteriosEscuro from '../assets/cabecalhos/criterios-escuro.webp';

const ARTES = {
  painel: [painelClaro, painelEscuro],
  medicao: [medicaoClaro, medicaoEscuro],
  criterios: [criteriosClaro, criteriosEscuro],
} as const;

export type NomeArte = keyof typeof ARTES;

export function ArteCabecalho({ nome }: { nome: NomeArte }) {
  const [claro, escuro] = ARTES[nome];
  return <div class="arte" aria-hidden="true" style={{ '--arte-claro': `url(${claro})`, '--arte-escuro': `url(${escuro})` }} />;
}
