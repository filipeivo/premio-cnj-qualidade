#!/usr/bin/env bash
# Teste de layout no celular (usado no CI e localmente). Requer Postgres 15+ acessível pelo psql (PGHOST, PGUSER, PGPASSWORD),
# Node 22 e o Chromium do Playwright (npx playwright install chromium).
#   1. banco: copia ${BASE}_base (criado por supabase/tests/rodar.sh) ou aplica as migrações do zero, e carrega seed.sql;
#   2. sobe o PostgREST (baixado na 1ª vez), o proxy que simula o Supabase (servidor.mjs) e o app (build + vite preview);
#   3. roda auditar.mjs: falha se alguma tela ficar mais larga que o celular, se algum campo causar zoom no iPhone
#      ou se a janela de cadastro passar da tela.
# CAPTURAS=pasta grava uma captura de cada tela.
set -euo pipefail
cd "$(dirname "$0")/../.."
BASE=${BASE:-premio_teste}
BANCO=${BASE}_ux
P_REST=${P_REST:-3100}; P_API=${P_API:-54400}; P_APP=${P_APP:-5180}
VERSAO_POSTGREST=v12.2.3
TMP=$(mktemp -d)
PIDS=()
limpar() { for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done; rm -rf "$TMP"; }
trap limpar EXIT

echo "== banco"
psql -q -d postgres -c "set client_min_messages = warning" -c "drop database if exists $BANCO" > /dev/null
if psql -d postgres -Atc "select 1 from pg_database where datname = '${BASE}_base'" | grep -q 1; then
  psql -q -d postgres -c "create database $BANCO template ${BASE}_base" > /dev/null
else
  psql -q -d postgres -c "create database $BANCO" > /dev/null
  psql -q -v ON_ERROR_STOP=1 -d "$BANCO" -f supabase/tests/supabase_stub.sql > /dev/null
  for f in $(ls supabase/migrations/*.sql | sort); do psql -q -v ON_ERROR_STOP=1 -d "$BANCO" -f "$f" > "$TMP/mig.log" 2>&1 || { echo "FALHOU: $f"; tail -20 "$TMP/mig.log"; exit 1; }; done
fi
psql -q -v ON_ERROR_STOP=1 -d "$BANCO" -f scripts/ux-celular/seed.sql > /dev/null
echo "ok: $BANCO"

echo "== PostgREST, proxy do Supabase e app"
POSTGREST=$(command -v postgrest || true)
if [ -z "$POSTGREST" ]; then
  POSTGREST=${XDG_CACHE_HOME:-$HOME/.cache}/postgrest-$VERSAO_POSTGREST/postgrest
  if [ ! -x "$POSTGREST" ]; then
    mkdir -p "$(dirname "$POSTGREST")"
    curl -sSL "https://github.com/PostgREST/postgrest/releases/download/$VERSAO_POSTGREST/postgrest-$VERSAO_POSTGREST-linux-static-x64.tar.xz" | tar -xJ -C "$(dirname "$POSTGREST")"
  fi
fi
eval "$(node scripts/ux-celular/servidor.mjs env)"
cat > "$TMP/postgrest.conf" <<EOF
db-uri = "postgres://${PGUSER:-postgres}:${PGPASSWORD:-}@${PGHOST:-localhost}:${PGPORT:-5432}/$BANCO"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SEGREDO_JWT"
server-port = $P_REST
EOF
"$POSTGREST" "$TMP/postgrest.conf" > "$TMP/postgrest.log" 2>&1 & PIDS+=($!)
node scripts/ux-celular/servidor.mjs "$P_API" "$P_REST" > "$TMP/proxy.log" 2>&1 & PIDS+=($!)
# build de produção apontando para o proxy (as variáveis VITE_* entram no build) e servido pelo vite preview
VITE_SUPABASE_URL="http://localhost:$P_API" VITE_SUPABASE_ANON_KEY="$ANON_KEY" \
  node node_modules/vite/bin/vite.js build --outDir "$TMP/dist" --emptyOutDir --logLevel warn > "$TMP/build.log" 2>&1 || { tail -n 20 "$TMP/build.log"; exit 1; }
# vite chamado direto (sem npx) para que o PID guardado seja o do servidor e ele seja encerrado no fim
node node_modules/vite/bin/vite.js preview --outDir "$TMP/dist" --port "$P_APP" --strictPort --host 127.0.0.1 > "$TMP/app.log" 2>&1 & PIDS+=($!)
for i in $(seq 1 60); do
  if curl -sf -o /dev/null "http://127.0.0.1:$P_REST/" && curl -sf -o /dev/null "http://127.0.0.1:$P_APP/"; then break; fi
  if [ "$i" = 60 ]; then echo "não subiu:"; for f in "$TMP"/*.log; do echo "-- $f"; tail -n 5 "$f"; done; exit 1; fi
  sleep 1
done
echo "ok: app em http://127.0.0.1:$P_APP"

echo "== telas no celular"
APP="http://127.0.0.1:$P_APP" API="http://localhost:$P_API" node scripts/ux-celular/auditar.mjs
