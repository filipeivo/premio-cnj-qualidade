// Sede (capital) de cada Tribunal de Justiça — [sigla, UF, cidade, latitude, longitude]
export const CAPITAIS: [string, string, string, number, number][] = [
  ['TJAC', 'AC', 'Rio Branco', -9.97, -67.81], ['TJAL', 'AL', 'Maceió', -9.67, -35.74],
  ['TJAP', 'AP', 'Macapá', 0.03, -51.07], ['TJAM', 'AM', 'Manaus', -3.12, -60.02],
  ['TJBA', 'BA', 'Salvador', -12.97, -38.5], ['TJCE', 'CE', 'Fortaleza', -3.73, -38.53],
  ['TJDFT', 'DF', 'Brasília', -15.79, -47.88], ['TJES', 'ES', 'Vitória', -20.32, -40.34],
  ['TJGO', 'GO', 'Goiânia', -16.68, -49.25], ['TJMA', 'MA', 'São Luís', -2.53, -44.3],
  ['TJMT', 'MT', 'Cuiabá', -15.6, -56.1], ['TJMS', 'MS', 'Campo Grande', -20.47, -54.62],
  ['TJMG', 'MG', 'Belo Horizonte', -19.92, -43.94], ['TJPA', 'PA', 'Belém', -1.46, -48.49],
  ['TJPB', 'PB', 'João Pessoa', -7.12, -34.86], ['TJPR', 'PR', 'Curitiba', -25.43, -49.27],
  ['TJPE', 'PE', 'Recife', -8.05, -34.88], ['TJPI', 'PI', 'Teresina', -5.09, -42.8],
  ['TJRJ', 'RJ', 'Rio de Janeiro', -22.91, -43.17], ['TJRN', 'RN', 'Natal', -5.79, -35.21],
  ['TJRS', 'RS', 'Porto Alegre', -30.03, -51.23], ['TJRO', 'RO', 'Porto Velho', -8.76, -63.9],
  ['TJRR', 'RR', 'Boa Vista', 2.82, -60.67], ['TJSC', 'SC', 'Florianópolis', -27.59, -48.55],
  ['TJSP', 'SP', 'São Paulo', -23.55, -46.63], ['TJSE', 'SE', 'Aracaju', -10.91, -37.07],
  ['TJTO', 'TO', 'Palmas', -10.18, -48.33],
];

/** Ponto dentro de polígono (ray casting). */
export function dentro(lon: number, lat: number, anel: number[][]): boolean {
  let d = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i], [xj, yj] = anel[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}
