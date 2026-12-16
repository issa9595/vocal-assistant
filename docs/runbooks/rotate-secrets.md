# Runbook : Rotation des secrets (tous les 90 jours ou après fuite)

## Secrets concernés

| Secret | Où il vit | Impact rotation |
|---|---|---|
| `GEMINI_API_KEY` | `.env` VPS + Google AI Studio | Assistant IA down pendant la bascule |
| `LUMIA_APP_PASSWORD` / `POSTGRES_PASSWORD` | `.env` VPS + rôles Postgres | Appli coupée quelques secondes |
| `RESEND_API_KEY` | `.env` VPS + Resend | « Mot de passe oublié » muet si invalide |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | `.env` VPS | Chaque appareil doit réactiver les rappels |
| `LUMIA_CLE_CONNEXIONS` | `.env` VPS | ⚠️ Ne pas tourner : les mots de passe de boîtes mail stockés deviennent illisibles |
| Clé SSH de déploiement | GitHub Secrets + `authorized_keys` VPS | CI deploy KO si désynchro |
| `GRAFANA_ADMIN_PASSWORD` | `.env` VPS | Session Grafana à rouvrir |
| Webhook Discord | `monitoring/alertmanager/discord_webhook` VPS | Alertes muettes si invalide |

## Procédure

### 1. GEMINI_API_KEY

```bash
# a. Générer une nouvelle clé sur https://aistudio.google.com/apikey
# b. Sur le VPS :
cd ~/projects/lumia && nano .env      # remplacer GEMINI_API_KEY
docker compose -f docker-compose.prod.yml up -d app
curl -s https://lumia.issa.madayev.mds-nantes.fr/api/sante
# c. Révoquer l'ancienne clé dans AI Studio SEULEMENT après vérification
```

### 2. Mots de passe de la base

Les variables du `.env` ne servent qu'au **premier** démarrage de la base :
ensuite, il faut changer le mot de passe dans Postgres ET dans le `.env`.

```bash
cd ~/projects/lumia
NOUVEAU=$(openssl rand -hex 32)
# a. Compte de l'appli (le superutilisateur lumia ne se connecte que dans le conteneur)
docker compose -f docker-compose.prod.yml exec -T db psql -U lumia -d lumia -v mdp="$NOUVEAU" <<'SQL'
ALTER ROLE lumia_app PASSWORD :'mdp';
SQL
# b. Reporter la valeur dans .env (LUMIA_APP_PASSWORD), puis recréer l'appli et la sauvegarde
nano .env
docker compose -f docker-compose.prod.yml up -d app sauvegarde
curl -s https://lumia.issa.madayev.mds-nantes.fr/api/sante
```

Même chose pour `POSTGRES_PASSWORD` avec `ALTER ROLE lumia PASSWORD …`.

### 2 bis. Clé LUMIA_CLE_CONNEXIONS

Ne pas la changer sans plan : elle chiffre les mots de passe d'application
des boîtes mail branchées. Après un changement, chaque personne doit
rebrancher ses boîtes (page Mails). En cas de fuite : changer la clé, puis
`DELETE FROM connexions;` (efface les boîtes et leurs extraits) et prévenir
les personnes concernées.

### 3. Clé SSH de déploiement CI

```bash
# a. Générer une paire dédiée CI (sur ta machine) :
ssh-keygen -t ed25519 -f lumia-deploy -C "github-actions-lumia"
# b. Ajouter lumia-deploy.pub dans ~/.ssh/authorized_keys du VPS
# c. Remplacer le GitHub Secret SSH_PRIVATE_KEY par le contenu de lumia-deploy
# d. Relancer un deploy pour valider, PUIS supprimer l'ancienne clé de authorized_keys
```

### 4. Webhook Discord

```bash
# a. Discord → Paramètres du salon → Intégrations → nouveau webhook
# b. Sur le VPS :
echo "https://discord.com/api/webhooks/NOUVEAU" > ~/projects/lumia/monitoring/alertmanager/discord_webhook
docker compose -f docker-compose.prod.yml restart alertmanager
# c. Tester : arrêter 2 min un exporter → alerte attendue
docker stop lumia-node-exporter && sleep 180 && docker start lumia-node-exporter
```

## Règle d'or

Toujours **créer le nouveau secret → basculer → vérifier → révoquer l'ancien**,
dans cet ordre. Jamais révoquer avant d'avoir vérifié.
