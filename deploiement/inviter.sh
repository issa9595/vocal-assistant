#!/bin/bash
# Crée un code d'invitation à usage unique, valable 30 jours (les inscriptions sont sur invitation).
#   bash deploiement/inviter.sh "Prénom de la personne"      (la note est facultative)
# Le code n'est montré qu'ici : seule son empreinte est gardée en base.
set -euo pipefail
cd "$(dirname "$0")/.."
NOTE="${1:-}"
# Même alphabet que src/server/invitations.ts (sans 0/O ni 1/I/L). « || true » : head ferme le tube.
N=$(LC_ALL=C tr -dc '23456789ABCDEFGHJKMNPQRSTUVWXYZ' < /dev/urandom | head -c 12 || true)
[ "${#N}" -eq 12 ] || { echo "Tirage du code impossible." >&2; exit 1; }
# Même empreinte que empreinteCode() : sha256 de « lumia-invitation:<code sans tirets> ».
H=$(printf 'lumia-invitation:%s' "$N" | sha256sum | cut -d' ' -f1)
docker compose -f docker-compose.prod.yml exec -T db psql -U lumia_app -d lumia -v ON_ERROR_STOP=1 -q -v h="$H" -v note="${NOTE:0:60}" <<'SQL'
INSERT INTO invitations (code_hash, note, expire) VALUES (:'h', NULLIF(:'note', ''), now() + interval '30 days');
SQL
CODE="${N:0:4}-${N:4:4}-${N:8:4}"
URL=$(sed -n 's/^URL_PUBLIQUE=//p' .env 2>/dev/null || true)
echo "Code : $CODE"
echo "Lien : ${URL:-https://lumia.issa.madayev.mds-nantes.fr}/inscription?code=$CODE"
