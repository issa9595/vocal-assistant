# Lumia

**Ce que fait Lumia** : on dit une échéance (« un dîner samedi à 20 h, rien n'est prêt »), Gemini en tire les étapes et leurs durées, un calcul côté serveur les place à rebours dans les créneaux libres, la personne voit le plan en pointillés, le pose ou l'annule. Rien ne s'écrit dans l'agenda sans son accord.

## Ce qui a changé depuis la version Supabase
- Supabase remplacé par une base Postgres et une connexion maison (scrypt, session en cookie HttpOnly).
- Le placement des étapes est un calcul déterministe (`src/lib/planif.ts`), plus une décision du modèle.
- Toute action passe par une **proposition** (`src/server/propositions.ts`) : poser, puis annuler en revenant exactement à l'état d'avant.
- Interface « fil du jour », mobile d'abord, dans la DA violette.
- Pages légales, annonce IA (article 50 de l'IA Act), export et suppression du compte.

## Lancer
```
npm ci
npm run db        # Postgres local pour le développement
npm test          # calcul du rétro-planning et dates
npm run test:db   # tests de la base
npm run build
```
Variables : voir `.env.example` (développement) et `deploiement/env.exemple` (production). Il faut un Postgres joignable par `DATABASE_URL`.

## Production (VPS Infomaniak)

| | |
|---|---|
| App | [lumia.issa.madayev.mds-nantes.fr](https://lumia.issa.madayev.mds-nantes.fr) |
| Grafana | [grafana.lumia.issa.madayev.mds-nantes.fr](https://grafana.lumia.issa.madayev.mds-nantes.fr) |
| Statut (Uptime Kuma) | [status.lumia.issa.madayev.mds-nantes.fr](https://status.lumia.issa.madayev.mds-nantes.fr) |
| Image Docker | [ghcr.io/issa9595/vocal-assistant](https://github.com/issa9595/vocal-assistant/pkgs/container/vocal-assistant) |
| CI/CD | [GitHub Actions](https://github.com/issa9595/vocal-assistant/actions) |

Chaque push sur `main` : lint + types + audit → tests unitaires et tests sur un Postgres jetable → image GHCR + scan Trivy → déploiement SSH (`deploiement/deployer.sh`) → vérification de `/api/sante`.

La stack (`docker-compose.prod.yml`) : l'appli, Postgres 17 (réseau interne, aucun port publié, compte `lumia_app` sans droits de superutilisateur), une sauvegarde quotidienne gardée 14 jours, Prometheus, Alertmanager (Discord), Grafana, cAdvisor, node-exporter, Uptime Kuma. Tout passe par Nginx Proxy Manager en HTTPS.

### Scripts du serveur (`deploiement/`)
- `env.exemple` : toutes les variables du `.env` de production, à copier en `~/projects/lumia/.env` (chmod 600).
- `deployer.sh` : mise en ligne (base d'abord, reprise de données si un export attend, puis le reste).
- `migrer.sh` : reprise d'un `pg_dump`, une seule fois, refusée si la base a déjà des tables.
- `inviter.sh "Prénom"` : un code d'invitation (les inscriptions sont sur invitation).

- `preparer-env.sh` : écrit le `.env` (reprend les valeurs existantes, génère les secrets manquants).

Bascule depuis la version Supabase, reprise de la base d'Antonin et retour arrière : `docs/runbooks/redeploiement-infomaniak.md`.

Exploitation : `docs/runbooks/` (service down, disque plein, secrets, restauration de la base), sécurité du VPS : `docs/deployment/vps-security.md`, décisions : `docs/adr/`.
