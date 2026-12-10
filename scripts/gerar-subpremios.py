#!/usr/bin/env python3
"""Gera a carga dos critérios próprios dos sub-prêmios de uma edição.

Uso: python3 scripts/gerar-subpremios.py 2027

Lê supabase/data/subpremios_<ano>.json (levantamento das normas vigentes de cada sub-prêmio) e grava:
  - supabase/migrations/033_subpremios_criterios_<ano>.sql  (carga idempotente no banco)
  - docs/subpremios-criterios-<ano>.md                       (relatório: normas, critérios por segmento e por tribunal)

Só entram no banco os critérios com registrar = true. Cada um vira um critério interno do sub-prêmio
(criterios.subpremio_id), com a pontuação (ou o peso) por ramo em criterio_ramos e as exceções por tribunal
em criterio_tribunais, por tribunal_id (032; pontuacao_maxima null = não se aplica àquele tribunal).
"""
import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ANO = sys.argv[1] if len(sys.argv) > 1 else '2027'
ZERO = '00000000-0000-0000-0000-000000000000'  # mesma expressão do índice único criterios_codigo_uk
NOME_RAMO = {'estadual': 'Estadual (TJs)', 'federal': 'Federal (TRFs)', 'trabalho': 'Trabalho (TRTs)',
             'eleitoral': 'Eleitoral (TREs)', 'militar': 'Militar estadual (TJMs)', 'superiores': 'Superiores'}


def q(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return fmt(v)
    return "'" + str(v).replace("'", "''") + "'"


def fmt(v):
    v = float(v)
    return str(int(v)) if v.is_integer() else f'{v:.2f}'.rstrip('0').rstrip('.')


def br(v):
    return '—' if v is None else fmt(v).replace('.', ',')


def maximo(c, ramo, sigla):
    for e in c['excecoes']:
        if e['sigla'] == sigla:
            return e['pontuacao_maxima']
    return c['pontos'].get(ramo)


def sql(d):
    out = [f'-- Gerado por scripts/gerar-subpremios.py {ANO} a partir de supabase/data/subpremios_{ANO}.json — NÃO EDITAR À MÃO',
           f'-- Critérios próprios dos sub-prêmios do Prêmio CNJ de Qualidade {ANO}, pelas normas vigentes em {d["data_levantamento"]}.',
           '-- Relatório: docs/subpremios-criterios-' + ANO + '.md. Idempotente: critérios com o mesmo código são atualizados no lugar;',
           '-- os que saírem do levantamento são removidos (ou só desativados, se já tiverem acompanhamento ou medição).',
           'do $$',
           'declare v_cert uuid; v_sub uuid; v_k uuid;',
           'begin',
           f'select id into v_cert from certames where ano = {ANO};',
           f"if v_cert is null then raise notice 'Certame {ANO} não encontrado: nada a fazer.'; return; end if;"]
    for s in d['subpremios']:
        crits = [c for c in s['criterios'] if c['registrar']]
        normas = '; '.join(n['ato'] for n in s['normas'] if 'anterior' not in (n.get('papel') or '') and 'contexto' not in (n.get('situacao') or ''))
        descricao = (f"Mede o requisito {s['requisito_premio']} do Prêmio CNJ de Qualidade {ANO}. Edição vigente: {s['edicao_vigente']}")
        regras = f"Cálculo: {s['calculo']}\nNo Prêmio {ANO}: {s['conversao_premio_' + ANO]}\nNormas: {normas}"
        if s['lacunas']:
            regras += '\nPendências do levantamento: ' + ' | '.join(s['lacunas'])
        out += ['', f"-- ===== {s['nome']} ({len(crits)} critérios) =====",
                f"insert into subpremios (certame_id, nome, descricao) values (v_cert, {q(s['nome'])}, null) on conflict do nothing;",
                f"update subpremios set descricao = {q(descricao)}, regras = {q(regras)}, url = {q(s['url'])} "
                f"where certame_id = v_cert and nome = {q(s['nome'])} returning id into v_sub;"]
        eixo = f"(select id from eixos where certame_id = v_cert and nome = {q(s['eixo'])})"
        for c in crits:
            cols = {'eixo_id': None, 'referencia': c['referencia'], 'item': c['item'], 'apelido': c['apelido'], 'titulo': c['titulo'],
                    'descricao': c['descricao'], 'regras': c['regras'], 'comprovacao': c['comprovacao'], 'periodo_texto': c['periodo_texto'],
                    'nota': c['nota'], 'temporalidade': 'anual', 'unidade_medida': c['unidade_medida'], 'preenchimento': c['preenchimento'],
                    'fonte': c['fonte'], 'ordem': c['ordem'], 'ativo': True}
            val = {k: (eixo if k == 'eixo_id' else q(v)) for k, v in cols.items()}
            val['temporalidade'] += '::temporalidade_t'
            val['preenchimento'] += '::preenchimento_t'
            val['fonte'] += '::fonte_medicao_t'
            out.append(f"insert into criterios (certame_id, subpremio_id, codigo, {', '.join(cols)}) values "
                       f"(v_cert, v_sub, {q(c['codigo'])}, {', '.join(val.values())}) "
                       f"on conflict (certame_id, codigo, (coalesce(subpremio_id, '{ZERO}'::uuid))) do update set "
                       + ', '.join(f'{k} = excluded.{k}' for k in cols) + ' returning id into v_k;')
            out.append('delete from criterio_ramos where criterio_id = v_k; delete from criterio_tribunais where criterio_id = v_k;')
            ramos = [(r, p) for r, p in c['pontos'].items() if p is not None]
            if ramos:
                out.append('insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima) values '
                           + ', '.join(f'(v_k, {q(r)}, {fmt(p)})' for r, p in ramos) + ';')
            if c['excecoes']:
                out.append('insert into criterio_tribunais (criterio_id, tribunal_id, pontuacao_maxima, motivo) select v_k, t.id, x.p, x.m from (values '
                           + ', '.join(f"({q(e['sigla'])}, {q(e['pontuacao_maxima'])}::numeric, {q(e['motivo'])})" for e in c['excecoes'])
                           + ') as x(s, p, m) join tribunais t on t.sigla = x.s;')
        lista = 'array[' + ', '.join(q(c['codigo']) for c in crits) + "]::text[]" if crits else "array[]::text[]"
        uso = ('(exists (select 1 from medicoes m where m.criterio_id = k.id) or exists (select 1 from medicoes_quinzenais m where m.criterio_id = k.id)'
               ' or exists (select 1 from acompanhamentos a where a.criterio_id = k.id))')
        out.append(f"update criterios k set ativo = false where k.subpremio_id = v_sub and k.codigo <> all({lista}) and {uso};")
        out.append(f"delete from criterios k where k.subpremio_id = v_sub and k.codigo <> all({lista}) and not {uso};")
    out += ['end $$;', '']
    return '\n'.join(out)


def md(d):
    R = d['ramos']
    L = [f'# Sub-prêmios do Prêmio CNJ de Qualidade {ANO} – critérios granulares', '',
         f'Levantamento das normas **vigentes em {d["data_levantamento"]}** de cada sub-prêmio, com os critérios na menor granularidade, '
         'a pontuação (ou peso) por segmento e as exceções por tribunal. Fonte de dados: '
         f'`supabase/data/subpremios_{ANO}.json`; carga no banco: `supabase/migrations/033_subpremios_criterios_{ANO}.sql` '
         f'(gerados por `scripts/gerar-subpremios.py {ANO}`).', '',
         '> **Cadastrados no sistema** = critérios que entram como “critérios próprios” do sub-prêmio. Os demais ficam só neste relatório '
         '(boas práticas avaliadas por prática, requisitos contáveis de outro item, componentes já cadastrados em outro sub-prêmio).', '',
         '## Resumo', '',
         '| Sub-prêmio | Mede no Prêmio ' + ANO + ' | Norma vigente | Critérios levantados | Cadastrados |', '|---|---|---|---:|---:|']
    for s in d['subpremios']:
        principal = next((n for n in s['normas'] if s['url'] and s['url'] in (n.get('url') or '')), s['normas'][0])
        L.append(f"| {s['nome']} | {s['requisito_premio']} | [{principal['ato'][:70]}…]({s['url']}) | {len(s['criterios'])} | "
                 f"{sum(c['registrar'] for c in s['criterios'])} |")
    # por tribunal
    L += ['', '## Por tribunal: critérios aplicáveis e máximo de cada sub-prêmio', '',
          'Cada célula: nº de critérios cadastrados que se aplicam ao tribunal · máximo somado (pontos ou pesos, conforme o sub-prêmio). “—” = não se aplica.', '',
          '| Tribunal | Ramo | ' + ' | '.join(s['sigla'] for s in d['subpremios']) + ' |', '|---|---|' + '---:|' * len(d['subpremios'])]
    for ramo in R:
        for sig in d['tribunais'][ramo]:
            cel = []
            for s in d['subpremios']:
                vals = [maximo(c, ramo, sig) for c in s['criterios'] if c['registrar']]
                vals = [v for v in vals if v is not None]
                cel.append(f'{len(vals)} · {br(sum(vals))}' if vals else '—')
            L.append(f'| {sig} | {ramo} | ' + ' | '.join(cel) + ' |')
    for s in d['subpremios']:
        L += ['', f"## {s['nome']}", '', f"- **Código no sistema:** {ANO}.{s['sigla']}.<item>",
              f"- **Mede no Prêmio {ANO}:** {s['requisito_premio']} ({s['eixo']}). {s['conversao_premio_' + ANO]}",
              f"- **Edição vigente:** {s['edicao_vigente']}"]
        if s.get('observacoes_vigencia'):
            L.append(f"- **Vigência:** {s['observacoes_vigencia']}")
        L.append(f"- **Aplicação:** {s['aplicacao'].get('texto', '')}")
        L.append(f"- **Cálculo:** {s['calculo']}")
        L += ['', '**Normas lidas**', '']
        for n in s['normas']:
            L.append(f"- {n['ato']} — {n.get('papel', '')}; {n.get('situacao', '')}. {n.get('url', '')}")
        L += ['', '**Critérios** (pontuação/peso por segmento; — = não se aplica)', '',
              '| Código | Critério | Grupo | Unidade | ' + ' | '.join(R) + ' | Sistema |', '|---|---|---|---|' + '---:|' * len(R) + '---|']
        for c in s['criterios']:
            cel = ' | '.join(br(c['pontos'].get(r)) for r in R)
            L.append(f"| {c['codigo']} | {c['titulo']} | {c['grupo'] or ''} | {c['unidade_medida']} | {cel} | {'sim' if c['registrar'] else 'não'} |")
        excs = [(c['codigo'], e) for c in s['criterios'] for e in c['excecoes']]
        if excs:
            L += ['', '**Exceções por tribunal**', '']
            for cod, e in excs:
                L.append(f"- {cod} · {e['sigla']}: {'não se aplica' if e['pontuacao_maxima'] is None else br(e['pontuacao_maxima'])} ({e['motivo']})")
        notas = [(c['codigo'], c['nota']) for c in s['criterios'] if c['nota']]
        if notas:
            L += ['', '<details><summary>Observações por critério</summary>', '']
            L += [f'- **{cod}:** {n}' for cod, n in notas]
            L += ['', '</details>']
        L += ['', '<details><summary>Regra, fonte e período de cada critério</summary>', '']
        for c in s['criterios']:
            L.append(f"- **{c['codigo']} – {c['titulo']}** ({c['referencia'] or c['codigo_no_ato']}): {c['descricao'] or ''} "
                     f"**Regra:** {c['regras'] or '—'} **Fonte:** {c['comprovacao'] or '—'} **Período:** {c['periodo_texto'] or '—'}")
        L += ['', '</details>']
        if s['lacunas']:
            L += ['', '**Pendências do levantamento**', ''] + [f'- {x}' for x in s['lacunas']]
    return '\n'.join(L) + '\n'


def main():
    d = json.loads((RAIZ / f'supabase/data/subpremios_{ANO}.json').read_text())
    (RAIZ / f'supabase/migrations/033_subpremios_criterios_{ANO}.sql').write_text(sql(d))
    (RAIZ / f'docs/subpremios-criterios-{ANO}.md').write_text(md(d))
    for s in d['subpremios']:
        print(f"{s['sigla']:7} {len(s['criterios']):3} levantados, {sum(c['registrar'] for c in s['criterios']):3} no banco")


if __name__ == '__main__':
    main()
