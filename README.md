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
