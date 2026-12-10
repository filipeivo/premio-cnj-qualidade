// Tribunais destacados no mapa da página de entrada: todos os tribunais do Prêmio CNJ de Qualidade, em ordem
// aleatória (sem repetir até passar por todos), cada um com o selo da edição mais recente com lista oficial
// de premiados (supabase/data/selos_oficiais.json: tribunal ausente = sem selo).
import { edicoes } from '../../supabase/data/selos_oficiais.json';
import { CAPITAIS } from '../data/capitais';

export type Selo = 'Excelência' | 'Diamante' | 'Ouro' | 'Prata';
/** `no` é o ponto do mapa (índice em CAPITAIS) da UF da sede do tribunal. */
export interface Destaque { sigla: string; selo: Selo | null; no: number }

const SELOS: Selo[] = ['Excelência', 'Diamante', 'Ouro', 'Prata'];

// Sede (UF) dos tribunais que não seguem o padrão TJ/TRE por estado.
const SEDES: Record<string, string> = {
  TRT1: 'RJ', TRT2: 'SP', TRT3: 'MG', TRT4: 'RS', TRT5: 'BA', TRT6: 'PE', TRT7: 'CE', TRT8: 'PA', TRT9: 'PR', TRT10: 'DF',
  TRT11: 'AM', TRT12: 'SC', TRT13: 'PB', TRT14: 'RO', TRT15: 'SP', TRT16: 'MA', TRT17: 'ES', TRT18: 'GO', TRT19: 'AL',
  TRT20: 'SE', TRT21: 'RN', TRT22: 'PI', TRT23: 'MT', TRT24: 'MS',
  TRF1: 'DF', TRF2: 'RJ', TRF3: 'SP', TRF4: 'RS', TRF5: 'PE', TRF6: 'MG',
  TJMMG: 'MG', TJMSP: 'SP', TJMRS: 'RS',
  STJ: 'DF', STM: 'DF', TSE: 'DF', TST: 'DF',
};

const lista = edicoes as Record<string, Partial<Record<Selo, string[]>>>;
/** Ano da edição cujos selos aparecem no mapa. */
export const ANO_SELOS = Object.keys(lista).sort().pop()!;
const seloDe = new Map<string, Selo>();
for (const s of SELOS) for (const sigla of lista[ANO_SELOS][s] ?? []) seloDe.set(sigla, s);

const no = (uf: string) => CAPITAIS.findIndex((c) => c[1] === uf);
export const TRIBUNAIS: Destaque[] = [
  ...CAPITAIS.map(([sigla, uf]) => [sigla, uf]),
  ...CAPITAIS.map(([, uf]) => ['TRE-' + uf, uf]),
  ...Object.entries(SEDES),
].map(([sigla, uf]) => ({ sigla, selo: seloDe.get(sigla) ?? null, no: no(uf) }));

/** Devolve o próximo tribunal: embaralha todos, percorre a lista inteira e só então embaralha de novo. */
export function sorteador(): () => Destaque {
  let fila: Destaque[] = [];
  let ultimo: Destaque | null = null;
  return () => {
    if (!fila.length) {
      fila = TRIBUNAIS.slice();
      for (let i = fila.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [fila[i], fila[j]] = [fila[j], fila[i]];
      }
      // evita repetir o último da volta anterior logo no início da nova
      if (fila[fila.length - 1] === ultimo) [fila[0], fila[fila.length - 1]] = [fila[fila.length - 1], fila[0]];
    }
    ultimo = fila.pop()!;
    return ultimo;
  };
}
