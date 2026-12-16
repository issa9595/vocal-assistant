/** Schéma de Lumia, idempotent : rejoué à chaque démarrage sans rien casser. */
export const SCHEMA = `
-- Schéma de Lumia. Idempotent : rejoué à chaque démarrage sans rien casser.
CREATE TABLE IF NOT EXISTS utilisateurs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL,
  prenom      text NOT NULL,
  mdp_hash    text NOT NULL,
  ia_lue      boolean NOT NULL DEFAULT false,
  cree        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS vu timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS utilisateurs_email ON utilisateurs (lower(email));

CREATE TABLE IF NOT EXISTS sessions (
  jeton_hash  text PRIMARY KEY,
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  expire      timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_utilisateur ON sessions (utilisateur);

CREATE TABLE IF NOT EXISTS reinitialisations (
  jeton_hash  text PRIMARY KEY,
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  expire      timestamptz NOT NULL
);

-- Une proposition de Lumia : rien n'est écrit dans l'agenda tant qu'elle n'est pas posée.
CREATE TABLE IF NOT EXISTS propositions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  genre       text NOT NULL CHECK (genre IN ('plan','ajout','deplacement','suppression')),
  titre       text NOT NULL,
  contenu     jsonb NOT NULL,
  statut      text NOT NULL DEFAULT 'proposee' CHECK (statut IN ('proposee','posee','annulee','abandonnee')),
  cree        timestamptz NOT NULL DEFAULT now(),
  posee       timestamptz
);
CREATE INDEX IF NOT EXISTS propositions_utilisateur ON propositions (utilisateur, cree DESC);

CREATE TABLE IF NOT EXISTS evenements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  titre       text NOT NULL,
  debut       timestamptz NOT NULL,
  fin         timestamptz NOT NULL,
  origine     text NOT NULL DEFAULT 'moi' CHECK (origine IN ('moi','lumia')),
  echeance    boolean NOT NULL DEFAULT false,
  fait        boolean NOT NULL DEFAULT false,
  proposition uuid REFERENCES propositions(id) ON DELETE SET NULL,
  cree        timestamptz NOT NULL DEFAULT now(),
  CHECK (fin > debut)
);
CREATE INDEX IF NOT EXISTS evenements_utilisateur_debut ON evenements (utilisateur, debut);

-- La conversation, posée dans la journée à l'heure où elle a eu lieu.
CREATE TABLE IF NOT EXISTS messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  auteur      text NOT NULL CHECK (auteur IN ('moi','lumia')),
  texte       text NOT NULL,
  proposition uuid REFERENCES propositions(id) ON DELETE SET NULL,
  cree        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_utilisateur_cree ON messages (utilisateur, cree);

-- Ce que Lumia sait de la personne, appris en parlant ou par le formulaire d'accueil.
-- Une fiche n'est jamais écrasée : remplacée, elle garde sa date de fin (idée reprise de Graphiti).
CREATE TABLE IF NOT EXISTS fiches (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur   uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  genre         text NOT NULL CHECK (genre IN ('fait','preference','habitude','personne','contrainte')),
  texte         text NOT NULL,
  citation      text,
  sante         boolean NOT NULL DEFAULT false,
  statut        text NOT NULL DEFAULT 'active' CHECK (statut IN ('active','en_conflit','attente_accord','remplacee')),
  origine       text NOT NULL DEFAULT 'conversation' CHECK (origine IN ('conversation','accueil')),
  invalide_le   timestamptz,
  remplacee_par uuid REFERENCES fiches(id) ON DELETE SET NULL,
  cree          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fiches_utilisateur ON fiches (utilisateur, statut, cree);
-- Clé de doublon (cleFiche, memoire.ts) : la base refuse deux fois la même fiche, même si deux
-- messages ou deux envois du formulaire arrivent en même temps.
ALTER TABLE fiches ADD COLUMN IF NOT EXISTS cle text;
CREATE UNIQUE INDEX IF NOT EXISTS fiches_cle ON fiches (utilisateur, cle) WHERE statut IN ('active','attente_accord');
-- Le thème de la fiche (mémoire rangée, étape A) : le modèle reçoit les fiches rangées par thème, sous un
-- sommaire. Une fiche de santé est TOUJOURS du thème santé (elle suit l'accord, pas son sujet) :
-- le code le garantit (themeDe, gemini.ts, à l'écriture ET à la lecture), la vue aussi. Une fiche d'avant
-- reste « autre » (ou santé). Ici, que des CREATE et ALTER, sans bloc DO $$ (instructions(), db.ts).
ALTER TABLE fiches ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'autre'
  CHECK (theme IN ('famille','travail','sport','habitudes','projets','sante','autre'));
CREATE INDEX IF NOT EXISTS fiches_theme ON fiches (utilisateur, theme) WHERE statut = 'active';
-- Le sommaire : CALCULÉ, jamais stocké (rien d'inventé, rien de plus à oublier).
CREATE OR REPLACE VIEW v_sommaire AS
  SELECT utilisateur, CASE WHEN sante THEN 'sante' ELSE theme END AS theme, count(*)::int AS nb_fiches, max(cree) AS derniere
  FROM fiches WHERE statut = 'active' GROUP BY 1, 2;

-- Une contradiction qui attend la réponse de la personne : on demande, on n'écrase pas.
-- nouvelle = la fiche en conflit (un fait qui contredit), ou NULL quand c'est une DEMANDE qui heurte
-- une fiche (« un gâteau aux cacahuètes » contre « allergique aux cacahuètes »).
CREATE TABLE IF NOT EXISTS conflits (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  ancienne    uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  nouvelle    uuid REFERENCES fiches(id) ON DELETE CASCADE,
  demande     text,
  question    text NOT NULL,
  statut      text NOT NULL DEFAULT 'ouvert' CHECK (statut IN ('ouvert','resolu')),
  cree        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conflits_ouverts ON conflits (utilisateur) WHERE statut = 'ouvert';
-- La suppression d'une fiche cherche ses contradictions (cascade) : sans index, tout est parcouru.
CREATE INDEX IF NOT EXISTS conflits_ancienne ON conflits (ancienne);
CREATE INDEX IF NOT EXISTS conflits_nouvelle ON conflits (nouvelle);

-- Accord pour les informations de santé (RGPD art. 9) : NULL = jamais demandé.
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS accord_sante boolean;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS accord_sante_le timestamptz;
-- Le formulaire d'accueil a été rempli ou passé.
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS accueil_fait boolean NOT NULL DEFAULT false;
-- Depuis quand Lumia ne relit plus la conversation d'avant (après un oubli ou un retrait d'accord).
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS memoire_coupee timestamptz;
-- Compteur d'usage de l'assistant, par jour (minuit heure du Pacifique, comme le quota de Gemini).
-- Sans clé étrangère, exprès : effacer des messages ou son compte ne remet pas le compteur à zéro.
-- Gardé 3 jours.
CREATE TABLE IF NOT EXISTS usage_assistant (
  jour        date NOT NULL,
  utilisateur uuid NOT NULL,
  n           int  NOT NULL DEFAULT 0,
  PRIMARY KEY (jour, utilisateur)
);
-- Les messages où une fiche a été dite (par la personne) ou redite (par Lumia) : quand elle disparaît
-- (oubli, retrait d'accord, purge), ce sont eux qui partent avec elle, et eux seuls.
CREATE TABLE IF NOT EXISTS traces (
  fiche   uuid NOT NULL REFERENCES fiches(id) ON DELETE CASCADE,
  message uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  PRIMARY KEY (fiche, message)
);
CREATE INDEX IF NOT EXISTS traces_message ON traces (message);
-- Les réponses du formulaire d'accueil, pour le préremplir quand on y revient.
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS accueil_reponses jsonb;
-- Invitations : en mode « sur invitation » (src/lib/inscriptions.ts), un compte ne se crée qu'avec un
-- code à usage unique, créé par deploiement/inviter.sh. Seule l'empreinte du code est gardée. Le compte
-- supprimé emporte son invitation (cascade) ; une invitation jamais servie est effacée à son expiration
-- (purge horaire, src/instrumentation.ts).
CREATE TABLE IF NOT EXISTS invitations (
  code_hash   text PRIMARY KEY,
  note        text,
  cree        timestamptz NOT NULL DEFAULT now(),
  expire      timestamptz NOT NULL,
  utilise_par uuid REFERENCES utilisateurs(id) ON DELETE CASCADE,
  utilise_le  timestamptz
);
-- Parrainage : l'invitation créée par un membre depuis sa page Compte (3 au plus en cours ou servies,
-- src/server/invitations.ts). Le parrain qui supprime son compte ne supprime pas le compte de son filleul.
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS invite_par uuid REFERENCES utilisateurs(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS invitations_invite_par ON invitations (invite_par);
-- Notifications : un abonnement par appareil (navigateur ou appli installée), supprimé avec le compte.
-- endpoint, p256dh, auth : ce que le navigateur donne pour recevoir des messages chiffrés.
CREATE TABLE IF NOT EXISTS abonnements_push (
  endpoint    text PRIMARY KEY,
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  p256dh      text NOT NULL,
  auth        text NOT NULL,
  cree        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS abonnements_push_utilisateur ON abonnements_push (utilisateur);
-- Le rappel 15 min avant un moment n'est envoyé qu'une fois (posé AVANT l'envoi).
ALTER TABLE evenements ADD COLUMN IF NOT EXISTS rappel_envoye timestamptz;
-- Liste de courses : un article par ligne, coché quand il est dans le panier.
CREATE TABLE IF NOT EXISTS courses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  texte       text NOT NULL,
  coche       boolean NOT NULL DEFAULT false,
  cree        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS courses_utilisateur ON courses (utilisateur, cree);
-- Trajets : le domicile (point de départ, jamais la position du téléphone) et le moyen de transport.
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS domicile text;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS domicile_lat double precision;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS domicile_lon double precision;
-- L'adresse telle que le service de cartes l'a comprise : montrée, pour voir si elle est trop vague.
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS domicile_trouve text;
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS transport text NOT NULL DEFAULT 'voiture';
-- Le lieu d'un moment et le trajet depuis le domicile (trajet_calcule : calcul tenté, même sans résultat).
ALTER TABLE evenements ADD COLUMN IF NOT EXISTS lieu text;
ALTER TABLE evenements ADD COLUMN IF NOT EXISTS lieu_lat double precision;
ALTER TABLE evenements ADD COLUMN IF NOT EXISTS lieu_lon double precision;
ALTER TABLE evenements ADD COLUMN IF NOT EXISTS trajet_min integer;
ALTER TABLE evenements ADD COLUMN IF NOT EXISTS trajet_calcule timestamptz;
-- Le rappel « partez maintenant » n'est envoyé qu'une fois (posé AVANT l'envoi).
ALTER TABLE evenements ADD COLUMN IF NOT EXISTS depart_envoye timestamptz;
-- Budget : les dépenses (en centimes, jamais de flottant) et le budget du mois civil.
CREATE TABLE IF NOT EXISTS depenses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  montant_cts integer NOT NULL CHECK (montant_cts > 0),
  categorie   text NOT NULL,
  libelle     text,
  jour        date NOT NULL,
  cree        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS depenses_utilisateur_jour ON depenses (utilisateur, jour);
ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS budget_mois_cts integer;
-- Connexions externes (#8) : une boîte mail par ligne, le mot de passe d'application CHIFFRÉ (AES-256-GCM,
-- clé hors base). accord_le : la date de l'accord explicite. Tout part avec le compte ou « Déconnecter ».
CREATE TABLE IF NOT EXISTS connexions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur     uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  source          text NOT NULL DEFAULT 'mail',
  adresse         text NOT NULL,
  hote            text NOT NULL,
  port            integer NOT NULL DEFAULT 993,
  secret_chiffre  text NOT NULL,
  accord_le       timestamptz NOT NULL,
  derniere_lecture timestamptz,
  erreur          text,
  cree            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (utilisateur, adresse)
);
-- Les mails lus : expéditeur, sujet et un extrait (pas le mail entier), gardés 30 jours pour la synthèse.
CREATE TABLE IF NOT EXISTS mails (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connexion   uuid NOT NULL REFERENCES connexions(id) ON DELETE CASCADE,
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  uid         bigint NOT NULL,
  recu        timestamptz NOT NULL,
  expediteur  text NOT NULL,
  sujet       text NOT NULL,
  extrait     text NOT NULL,
  UNIQUE (connexion, uid)
);
CREATE INDEX IF NOT EXISTS mails_utilisateur_recu ON mails (utilisateur, recu);
-- La synthèse de la semaine (semaine = le lundi, AAAA-MM-JJ), faite par Gemini à partir des extraits.
CREATE TABLE IF NOT EXISTS syntheses (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilisateur uuid NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
  semaine     date NOT NULL,
  contenu     jsonb NOT NULL,
  nb_mails    integer NOT NULL,
  cree        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS syntheses_utilisateur ON syntheses (utilisateur, cree);
`;
