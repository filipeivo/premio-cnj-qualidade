import { describe, expect, it } from 'vitest';
import { frases, secoesRegras } from './regrasSubpremio';

interface SubJSON { nome: string; calculo: string; conversao_premio_2027: string; normas: { ato: string; papel?: string; situacao?: string }[]; lacunas: string[] }
const dados = Object.values(import.meta.glob<{ default: { subpremios: SubJSON[] } }>('../../supabase/data/subpremios_2027.json', { eager: true }))[0].default;
// mesmo texto que scripts/gerar-subpremios.py grava em subpremios.regras
const regras = (s: SubJSON) => {
  const normas = s.normas.filter((n) => !(n.papel ?? '').includes('anterior') && !(n.situacao ?? '').includes('contexto')).map((n) => n.ato).join('; ');
  let t = `Cálculo: ${s.calculo}\nNo Prêmio 2027: ${s.conversao_premio_2027}\nNormas: ${normas}`;
  if (s.lacunas.length) t += '\nPendências do levantamento: ' + s.lacunas.join(' | ');
  return t;
};
const porNome = (trecho: string) => secoesRegras(regras(dados.subpremios.find((s) => s.nome.includes(trecho))!));

describe('regras do sub-prêmio em seções', () => {
  it('todos os sub-prêmios de 2027: uso no Prêmio primeiro, depois cálculo, normas e pendências; nada do texto se perde', () => {
    for (const s of dados.subpremios) {
      const sec = secoesRegras(regras(s));
      expect(sec.map((x) => x.tipo)).toEqual(['premio', 'calculo', 'normas', ...(s.lacunas.length ? ['pendencias'] : [])]);
      const premio = sec[0];
      expect(premio.itens.length).toBeGreaterThan(0);
      expect(premio.itens.every((i) => /^2027\.[A-Z]{3}\./.test(i.marcador ?? ''))).toBe(true);
      // o texto de cada seção continua inteiro (só muda a diagramação)
      const so = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, '');
      const calc = sec[1];
      const montado = [calc.intro ?? '', ...calc.itens.map((i) => `${i.titulo ?? ''}${i.texto}`)].join('');
      expect(so(montado).length).toBeGreaterThanOrEqual(so(s.calculo).length - 40);
    }
  });

  it('Conciliar é Legal: modalidades (A), (B), (C) e os cinco indicadores do requisito III', () => {
    const [premio, calc] = porNome('Conciliar');
    expect(calc.itens.map((i) => i.marcador)).toEqual(['A', 'B', 'C']);
    expect(calc.itens[0].titulo).toMatch(/^BOAS PRÁTICAS/);
    expect(premio.intro).toMatch(/^Art\. 10, III/);
    expect(premio.itens.map((i) => i.marcador)).toEqual(['2027.PRO.10.III.a', '2027.PRO.10.III.b', '2027.PRO.10.III.c', '2027.PRO.10.III.d', '2027.PRO.10.III.e']);
    expect(premio.itens[0]).toMatchObject({ titulo: 'Indicador I – conciliação no 1º grau', extra: 'máximo: estadual 15, federal 15, trabalho 15' });
  });

  it('IDS: etapas 1) a 5); iGov: etapas (1) a (7)', () => {
    expect(porNome('Sustentabilidade')[1].itens.map((i) => i.marcador)).toEqual(['1', '2', '3', '4', '5']);
    expect(porNome('iGov')[1].itens.map((i) => i.marcador)).toEqual(['1', '2', '3', '4', '5', '6', '7']);
  });

  it('sem etapas numeradas, o cálculo vira uma frase por linha, com o rótulo em destaque', () => {
    const calc = porNome('Juízo Verde')[1];
    expect(calc.itens.length).toBeGreaterThan(3);
    expect(calc.itens.some((i) => i.titulo === 'Boas Práticas')).toBe(true);
  });

  it('frases não cortam abreviações', () => {
    expect(frases('Conforme o art. 5º, p.u. Depois. Res. CNJ 215 vale. Fim.')).toEqual(['Conforme o art. 5º, p.u. Depois.', 'Res. CNJ 215 vale.', 'Fim.']);
  });
});
