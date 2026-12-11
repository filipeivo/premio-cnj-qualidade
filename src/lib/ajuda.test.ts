import { describe, expect, it } from 'vitest';
import { AJUDA, passosDe, topicosDoPerfil } from './ajuda';

/** Código das telas e componentes (texto). */
const arquivos = import.meta.glob<string>('../**/*.tsx', { eager: true, query: '?raw', import: 'default' });

describe('ajuda contextual', () => {
  const codigo = Object.values(arquivos).join('\n');
  const usados = new Set([
    ...[...codigo.matchAll(/(?:BotaoAjuda|AjudaPagina) id="([^"]+)"/g)].map((m) => m[1]),
    ...[...codigo.matchAll(/ajuda="([^"]+)"/g)].map((m) => m[1]),
    ...[...codigo.matchAll(/'((?:gestao|periodo)\.[A-Za-z]+)'/g)].map((m) => m[1]),
  ]);

  it('todo id usado nas telas existe no catálogo', () => {
    expect(usados.size).toBeGreaterThan(60);
    for (const id of usados) expect(AJUDA[id], id).toBeDefined();
  });

  it('cada tela tem o tópico "Como usar esta tela"', () => {
    for (const id of usados) if (id.startsWith('pagina.')) expect(AJUDA[id].pagina, id).toBe(true);
  });

  it('o Ponto Focal não vê tópicos só do gestor', () => {
    const pf = topicosDoPerfil('pontoFocal').map(([id]) => id);
    expect(pf).not.toContain('pagina.gestao');
    expect(pf).toContain('periodo.feedback');
    expect(topicosDoPerfil('gestor').map(([id]) => id)).not.toContain('painel.criteriosUnidade');
  });

  it('passos seguem o perfil', () => {
    const t = AJUDA['pagina.medicao'];
    expect(passosDe(t, 'gestor')).toBe(t.gestor);
    expect(passosDe(t, 'pontoFocal')).toBe(t.pontoFocal);
  });
});
