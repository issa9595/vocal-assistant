# ADR 004 : Postgres auto-hébergé sur le VPS, à la place de Supabase

**Statut** : accepté · **Date** : 2026-12-16 · Remplace l'[ADR 002](002-supabase-manage-plutot-que-db-auto-hebergee.md)

## Contexte

La version de Lumia réécrite par Antonin (commit `e454383`) n'utilise plus
Supabase : base Postgres et connexion maison (scrypt, session en cookie
HttpOnly), schéma appliqué par l'appli (`src/server/schema.ts`). Il faut la
remettre sur le VPS Infomaniak sans rouvrir de surface d'attaque côté base,
et reprendre les données de sa base (`pg_dump` du 16/12/2026).

## Décision

Un conteneur **`postgres:17-alpine`** (`lumia-db`) dans `docker-compose.prod.yml` :

- réseau `lumia-internal` uniquement, **aucun port publié** ;
- l'appli se connecte avec `lumia_app`, propriétaire de la base sans droits
  de superutilisateur ; le superutilisateur `lumia` est refusé sur le réseau
  (`deploiement/initdb/01-compte-appli.sh`) ;
- sauvegarde quotidienne par le conteneur `lumia-sauvegarde`, 14 jours gardés ;
- reprise des données par `deploiement/migrer.sh` (une fois, refusée si la
  base a déjà des tables).

## Conséquences

+ La règle « DB en réseau interne uniquement » reste tenue, sans service tiers
+ Plus de clés `NEXT_PUBLIC_*` inlinées au build : l'image est la même quel que soit l'environnement
+ Les tests de base tournent en CI sur un Postgres jetable (job `test-db`)
- Sauvegardes, mises à jour de Postgres et restauration sont à notre charge
  (`docs/runbooks/restaurer-base.md`)
- Les sauvegardes sont sur le même VPS : une copie hors du serveur reste à
  prévoir pour survivre à la perte du VPS
- Les comptes de l'ancienne base Supabase ne sont pas repris
