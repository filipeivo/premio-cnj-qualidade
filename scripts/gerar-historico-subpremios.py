#!/usr/bin/env python3
"""Gera a carga dos resultados históricos dos sub-prêmios por tribunal.

Uso: python3 scripts/gerar-historico-subpremios.py

Lê supabase/data/subpremios_historico.json (levantamento nas fontes oficiais do CNJ: uma lista de edições por
sub-prêmio, cada uma com o resultado de cada tribunal e, quando publicado, o detalhamento por critério) e grava
supabase/migrations/040_subpremio_resultados_dados.sql (idempotente: regrava as edições do arquivo).
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / 'supabase/migrations/040_subpremio_resultados_dados.sql'


def q(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def qj(v):
    return q(json.dumps(v or {}, ensure_ascii=False)) + '::jsonb'


def main():
    d = json.loads((RAIZ / 'supabase/data/subpremios_historico.json').read_text())
    validos = {s for lista in d['tribunais'].values() for s in lista}
    out = ['-- Gerado por scripts/gerar-historico-subpremios.py a partir de supabase/data/subpremios_historico.json — NÃO EDITAR À MÃO',
           f"-- Resultados dos sub-prêmios por tribunal ({d['descricao']}). Idempotente: regrava as edições do arquivo.",
           'do $$', 'declare v_ed uuid;', 'begin']
    total = 0
    for e in d['edicoes']:
        rs = e['resultados']
        fora = sorted({r['tribunal'] for r in rs} - validos)
        assert not fora, (e['sigla'], e['ano'], fora)
        assert len({r['tribunal'] for r in rs}) == len(rs), (e['sigla'], e['ano'], 'tribunal repetido')
        out += ['', f"-- {e['sigla']} {e['ano']} · {e['edicao']} ({len(rs)} tribunais)",
                'insert into subpremio_edicoes (sigla, ano, edicao, indicador, unidade, maximo, fonte, publicado_em, observacao, codigos) values ('
                + ', '.join([q(e['sigla']), q(e['ano']), q(e['edicao']), q(e.get('indicador')), q(e.get('unidade') or '%'), q(e.get('maximo')),
                             q(e.get('fonte')), q(e.get('publicado_em')) + '::date', q(e.get('observacao')), qj(e.get('codigos'))])
                + ') on conflict (sigla, ano) do update set edicao = excluded.edicao, indicador = excluded.indicador, unidade = excluded.unidade, '
                  'maximo = excluded.maximo, fonte = excluded.fonte, publicado_em = excluded.publicado_em, observacao = excluded.observacao, '
                  'codigos = excluded.codigos returning id into v_ed;',
                'delete from subpremio_resultados where edicao_id = v_ed;']
        if rs:
            linhas = [f"({q(r['tribunal'])}, {q(r.get('resultado'))}::numeric, {q(r.get('maximo'))}::numeric, {q(r.get('classificacao'))}, "
                      f"{q(r.get('posicao'))}::int, {q(r.get('posicao_escopo'))}, {q(r.get('premiado'))}, {qj(r.get('detalhes'))})" for r in rs]
            out.append('insert into subpremio_resultados (edicao_id, tribunal_id, resultado, maximo, classificacao, posicao, posicao_escopo, premiado, detalhes)')
            out.append('select v_ed, t.id, x.resultado, x.maximo, x.classificacao, x.posicao, x.escopo, x.premiado, x.detalhes from (values')
            out.append(',\n'.join('  ' + l for l in linhas))
            out.append(') as x(sigla, resultado, maximo, classificacao, posicao, escopo, premiado, detalhes) join tribunais t on t.sigla = x.sigla;')
        total += len(rs)
        print(f"{e['sigla']:7} {e['ano']} {len(rs):3} tribunais  {e['edicao']}")
    out += ['end $$;', '']
    SAIDA.write_text('\n'.join(out))
    print(f'{len(d["edicoes"])} edições, {total} resultados -> {SAIDA.relative_to(RAIZ)}')


if __name__ == '__main__':
    main()
