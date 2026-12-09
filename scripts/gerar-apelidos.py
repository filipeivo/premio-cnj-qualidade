"""Gera supabase/migrations/010_apelido_criterios.sql a partir de supabase/data/apelidos_criterios.csv.

CSV (separador ;): ano;codigo;subpremio;apelido — "subpremio" vazio = critério do Prêmio; preenchido = indicador interno do sub-prêmio.
Apelido: preferencialmente até 3 palavras (o hífen separador não conta), derivado da coluna APELIDO das matrizes do TJSC.
"""
import csv, pathlib
raiz = pathlib.Path(__file__).resolve().parent.parent
q = lambda s: 'null' if s in (None, '') else "'" + str(s).replace("'", "''") + "'"
with open(raiz / 'supabase/data/apelidos_criterios.csv', encoding='utf-8') as f:
    linhas = list(csv.DictReader(f, delimiter=';'))
valores = ',\n'.join(f"  ({int(l['ano'])}, {q(l['codigo'])}, {q(l['subpremio'])}, {q(l['apelido'])})" for l in linhas)
sql = f"""-- Gerado por scripts/gerar-apelidos.py a partir de supabase/data/apelidos_criterios.csv
-- Apelido curto de cada critério (exibido como "Apelido (código)").
alter table criterios add column if not exists apelido text;

update criterios k set apelido = v.apelido
from (values
{valores}
) as v(ano, codigo, subpremio, apelido), certames c
where c.ano = v.ano and k.certame_id = c.id and k.codigo = v.codigo
  and ((v.subpremio is null and k.subpremio_id is null)
       or k.subpremio_id = (select s.id from subpremios s where s.certame_id = c.id and s.nome = v.subpremio));
"""
(raiz / 'supabase/migrations/010_apelido_criterios.sql').write_text(sql, encoding='utf-8')
print('apelidos:', len(linhas))
