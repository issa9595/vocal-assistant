#!/bin/sh
# Conteneur « sauvegarde » (docker-compose.prod.yml) : une copie de la base au démarrage puis toutes les
# 24 h, dans ./sauvegardes du VPS, gardée 14 jours comme le dit la politique de confidentialité.
# Restaurer : voir docs/runbooks/restaurer-base.md.
umask 077  # données personnelles : lisibles par le seul propriétaire
while true; do
  f="/sauvegardes/lumia-$(date -u +%Y-%m-%d).sql.gz"
  if pg_dump --no-owner --no-privileges | gzip > "$f.partiel"; then
    mv "$f.partiel" "$f" && echo "[sauvegarde] $f"
  else
    rm -f "$f.partiel"; echo "[sauvegarde] ÉCHEC de pg_dump" >&2
  fi
  find /sauvegardes -name 'lumia-*.sql.gz' -mtime +14 -delete
  sleep 86400
done
