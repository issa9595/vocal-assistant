#!/bin/bash
# Reprise d'un export Postgres (pg_dump en SQL) dans la base de prod, UNE seule fois, avant que l'appli ne
# démarre sur cette base. Refuse si la base a déjà des tables : rien n'est jamais écrasé.
#   bash deploiement/migrer.sh deploiement/import/lumia-prod.sql
# (deployer.sh le lance tout seul si ce fichier est présent.)
set -euo pipefail
cd "$(dirname "$0")/.."
F="${1:?Indiquez le fichier SQL à importer}"
C=(docker compose -f docker-compose.prod.yml)
psql_appli() { "${C[@]}" exec -T db psql -U lumia_app -d lumia -v ON_ERROR_STOP=1 "$@"; }

"${C[@]}" up -d --wait db
if [ "$(psql_appli -tAc "SELECT to_regclass('public.utilisateurs') IS NOT NULL")" = "t" ]; then
  echo "[migrer] La base a déjà des tables : import annulé, rien n'a été modifié." >&2
  exit 1
fi
# Sous le compte de l'appli : les tables lui appartiennent, elle pourra faire évoluer le schéma.
# Une seule transaction : en cas d'erreur, la base reste vide.
psql_appli --single-transaction -q < "$F"
mv "$F" "$F.importe"
echo "[migrer] Import terminé : $(psql_appli -tAc 'SELECT count(*) FROM utilisateurs') compte(s)."
echo "[migrer] Une fois la prod vérifiée, supprimez $F.importe (données personnelles)."
