#!/bin/sh
# Lancé par l'image Postgres au PREMIER démarrage seulement (volume vide).
# 1. Crée « lumia_app », le compte de l'application : propriétaire de la base (donc de ses tables), sans
#    droits de superutilisateur.
# 2. Interdit au superutilisateur « lumia » toute connexion par le réseau : il ne sert plus que de
#    l'intérieur du conteneur (docker compose exec db psql -U lumia).
# Pas de « set -e » : l'image peut « sourcer » ce fichier ; ON_ERROR_STOP arrête psql à la 1re erreur.
psql -v ON_ERROR_STOP=1 -v mdp="$LUMIA_APP_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL' || exit 1
CREATE ROLE lumia_app LOGIN PASSWORD :'mdp';
ALTER DATABASE lumia OWNER TO lumia_app;
SQL
# En tête de pg_hba.conf : la première règle qui correspond s'applique.
{ echo "host all lumia all reject"; cat "$PGDATA/pg_hba.conf"; } > /tmp/pg_hba.conf && cat /tmp/pg_hba.conf > "$PGDATA/pg_hba.conf" && rm /tmp/pg_hba.conf
