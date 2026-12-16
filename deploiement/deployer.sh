#!/bin/bash
# Mise en ligne sur le VPS Infomaniak, lancée par la CI (.github/workflows/deploy.yml) après « git pull »
# dans ~/projects/lumia. Se lance aussi à la main : bash deploiement/deployer.sh
set -euo pipefail
cd "$(dirname "$0")/.."
C=(docker compose -f docker-compose.prod.yml)
# Créés ici (et non par Docker, qui les ferait appartenir à root) : le conteneur de sauvegarde écrit en uid 1000.
mkdir -p sauvegardes deploiement/import && chmod 700 sauvegardes deploiement/import
"${C[@]}" pull
# La base d'abord : une reprise de données doit passer AVANT que l'appli crée un schéma vide.
"${C[@]}" up -d --wait db
if [ -f deploiement/import/lumia-prod.sql ]; then bash deploiement/migrer.sh deploiement/import/lumia-prod.sql; fi
"${C[@]}" up -d --remove-orphans
# Les fichiers de config montés (alertes, routage Discord) ne sont relus qu'à la création du conteneur.
"${C[@]}" up -d --no-deps --force-recreate prometheus alertmanager
# Nettoyage des vieilles images (garde le disque sain)
docker image prune -af --filter "until=168h"
