#!/usr/bin/env python3
"""Prepara as ilustrações do cabeçalho das páginas (src/assets/cabecalhos) a partir das imagens geradas.

Entrada: uma pasta com <nome>-claro.png e <nome>-escuro.png (mesma composição, 21:9, objetos à direita).
Para cada nome:
  1. fundo: diferenças sutis da cor de fundo (marcas quase invisíveis deixadas pelo gerador) viram a cor de
     fundo do tema, com transição suave;
  2. recorte: faixa larga (~3,4:1) em volta dos objetos, a mesma nas duas versões;
  3. transparência: o fundo vira alfa 0 e a cor dos objetos é "desmisturada" do fundo do tema, de modo que,
     composta sobre --bg (#f7f7f8 claro, #04061c escuro), reproduz a imagem sem emenda nenhuma;
  4. WebP 1600 px de largura (qualidade 82, alfa 90).

Uso: python3 scripts/preparar-cabecalhos.py <pasta-das-imagens> [nome ...]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / 'src' / 'assets' / 'cabecalhos'
FUNDO = {'claro': np.array([247, 247, 248], np.float32), 'escuro': np.array([4, 6, 28], np.float32)}
LARGURA = 1600


def limpar(im: np.ndarray, alvo: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    borda = np.concatenate([im[:40].reshape(-1, 3), im[-40:].reshape(-1, 3), im[:, :40].reshape(-1, 3)])
    bg = np.median(borda, axis=0)
    dif = np.abs(im - bg).max(axis=2)
    alfa = np.clip((dif - 7) / 14, 0, 1)[..., None]
    return alvo + (im - bg) * alfa, dif


def transparente(im: np.ndarray, bg: np.ndarray) -> np.ndarray:
    dv = im - bg
    dif = np.abs(dv).max(axis=2)
    # alfa mínimo para a cor desmisturada caber em 0..255 em todos os canais
    lim = np.where(dv > 0, dv / np.maximum(255 - bg, 1e-3), -dv / np.maximum(bg, 1e-3)).max(axis=2)
    a = np.clip(np.where(dif <= 2, 0, np.maximum(np.clip((dif - 2) / 22, 0, 1), lim)), 0, 1)
    cor = np.where(a[..., None] > 0, bg + dv / np.maximum(a[..., None], 1e-6), bg)
    return np.dstack([np.clip(np.round(cor), 0, 255), np.round(a * 255)]).astype(np.uint8)


def preparar(pasta: Path, nome: str) -> None:
    limpas, caixas = {}, []
    for tema in ('claro', 'escuro'):
        im = np.asarray(Image.open(pasta / f'{nome}-{tema}.png').convert('RGB')).astype(np.float32)
        limpa, dif = limpar(im, FUNDO[tema])
        limpas[tema] = limpa
        ys, _ = np.nonzero(dif > 22)
        caixas.append((ys.min(), ys.max()))
    alt_img, larg = limpas['claro'].shape[:2]
    y0, y1 = min(c[0] for c in caixas), max(c[1] for c in caixas)
    alt = max(int(larg / 3.4), (y1 - y0) + 160)
    topo = max(0, min(alt_img - alt, (y0 + y1) // 2 - alt // 2))
    for tema, limpa in limpas.items():
        faixa = Image.fromarray(np.clip(limpa[topo:topo + alt], 0, 255).astype(np.uint8))
        faixa = faixa.resize((LARGURA, round(alt * LARGURA / larg)), Image.LANCZOS)
        rgba = transparente(np.asarray(faixa).astype(np.float32), FUNDO[tema])
        destino = SAIDA / f'{nome}-{tema}.webp'
        Image.fromarray(rgba, 'RGBA').save(destino, 'WEBP', quality=82, method=6, alpha_quality=90)
        print(f'{destino.relative_to(RAIZ)}: {destino.stat().st_size // 1024} KB')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    pasta = Path(sys.argv[1])
    nomes = sys.argv[2:] or sorted({p.name.rsplit('-', 1)[0] for p in pasta.glob('*-claro.png')})
    SAIDA.mkdir(parents=True, exist_ok=True)
    for n in nomes:
        preparar(pasta, n)
