# Runbook : Restaurer la base depuis une sauvegarde

## Quand

- Base abîmée ou données effacées par erreur
- Retour arrière après une reprise de données ratée

Les sauvegardes sont dans `~/projects/lumia/sauvegardes/lumia-AAAA-MM-JJ.sql.gz`
(une par jour, 14 jours gardés, conteneur `lumia-sauvegarde`).

## Procédure (sur le VPS)

```bash
cd ~/projects/lumia
C="docker compose -f docker-compose.prod.yml"

# 1. Couper l'appli (plus aucune écriture)
$C stop app

# 2. Garder une copie de l'état actuel, même abîmé
$C exec -T db pg_dump -U lumia_app -d lumia --no-owner | gzip > sauvegardes/avant-restauration-$(date +%F-%H%M).sql.gz

# 3. Vider le schéma (sous le compte de l'appli, propriétaire de la base)
$C exec -T db psql -U lumia_app -d lumia -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

# 4. Recharger la sauvegarde choisie, en une transaction
gunzip -c sauvegardes/lumia-AAAA-MM-JJ.sql.gz | $C exec -T db psql -U lumia_app -d lumia -v ON_ERROR_STOP=1 --single-transaction -q

# 5. Relancer l'appli
$C up -d app
```

## Vérification

```bash
curl -s https://lumia.issa.madayev.mds-nantes.fr/api/sante   # {"etat":"ok"}
$C exec -T db psql -U lumia_app -d lumia -tAc "SELECT count(*) FROM utilisateurs"
```

Les sessions de la sauvegarde sont reprises : les personnes restent connectées,
sauf celles dont la session a été créée après la sauvegarde.
