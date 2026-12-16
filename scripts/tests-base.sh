#!/bin/bash
# Les tests qui touchent une vraie base (mémoire, santé, annulation, invitations, connexion), sur un
# Postgres jetable en mémoire : rien n'est gardé, rien ne touche une autre base.
#   npm run test:db          (il faut Docker et Node 22 sur la machine)
# La mise en ligne (deploiement/deployer.sh) les lance aussi, sur le serveur.
set -euo pipefail
cd "$(dirname "$0")/.."
NOM="lumia-tests-$$"; PORT="${LUMIA_TEST_PORT:-55433}"
docker run -d --rm --name "$NOM" -p "127.0.0.1:$PORT:5432" --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_PASSWORD=essai -e POSTGRES_USER=lumia -e POSTGRES_DB=lumia postgres:17-alpine >/dev/null
trap 'docker stop "$NOM" >/dev/null 2>&1 || true' EXIT
for i in $(seq 1 30); do docker exec "$NOM" pg_isready -U lumia >/dev/null 2>&1 && break; sleep 1; done; sleep 1
TZ=Europe/Paris LUMIA_TEST_DB=1 DATABASE_URL="postgres://lumia:essai@127.0.0.1:$PORT/lumia" \
  npx vitest run tests/memoire.integ.test.ts tests/server tests/db.test.ts
