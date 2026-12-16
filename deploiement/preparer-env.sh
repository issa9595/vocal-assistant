#!/bin/bash
# Prépare le .env de production pour la version Postgres, sur le VPS, AVANT la première mise en ligne.
# - garde les valeurs déjà présentes (clé Gemini, domaine, identifiants Grafana : Grafana ne relit son mot
#   de passe qu'à sa toute première initialisation, il ne faut donc pas le changer) ;
# - génère les secrets manquants (base, clé des boîtes mail, clés VAPID des rappels) ;
# - garde une copie de l'ancien .env en .env.avant-migration (retour arrière).
# Rejouable : une valeur déjà remplie n'est jamais changée. Aucun secret n'est affiché.
#   bash deploiement/preparer-env.sh [dossier du projet]     (par défaut : le dossier parent du script)
set -euo pipefail
ICI="$(cd "$(dirname "$0")" && pwd)"
CIBLE="$(cd "${1:-$ICI/..}" && pwd)"
ENV="$CIBLE/.env"
umask 077

if [ -f "$ENV" ] && [ ! -f "$CIBLE/.env.avant-migration" ]; then cp "$ENV" "$CIBLE/.env.avant-migration"; chmod 600 "$CIBLE/.env.avant-migration"; fi
ancienne() { [ -f "$ENV" ] && sed -n "s/^$1=//p" "$ENV" | tail -1 || true; }
b64url() { base64 | tr '+/' '-_' | tr -d '=\n'; }

# Une paire VAPID (P-256) : clé privée brute de 32 octets, clé publique non compressée de 65 octets.
CLE="$(mktemp)"; trap 'rm -f "$CLE"' EXIT
openssl ecparam -name prime256v1 -genkey -noout -out "$CLE"
genere() {
  case "$1" in
    POSTGRES_PASSWORD|LUMIA_APP_PASSWORD) openssl rand -hex 32 ;;
    LUMIA_CLE_CONNEXIONS) openssl rand -base64 32 ;;
    # SEC1 en DER : 30 77 02 01 01 04 20, puis les 32 octets de la clé privée.
    VAPID_PRIVATE_KEY) openssl ec -in "$CLE" -outform DER 2>/dev/null | tail -c +8 | head -c 32 | b64url ;;
    VAPID_PUBLIC_KEY) openssl ec -in "$CLE" -pubout -outform DER 2>/dev/null | tail -c 65 | b64url ;;
  esac
}

repris=(); generes=(); vides=()
SORTIE="$(mktemp)"
while IFS= read -r ligne || [ -n "$ligne" ]; do
  if [[ "$ligne" =~ ^([A-Z_]+)=(.*)$ ]]; then
    k="${BASH_REMATCH[1]}"; v="$(ancienne "$k")"
    if [ -n "$v" ]; then repris+=("$k")
    else v="$(genere "$k")"; if [ -n "$v" ]; then generes+=("$k"); else v="${BASH_REMATCH[2]}"; fi
    fi
    [ -n "$v" ] || vides+=("$k")
    printf '%s=%s\n' "$k" "$v"
  else
    printf '%s\n' "$ligne"
  fi
done < "$ICI/env.exemple" > "$SORTIE"
mv "$SORTIE" "$ENV"; chmod 600 "$ENV"

echo "[env] $ENV écrit (600). Ancien fichier : .env.avant-migration"
echo "[env] Repris : ${repris[*]:-aucun}"
echo "[env] Générés : ${generes[*]:-aucun}"
echo "[env] Encore vides : ${vides[*]:-aucun}"
for k in GEMINI_API_KEY GRAFANA_ADMIN_USER GRAFANA_ADMIN_PASSWORD; do
  [[ " ${vides[*]:-} " == *" $k "* ]] && echo "[env] ⚠️  $k est obligatoire : à remplir avant la mise en ligne." >&2
done
if [ -f "$CIBLE/deploiement/import/lumia-prod.sql" ]; then echo "[env] Export à importer : présent."; else echo "[env] Export à importer : absent (deploiement/import/lumia-prod.sql)."; fi
