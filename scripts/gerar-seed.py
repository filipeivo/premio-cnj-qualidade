"""Gera supabase/migrations/004_seed_2027.sql a partir de supabase/data/premio_2027_resumo.json."""
import json, pathlib
raiz = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((raiz / 'supabase/data/premio_2027_resumo.json').read_text(encoding='utf-8'))
q = lambda s: 'null' if s is None else "'" + str(s).replace("'", "''") + "'"
c = d['certame']
L = ["-- Gerado por scripts/gerar-seed.py — Prêmio CNJ de Qualidade 2027 (Portaria 471/2025 + Anexos V–VIII da Portaria 554/2026)",
     "do $$", "declare v_cert uuid;", "begin",
     "if exists (select 1 from certames where ano = 2027) then return; end if;",
     "update certames set ativo = false where ativo;",
     f"insert into certames (ano, nome, portaria, url_regulamento, data_inicio, data_fim, ativo) values (2027, 'Prêmio CNJ de Qualidade 2027', {q('Portaria Presidência CNJ nº 471/2025, com os Anexos V a VIII acrescidos pela Portaria nº 554/2026')}, {q(c['url_fonte'])}, {q(c['data_inicio'])}, {q(c['data_fim'])}, true) returning id into v_cert;"]
for s in d['selos']:
    L.append(f"insert into selos (certame_id, nome, percentual_minimo, ordem) values (v_cert, {q(s['nome'])}, {s['percentual_minimo_estadual']}, {s['ordem']});")
for e in d['eixos']:
    L.append(f"insert into eixos (certame_id, nome, descricao, ordem) values (v_cert, {q(e['nome'])}, {q(e['artigo'] + ' · ' + e['anexo'])}, {e['ordem']});")
subs = sorted({k['subpremio'] for k in d['criterios'] if k.get('subpremio')})
for s in subs:
    L.append(f"insert into subpremios (certame_id, nome, descricao) values (v_cert, {q(s)}, 'Critério do Prêmio CNJ de Qualidade aferido por meio deste prêmio/indicador.');")
RAMO = {'Estadual': 'estadual', 'Federal': 'federal', 'Trabalho': 'trabalho', 'Eleitoral': 'eleitoral', 'Militar': 'militar', 'Superiores': 'superiores'}
for i, k in enumerate(d['criterios'], 1):
    preench = 'importacao' if k['eixo'] == 'Produtividade' else 'manual'
    L.append(
        "insert into criterios (certame_id, eixo_id, codigo, titulo, descricao, regras, temporalidade, unidade_medida, preenchimento, ordem) "
        f"values (v_cert, (select id from eixos where certame_id = v_cert and nome = {q(k['eixo'])}), {q(k['codigo'])}, {q(k['titulo'])}, {q(k['descricao'])}, {q(k['regras'])}, "
        f"{q(k['temporalidade'])}, {q(k['unidade_medida'])}, '{preench}', {i * 10});")
    if k.get('pontuacao_maxima_estadual') is not None:
        L.append(f"insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima) select id, 'estadual', {k['pontuacao_maxima_estadual']} from criterios where certame_id = v_cert and codigo = {q(k['codigo'])} and subpremio_id is null;")
    if k.get('subpremio'):
        L.append(f"update subpremios set criterio_id = (select id from criterios where certame_id = v_cert and codigo = {q(k['codigo'])} and subpremio_id is null) where certame_id = v_cert and nome = {q(k['subpremio'])};")
# Sub-critérios do Prêmio Conciliar é Legal (indicadores listados no Art. 10, III — Justiça Estadual)
ind = [('Ind. I', 'Índice de conciliação no 1º grau (meta ≥ 30,0%)', 15), ('Ind. II', 'Índice de conciliação nos juizados especiais (meta ≥ 25,0%)', 15),
       ('Ind. IV', 'Índice de conciliação no 2º grau (meta ≥ 1,1%)', 10), ('Ind. V', 'Conciliação na execução de títulos extrajudiciais (meta ≥ 53,0%)', 10),
       ('Ind. VI', 'Conciliação na execução/cumprimento de sentença (meta ≥ 15,0%)', 10)]
sp = "(select id from subpremios where certame_id = v_cert and nome = 'Prêmio Conciliar é Legal')"
for j, (cod, tit, pts) in enumerate(ind, 1):
    L.append(f"insert into criterios (certame_id, eixo_id, subpremio_id, codigo, titulo, descricao, temporalidade, unidade_medida, preenchimento, ordem) "
             f"select v_cert, (select id from eixos where certame_id = v_cert and nome = 'Produtividade'), {sp}, {q(cod)}, {q(tit)}, "
             f"'Indicador do Prêmio Conciliar é Legal que compõe o Art. 10, III do Prêmio CNJ de Qualidade.', 'mensal', '%', 'manual', {1000 + j * 10} where {sp} is not null;")
    L.append(f"insert into criterio_ramos (criterio_id, ramo, pontuacao_maxima) select id, 'estadual', {pts} from criterios where certame_id = v_cert and subpremio_id = {sp} and codigo = {q(cod)};")
L += ["end $$;"]
(raiz / 'supabase/migrations/004_seed_2027.sql').write_text('\n'.join(L) + '\n', encoding='utf-8')
print('linhas:', len(L))
