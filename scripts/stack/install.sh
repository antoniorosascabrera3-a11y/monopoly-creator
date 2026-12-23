#!/usr/bin/env bash
# Instala las herramientas del stack de integración en STACK_HOME (por defecto /home/claude/work/stack). Solo Linux x64.
#   PostgreSQL 17 (paquete npm embedded-postgres), Deno 2 (paquete npm deno), cliente `pg` y el binario estático de PostgREST.
set -euo pipefail
STACK_HOME="${STACK_HOME:-/home/claude/work/stack}"
POSTGREST_VERSION="${POSTGREST_VERSION:-12.2.8}"
mkdir -p "$STACK_HOME/bin"
cd "$STACK_HOME"
[ -f package.json ] || npm init -y >/dev/null
npm install --no-audit --no-fund embedded-postgres@17.12.0-beta.19 deno pg
if [ ! -x bin/postgrest ]; then
  curl -fsSL -o bin/postgrest.tar.xz "https://github.com/PostgREST/postgrest/releases/download/v${POSTGREST_VERSION}/postgrest-v${POSTGREST_VERSION}-linux-static-x86-64.tar.xz"
  tar -xJf bin/postgrest.tar.xz -C bin postgrest
  chmod +x bin/postgrest
fi
echo "PostgreSQL: $(ls node_modules/@embedded-postgres/linux-x64/native/bin/postgres)"
echo "Deno:       $(node_modules/deno/deno --version | head -1)"
echo "PostgREST:  $(bin/postgrest --version)"
echo "Listo. Arranca el stack con: node scripts/stack/up.mjs"
