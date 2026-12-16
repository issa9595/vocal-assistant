# Runbook : bascule de la version Supabase vers la version Postgres (Infomaniak)

Une seule fois. Avant : la prod tourne sur l'image `sha-fe95a6f` (Supabase).
Après : l'appli, sa base Postgres (`lumia-db`) et sa sauvegarde quotidienne,
avec les données de la base d'Antonin (export du 16/12/2026).
Coupure attendue : une à deux minutes, le temps de recréer `lumia-app`.

Hôte SSH : `MDS_DevSecOps` (`~/.ssh/config`), projet : `~/projects/lumia`.

## 1. Préparer le VPS (sans rien couper)

L'appli en place n'est pas touchée : elle a lu son `.env` à sa création.

```bash
# a. Le .env de la nouvelle version : reprend clé Gemini, domaine et identifiants
#    Grafana, génère les secrets, garde l'ancien en .env.avant-migration
ssh MDS_DevSecOps 'mkdir -p /tmp/lumia-prep'
scp deploiement/preparer-env.sh deploiement/env.exemple MDS_DevSecOps:/tmp/lumia-prep/
ssh MDS_DevSecOps 'bash /tmp/lumia-prep/preparer-env.sh ~/projects/lumia && rm -rf /tmp/lumia-prep'

# b. Les valeurs personnelles (affichées comme « Encore vides ») :
#    RESEND_API_KEY, COURRIEL_FROM, CONTACT_EMAIL, et GEMINI_API_KEY pour changer de clé
ssh -t MDS_DevSecOps 'nano ~/projects/lumia/.env'

# c. L'export à reprendre (données personnelles : jamais dans git)
unzip -p ~/Downloads/Lumia-export-bases.zip Lumia-export-bases/lumia-prod.sql \
  | ssh MDS_DevSecOps 'mkdir -p ~/projects/lumia/deploiement/import && chmod 700 ~/projects/lumia/deploiement/import && umask 077 && cat > ~/projects/lumia/deploiement/import/lumia-prod.sql'
```

Côté Resend : le domaine de `COURRIEL_FROM` doit être vérifié, sinon
« mot de passe oublié » n'envoie rien (le reste fonctionne).

## 2. Basculer

```bash
git push origin main
```

La CI enchaîne lint, tests, tests sur Postgres, image + Trivy, puis
`deploiement/deployer.sh` sur le VPS : nouvelles images → base démarrée →
**import de l'export** (renommé `.importe`) → appli recréée → Prometheus et
Alertmanager rechargés → vérification de `/api/sante`.

Suivre : `gh run watch` ou l'onglet Actions. Si la CI échoue avant le job
`deploy`, la prod n'a pas bougé.

## 3. Vérifier

```bash
curl -s https://lumia.issa.madayev.mds-nantes.fr/api/sante        # {"etat":"ok"}
ssh MDS_DevSecOps 'cd ~/projects/lumia && docker compose -f docker-compose.prod.yml ps && docker logs lumia-app --tail 30 && docker logs lumia-sauvegarde --tail 3'
ssh MDS_DevSecOps 'cd ~/projects/lumia && bash scripts/check-vps-security.sh'
```

- Se connecter avec un compte repris de la base d'Antonin (mêmes mots de passe).
- Créer un code : `ssh MDS_DevSecOps 'cd ~/projects/lumia && bash deploiement/inviter.sh "Essai"'`.
- Mentions légales et confidentialité : éditeur, hébergeur Infomaniak, Suisse.

## 4. Après la bascule

- **Uptime Kuma** (status.lumia…) : le monitor HTTP passe de `/api/health`
  (404 désormais) à `/api/sante`.
- **Nginx Proxy Manager**, host de l'appli, onglet Advanced : retirer la ligne
  `Content-Security-Policy` (elle cite Supabase ; l'appli pose la sienne).
- Une fois la prod vérifiée : supprimer `deploiement/import/lumia-prod.sql.importe`.
- Après une semaine sans retour arrière : supprimer `.env.avant-migration`,
  les variables GitHub `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  puis mettre en pause le projet Supabase.

## Retour arrière (vers la version Supabase)

Possible tant que le projet Supabase et `.env.avant-migration` existent.

```bash
ssh MDS_DevSecOps
cd ~/projects/lumia
C="docker compose -f docker-compose.prod.yml"
$C stop app sauvegarde
git reset -q --hard fe95a6f          # fichiers de l'ancienne version (reste sur main : la CI pourra refaire « git pull »)
cp .env.avant-migration .env
docker pull ghcr.io/issa9595/vocal-assistant:sha-fe95a6f
docker tag ghcr.io/issa9595/vocal-assistant:sha-fe95a6f ghcr.io/issa9595/vocal-assistant:latest
$C up -d --remove-orphans            # lumia-db et lumia-sauvegarde partent ; le volume lumia_db reste intact
curl -s https://lumia.issa.madayev.mds-nantes.fr/api/health
```

Puis, sur GitHub, annuler le commit de bascule (`git revert`), sinon le
prochain push redéploie la version Postgres. Pour retenter plus tard :
la base `lumia_db` a déjà ses tables, `migrer.sh` refusera donc un second
import (voulu) : la nouvelle version repart simplement sur cette base.
