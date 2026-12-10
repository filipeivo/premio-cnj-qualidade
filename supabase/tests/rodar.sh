#!/usr/bin/env bash
# Testes do banco (usados no CI e localmente). Requer Postgres 15+ acessível pelo psql (variáveis PGHOST, PGUSER, PGPASSWORD).
#   1. cria um banco vazio, simula o mínimo do Supabase (supabase_stub.sql) e aplica as migrações em ordem;
#   2. roda rls_test.sql e compara a saída (normalizada) com rls_test.esperado — qualquer mudança de comportamento aparece no diff;
#   3. gera a fixture da equivalência app × banco (equivalencia.sql) para src/lib/equivalencia.test.ts.
# ATUALIZAR=1 regrava rls_test.esperado (depois de conferir que a mudança é a desejada).
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE:-premio_teste}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

recria() { psql -q -d postgres -c "set client_min_messages = warning" -c "drop database if exists $1" -c "create database $1 ${2:+template $2}" > /dev/null; }

echo "== migrações"
recria "${BASE}_base"
psql -q -v ON_ERROR_STOP=1 -d "${BASE}_base" -f supabase/tests/supabase_stub.sql > /dev/null
for f in $(ls supabase/migrations/*.sql | sort); do
  if ! psql -q -v ON_ERROR_STOP=1 -d "${BASE}_base" -f "$f" > "$TMP/mig.log" 2>&1; then
    echo "FALHOU: $f"; tail -20 "$TMP/mig.log"; exit 1
  fi
  echo "ok $(basename "$f")"
done

echo "== RLS e regras (rls_test.sql)"
recria "${BASE}_rls" "${BASE}_base"
psql -X -d "${BASE}_rls" -v VERBOSITY=terse -f supabase/tests/rls_test.sql 2>&1 \
  | sed -E 's/^psql:[^:]+:[0-9]+: //; s/[0-9]{2}\/[0-9]{2}\/[0-9]{4}/DD\/MM\/AAAA/g; s/às [0-9]{2}:[0-9]{2}/às HH:MM/g' > "$TMP/rls.out"
if [ "${ATUALIZAR:-0}" = "1" ]; then
  cp "$TMP/rls.out" supabase/tests/rls_test.esperado; echo "referência atualizada"
elif ! diff -u supabase/tests/rls_test.esperado "$TMP/rls.out"; then
  echo "A saída do rls_test.sql mudou (acima). Se a mudança for a desejada: ATUALIZAR=1 $0"; exit 1
else
  echo "ok: saída igual à referência"
fi

echo "== fixtures da equivalência app × banco (TJSC: sem exceções; TSE: itens que não se aplicam a ele)"
mkdir -p supabase/tests/fixtures
rm -f supabase/tests/fixtures/equivalencia*.json
for SIGLA in TJSC TSE; do
  recria "${BASE}_eqv" "${BASE}_base"
  psql -X -q -d "${BASE}_eqv" -v sigla="$SIGLA" -v saida="$TMP/eqv.json" -f supabase/tests/equivalencia.sql > /dev/null
  cp "$TMP/eqv.json" "supabase/tests/fixtures/equivalencia_$SIGLA.json"
  echo "ok: supabase/tests/fixtures/equivalencia_$SIGLA.json"
done
