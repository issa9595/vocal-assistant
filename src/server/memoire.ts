/**
 * La mémoire longue de Lumia : des fiches sur la personne, apprises en parlant.
 * Règles :
 *  - rien n'est écrasé en silence : une contradiction devient une question (table conflits), posée
 *    une à la fois, la plus ancienne d'abord ;
 *  - une fiche remplacée garde sa date de fin et son successeur (historique, idée de Graphiti) ;
 *  - une information de santé ne s'enregistre qu'avec l'accord exprès de la personne (RGPD art. 9) ;
 *    sans réponse, elle attend 24 h au plus (statut attente_accord) ; refusée, elle n'est pas gardée ;
 *  - « oublie » efface vraiment (DELETE), avec l'historique de la fiche ; « oublie tout » vide tout ;
 *    une information qui disparaît (oubli, refus ou retrait de l'accord santé) emporte les messages
 *    qui la contiennent, et Lumia ne relit plus la conversation d'avant (utilisateurs.memoire_coupee) :
 *    sinon le modèle la retrouverait dans l'historique et la renverrait chez Google ;
 *  - une fiche disparue entre la lecture et l'écriture (autre message, oubli) est ignorée, jamais
 *    une erreur ; les doublons sont refusés par la base (index unique), même en cas d'envois simultanés.
 */
import type { PoolClient } from "pg";
import { q, transaction } from "./db";
import { journal } from "./http";
import { normaliser } from "@/lib/quand";
import { sansFiches, type Reponses } from "./accueil";
import { themeDe, type GenreFiche, type Memoire, type ProfilIA, type Theme } from "./gemini";

/** Au-delà, plus rien de nouveau n'est retenu (« Ma mémoire est pleine »). */
export const FICHES_MAX_COMPTE = 400;
/** Toutes les fiches gardées sont montrées au modèle : une fiche invisible ne pourrait être ni oubliée
 *  en parlant, ni contredite (400 phrases courtes restent loin des limites du modèle). */
export const FICHES_MAX_PROMPT = FICHES_MAX_COMPTE;

export interface Fiche { id: string; genre: GenreFiche; theme: Theme; texte: string; sante: boolean }
export interface Profil { ia: ProfilIA; fiches: Fiche[]; conflit: { id: string; ancienne: string; nouvelle: string | null } | null }
/** Ce que la mémoire a réellement fait : la route en tire sa réponse, jamais un « c'est noté » de principe. */
/** fiches : celles dont il a été question dans ce message ; la réponse de Lumia, qui les redit, leur est liée. */
/**
 * santeEffacee : une information de santé vient d'être oubliée, refusée ou retirée dans ce tour.
 * effacees : les fiches effacées à la demande de CE message (oubli, « ne vaut plus ») : la route ne les
 * prend pas pour un effacement venu d'un autre onglet.
 */
export interface Effet { question: string | null; retenues: number; refuseesSante: number; plein: boolean; oubliees: number; tranche: boolean; accord: boolean | null; fiches: string[]; santeEffacee: boolean; effacees: string[] }

/** Clé de doublon : casse et espaces ignorés, tous les caractères gardés (Анна ≠ 王芳, 🏊 ≠ 🚴). */
export const cleFiche = (t: string) => t.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

export const QUESTION_ACCORD_SANTE =
  "C'est une information de santé : je ne la retiens qu'avec votre accord. Elle sera envoyée à Google (Gemini) avec vos demandes, le temps de les comprendre. Vous pourrez retirer votre accord à tout moment dans Vos données. Je la retiens ?";

/**
 * Verrou de la personne, pris EN PREMIER par toute écriture de sa mémoire (conversation, formulaire,
 * retrait d'accord, purge) : deux opérations simultanées passent l'une après l'autre, sans se croiser
 * (verrous croisés, fiche orpheline) ni décider sur un accord santé périmé. Renvoie l'accord à jour.
 */
export async function verrouPersonne(c: PoolClient, u: string): Promise<boolean | null> {
  return (await c.query<{ accord: boolean | null }>("SELECT accord_sante AS accord FROM utilisateurs WHERE id = $1 FOR NO KEY UPDATE", [u])).rows[0]?.accord ?? null;
}

/** Une information de santé sans réponse à la question d'accord n'attend pas plus de 24 h. */
export async function purgerAttente(u: string): Promise<number> {
  return transaction(async (c) => {
    await verrouPersonne(c, u);
    return supprimer(c, u, "statut = 'attente_accord' AND cree < now() - interval '24 hours'", []);
  });
}

/** La purge de 24 h pour tout le monde, y compris les personnes qui ne reviennent pas (toutes les heures, src/instrumentation.ts). */
export async function purgerAttenteTous(): Promise<number> {
  const qui = await q<{ u: string }>("SELECT DISTINCT utilisateur AS u FROM fiches WHERE statut = 'attente_accord' AND cree < now() - interval '24 hours'");
  let n = 0;
  // Une personne en erreur n'arrête pas la purge des suivantes.
  for (const { u } of qui) n += await purgerAttente(u).catch((e) => { console.error("[purge]", journal(e)); return 0; });
  return n;
}

export async function lireProfil(u: string): Promise<Profil> {
  await purgerAttente(u);
  const [fiches, conflits, comptes] = await Promise.all([
    q<Fiche>(`SELECT id, genre, theme, texte, sante FROM fiches WHERE utilisateur = $1 AND statut = 'active' ORDER BY cree DESC, id LIMIT ${FICHES_MAX_PROMPT}`, [u]),
    q<{ id: string; ancienne: string; nouvelle: string | null; question: string }>("SELECT id, ancienne, nouvelle, question FROM conflits WHERE utilisateur = $1 AND statut = 'ouvert' ORDER BY cree, id LIMIT 1", [u]),
    q<{ accord_sante: boolean | null; attente: number }>("SELECT accord_sante, (SELECT count(*)::int FROM fiches WHERE utilisateur = $1 AND statut = 'attente_accord') AS attente FROM utilisateurs WHERE id = $1", [u]),
  ]);
  const ordre = fiches.reverse(); // du plus ancien au plus récent, numérotées dans cet ordre
  const c = conflits[0] ?? null;
  return {
    fiches: ordre,
    conflit: c ? { id: c.id, ancienne: c.ancienne, nouvelle: c.nouvelle } : null,
    ia: {
      fiches: ordre.map((f) => ({ texte: f.texte, genre: f.genre, theme: themeDe(f.theme, f.sante), sante: f.sante })),
      conflit: c ? { question: c.question } : null,
      accordSante: comptes[0]?.accord_sante ?? null,
      attenteAccord: (comptes[0]?.attente ?? 0) > 0,
    },
  };
}

/**
 * Insère une fiche si elle n'existe pas déjà (gardée ou en attente). Renvoie son id, ou null si doublon.
 * Horodatée à l'instant (clock_timestamp) : les fiches d'un même message gardent leur ordre, donc
 * leur numéro dans le prompt.
 */
/** La fiche vivante (active ou en attente d'accord) qui a ce texte, à la casse et aux espaces près. */
async function ficheParCle(c: PoolClient, u: string, texte: string): Promise<string | null> {
  return (await c.query<{ id: string }>("SELECT id FROM fiches WHERE utilisateur = $1 AND cle = $2 AND statut IN ('active','attente_accord') LIMIT 1", [u, cleFiche(texte)])).rows[0]?.id ?? null;
}

export async function insererFiche(c: PoolClient, u: string, f: { genre: string; theme?: Theme; texte: string; citation?: string; sante: boolean; statut: string; origine?: string }): Promise<string | null> {
  const r = await c.query<{ id: string }>(
    `INSERT INTO fiches (utilisateur, genre, theme, texte, citation, sante, statut, origine, cle, cree) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,clock_timestamp())
     ON CONFLICT (utilisateur, cle) WHERE statut IN ('active','attente_accord') DO NOTHING RETURNING id`,
    [u, f.genre, themeDe(f.theme, f.sante), f.texte, f.citation ?? null, f.sante, f.statut, f.origine ?? "conversation", cleFiche(f.texte)]);
  return r.rows[0]?.id ?? null;
}

/**
 * Une fiche en conflit devient active, sauf si une fiche identique l'est déjà : elle est alors
 * retirée, et c'est la fiche identique qui compte. Renvoie l'id de la fiche active qui en résulte.
 */
async function activer(c: PoolClient, u: string, id: string): Promise<string | null> {
  const r = await c.query<{ id: string }>(
    `UPDATE fiches f SET statut = 'active' WHERE f.id = $1 AND f.utilisateur = $2 AND NOT EXISTS
       (SELECT 1 FROM fiches g WHERE g.utilisateur = $2 AND g.cle = f.cle AND g.statut IN ('active','attente_accord') AND g.id <> f.id) RETURNING id`, [id, u]);
  if (r.rows[0]) return r.rows[0].id;
  const jumelle = (await c.query<{ id: string }>(
    `SELECT g.id FROM fiches g JOIN fiches f ON f.cle = g.cle AND f.utilisateur = g.utilisateur
     WHERE f.id = $1 AND f.utilisateur = $2 AND g.id <> f.id AND g.statut IN ('active','attente_accord') LIMIT 1`, [id, u])).rows[0]?.id ?? null;
  // Ses messages restent liés au fait, par la jumelle qui le porte désormais.
  if (jumelle) await c.query("INSERT INTO traces (fiche, message) SELECT $2, message FROM traces WHERE fiche = $1 ON CONFLICT DO NOTHING", [id, jumelle]);
  await c.query("DELETE FROM fiches WHERE id = $1 AND utilisateur = $2 AND statut = 'en_conflit'", [id, u]);
  return jumelle;
}

/** Les mots d'un texte, sans ponctuation ni accents (« asthme: » et « Asthme » donnent « asthme »). */
const motsDe = (t: string) => normaliser(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Le message contient-il cette citation, mot pour mot (casse, accents et ponctuation ignorés) ? */
export function citeDans(message: string, citation: string | null): boolean {
  const cite = motsDe(citation ?? "").join(" ");
  return cite.length >= 4 && ` ${motsDe(message).join(" ")} `.includes(` ${cite} `);
}

/**
 * Relie des fiches au message où elles ont été dites (ou redites par Lumia) : ce sont ces messages,
 * et eux seuls, qui partiront avec elles. Plus de devinette par mots communs, qui effaçait à tort
 * (« léger » dans « déjeuner léger ») ou laissait passer (« mal au dos »).
 */
export async function lier(c: PoolClient, u: string, message: string | null | undefined, fiches: Iterable<string>): Promise<void> {
  const ids = [...new Set(fiches)];
  if (!message || !ids.length) return;
  await c.query(
    `INSERT INTO traces (fiche, message) SELECT f.id, m.id FROM fiches f, messages m
     WHERE f.utilisateur = $1 AND m.utilisateur = $1 AND m.id = $2 AND f.id = ANY($3::uuid[]) ON CONFLICT DO NOTHING`, [u, message, ids]);
}

/**
 * Les messages qui portent des fiches sur le point de disparaître : ceux qui leur sont liés, et le
 * message d'ORIGINE de chacune (utile pour une fiche créée avant les liens). Pas les autres messages qui
 * contiendraient la citation : « ma sœur » emporterait tout l'agenda familial.
 */
async function messagesDe(c: PoolClient, u: string, fiches: string[]): Promise<string[]> {
  const lies = (await c.query<{ message: string }>("SELECT DISTINCT t.message FROM traces t JOIN fiches f ON f.id = t.fiche WHERE f.utilisateur = $1 AND t.fiche = ANY($2::uuid[])", [u, fiches])).rows.map((r) => r.message);
  // Le message d'origine : le DERNIER message de la personne avant la fiche, et seulement s'il contient
  // la citation (sinon rien : un message plus ancien qui la contiendrait n'a pas de rapport). Dates
  // comparées en base, à la microseconde.
  const candidats = (await c.query<{ fiche: string; citation: string; id: string; texte: string }>(
    `SELECT DISTINCT ON (f.id) f.id AS fiche, f.citation, m.id, m.texte FROM fiches f
     JOIN messages m ON m.utilisateur = f.utilisateur AND m.auteur = 'moi' AND m.cree <= f.cree
     WHERE f.utilisateur = $1 AND f.id = ANY($2::uuid[]) AND f.citation IS NOT NULL ORDER BY f.id, m.cree DESC`, [u, fiches])).rows;
  const origines = candidats.filter((m) => citeDans(m.texte, m.citation)).map((m) => m.id);
  return [...new Set([...lies, ...origines])];
}

/** Efface des messages, et la conversation d'avant n'est plus relue par le modèle. */
async function effacerMessages(c: PoolClient, u: string, ids: string[]): Promise<void> {
  if (ids.length) await c.query("DELETE FROM messages WHERE utilisateur = $1 AND id = ANY($2::uuid[])", [u, ids]);
  await c.query("UPDATE utilisateurs SET memoire_coupee = clock_timestamp() WHERE id = $1", [u]);
}

/**
 * Supprime des fiches et leurs traces. Une fiche qui attendait la réponse à une contradiction sur
 * une fiche supprimée part avec elle (sinon elle resterait orpheline, invisible, impossible à oublier).
 * Renvoie le nombre de fiches demandées qui ont été supprimées.
 */
/** Ce qu'une suppression a réellement emporté (cascade comprise) : sert à décider si de la santé est partie. */
export interface Bilan { ids: string[]; sante: boolean }

/** Vrai si l'une de ces fiches est de santé. */
async function santeParmi(c: PoolClient, u: string, ids: string[]): Promise<boolean> {
  return !!(await c.query("SELECT 1 FROM fiches WHERE utilisateur = $1 AND id = ANY($2::uuid[]) AND sante", [u, ids])).rowCount;
}

export async function supprimer(c: PoolClient, u: string, ou: string, params: unknown[], traces = true, formulaire = traces, bilan?: Bilan): Promise<number> {
  const visees = (await c.query<{ id: string }>(`SELECT id FROM fiches WHERE utilisateur = $1 AND ${ou}`, [u, ...params])).rows.map((f) => f.id);
  if (!visees.length) return 0;
  // Partent avec elles : leurs anciennes versions (remplacée par → elles, en chaîne), et une fiche qui
  // attend la réponse à une contradiction OUVERTE sur elles. Pas une contradiction résolue : sa fiche
  // nouvelle a été confirmée par la personne et vit sa propre vie.
  const liees = (await c.query<{ id: string }>(
    `WITH RECURSIVE avant AS (
       SELECT id FROM fiches WHERE utilisateur = $1 AND remplacee_par = ANY($2::uuid[])
       UNION SELECT f.id FROM fiches f JOIN avant a ON f.remplacee_par = a.id WHERE f.utilisateur = $1)
     SELECT id FROM avant
     UNION SELECT nouvelle FROM conflits WHERE utilisateur = $1 AND statut = 'ouvert' AND ancienne = ANY($2::uuid[]) AND nouvelle IS NOT NULL`,
    [u, visees])).rows.map((f) => f.id);
  const toutes = [...visees, ...liees];
  const messages = traces ? await messagesDe(c, u, toutes) : [];
  const r = await c.query<{ id: string; texte: string; origine: string; sante: boolean }>(
    "DELETE FROM fiches WHERE utilisateur = $1 AND id = ANY($2::uuid[]) RETURNING id, texte, origine, sante", [u, toutes]);
  if (bilan) { bilan.ids.push(...r.rows.map((f) => f.id)); bilan.sante ||= r.rows.some((f) => f.sante); }
  if (traces) await effacerMessages(c, u, messages);
  if (formulaire) await retirerDuFormulaire(c, u, r.rows.filter((f) => f.origine === "accueil").map((f) => f.texte));
  return visees.length;
}

/** Retire des réponses gardées du formulaire d'accueil l'information de ces fiches. */
async function retirerDuFormulaire(c: PoolClient, u: string, textes: string[]): Promise<void> {
  if (!textes.length) return;
  const [ligne] = (await c.query<{ r: Reponses | null }>("SELECT accueil_reponses AS r FROM utilisateurs WHERE id = $1 FOR UPDATE", [u])).rows;
  if (ligne?.r) await c.query("UPDATE utilisateurs SET accueil_reponses = $2 WHERE id = $1", [u, JSON.stringify(sansFiches(ligne.r, textes))]);
}

/** Applique ce que le modèle a compris, et dit ce qui a réellement été fait. */
/** source : le message de la personne d'où vient cette mémoire ; il est lié aux fiches dont il parle. */
export async function appliquer(u: string, m: Memoire, p: Profil, source?: string): Promise<Effet> {
  const effet: Effet = { question: null, retenues: 0, refuseesSante: 0, plein: false, oubliees: 0, tranche: false, accord: null, fiches: [], santeEffacee: false, effacees: [] };
  let demanderAccord = false; let conflitsNouveaux = false; let santeRefusee = false;
  const touchees = new Set<string>();
  await transaction(async (c) => {
    const noter = async (...ids: (string | null | undefined)[]) => {
      const vrais = ids.filter((x): x is string => !!x);
      vrais.forEach((x) => touchees.add(x));
      await lier(c, u, source, vrais);
    };
    // 1. L'accord santé, d'abord : il décide du sort des fiches en attente ET de celles de ce message.
    // Relu sous verrou : il a pu être retiré pendant que le modèle réfléchissait.
    const accordActuel = await verrouPersonne(c, u);
    let accord = accordActuel;
    // La question a pu être posée par un autre onglet, ou déjà tranchée : on relit sous verrou.
    const attente = p.ia.attenteAccord || !!(await c.query("SELECT 1 FROM fiches WHERE utilisateur = $1 AND statut = 'attente_accord' LIMIT 1", [u])).rowCount;
    if (m.accord_sante !== null && attente) {
      accord = m.accord_sante; effet.accord = accord;
      await c.query("UPDATE utilisateurs SET accord_sante = $2, accord_sante_le = now() WHERE id = $1", [u, accord]);
      if (accord) {
        const activees = (await c.query<{ id: string }>("UPDATE fiches SET statut = 'active' WHERE utilisateur = $1 AND statut = 'attente_accord' RETURNING id", [u])).rows.map((r) => r.id);
        await noter(...activees);
      }
      // Non : TOUTE la santé part, pas seulement celle en attente (un « oui » d'un autre onglet a pu
      // l'activer juste avant ; la dernière réponse fait foi).
      else await supprimer(c, u, "sante", []);
    } else if (m.accord_sante === false && accordActuel === true) {
      // Retirer l'accord en parlant doit être aussi simple que de le donner (RGPD art. 7.3).
      accord = false; effet.accord = false;
      await c.query(SQL_RETRAIT, [u]);
      await supprimer(c, u, "sante", []);
    }

    // 2. « Oublie tout » : la mémoire entière, historique et contradictions compris (cascade).
    if (m.oublier_tout) {
      // La réponse qui suit peut redire n'importe quoi de ce qui vient d'être oublié : pas relue non plus.
      effet.santeEffacee = true;
      effet.oubliees = await supprimer(c, u, "true", []);
      await c.query("UPDATE utilisateurs SET memoire_coupee = clock_timestamp(), accueil_reponses = NULL WHERE id = $1", [u]);
      return;
    }

    // 3. La réponse à la contradiction en attente.
    // Verrou sur la contradiction : deux réponses simultanées ne la tranchent pas deux fois.
    const ouvert = m.trancher && p.conflit
      ? (await c.query("SELECT 1 FROM conflits WHERE id = $1 AND utilisateur = $2 AND statut = 'ouvert' FOR UPDATE", [p.conflit.id, u])).rowCount
      : 0;
    if (m.trancher && p.conflit && ouvert) {
      const { id, ancienne, nouvelle } = p.conflit;
      if (m.trancher === "nouveau" && !nouvelle) {
        // Une demande qui heurtait la fiche, et la fiche ne vaut plus : elle s'efface (pas de successeur),
        // et ne revient pas par le formulaire d'accueil. Les messages restent, sauf pour une fiche de santé :
        // ses messages partent avec elle (sinon un retrait d'accord plus tard ne les retrouverait plus).
        const bilan: Bilan = { ids: [], sante: false };
        await supprimer(c, u, "id = ANY($2::uuid[])", [[ancienne]], await santeParmi(c, u, [ancienne]), true, bilan);
        effet.effacees.push(...bilan.ids);
        if (bilan.sante) effet.santeEffacee = true;
      } else if (m.trancher === "nouveau") {
        const successeur = await activer(c, u, nouvelle!);
        await noter(successeur);
        const [avant] = (await c.query<{ texte: string; origine: string }>(
          "UPDATE fiches SET statut = 'remplacee', invalide_le = now(), remplacee_par = $3 WHERE id = $1 AND utilisateur = $2 RETURNING texte, origine", [ancienne, u, successeur])).rows;
        // Corrigée en parlant, la réponse du formulaire ne doit plus y être reproposée (ni recréée par un renvoi).
        if (avant?.origine === "accueil") await retirerDuFormulaire(c, u, [avant.texte]);
      } else if (m.trancher === "ancien" && nouvelle) {
        // Une santé écartée emporte ses messages (même raison que plus haut).
        if (await santeParmi(c, u, [nouvelle])) {
          const bilan: Bilan = { ids: [], sante: false };
          await supprimer(c, u, "id = ANY($2::uuid[])", [[nouvelle]], true, false, bilan);
          effet.effacees.push(...bilan.ids);
          effet.santeEffacee = true;
        } else await c.query("DELETE FROM fiches WHERE id = $1 AND utilisateur = $2", [nouvelle, u]);
      } else if (m.trancher === "les_deux" && nouvelle) {
        await activer(c, u, nouvelle);
      }
      await c.query("UPDATE conflits SET statut = 'resolu' WHERE id = $1 AND utilisateur = $2", [id, u]);
      effet.tranche = true;
    }

    // 4. Oublier : la fiche et les versions qu'elle avait remplacées.
    const aOublier = m.oublier.map((n) => p.fiches[n]?.id).filter((x): x is string => !!x);
    if (aOublier.length) {
      // Le message qui demande l'oubli la nomme : il part avec elle.
      await lier(c, u, source, aOublier);
      // Seules les fiches que CE tour a réellement supprimées (cascade comprise) comptent : une fiche déjà
      // effacée par un autre onglet reste une « disparition ailleurs » pour la route.
      const bilan: Bilan = { ids: [], sante: false };
      effet.oubliees = await supprimer(c, u, "id = ANY($2::uuid[])", [aOublier], true, true, bilan);
      effet.effacees.push(...bilan.ids);
      if (bilan.sante) effet.santeEffacee = true;
    }

    // 5. Les contradictions nouvelles : jamais d'écrasement, une question chacune, posées tour à tour.
    for (const k of m.contradictions) {
      const contre = p.fiches[k.fiche];
      // Un « nouveau » texte identique à la fiche n'est pas une contradiction (trancher « nouveau » la
      // remplacerait par elle-même et l'effacerait de ce que Lumia sait).
      if (!contre || (k.nature === "fait" && cleFiche(k.nouveau_texte) === cleFiche(contre.texte))) continue;
      // Un fait de santé passe par l'accord, même quand il contredit une fiche (RGPD art. 9) :
      // sans accord donné, il suit le chemin de toute information de santé et n'ouvre aucune question.
      const santeNouvelle = k.nature === "fait" && (k.sante === true || contre.sante);
      if (santeNouvelle && accord !== true) {
        if (accord === false) { effet.refuseesSante++; santeRefusee = true; continue; }
        const attente = await insererFiche(c, u, { genre: contre.genre, theme: "sante", texte: k.nouveau_texte, citation: k.citation, sante: true, statut: "attente_accord" });
        if (attente) demanderAccord = true;
        await noter(attente ?? await ficheParCle(c, u, k.nouveau_texte));
        continue;
      }
      // La fiche a pu disparaître depuis la lecture (oubliée à l'instant, autre message) : on l'ignore.
      const existe = (await c.query("SELECT 1 FROM fiches WHERE id = $1 AND utilisateur = $2 AND statut = 'active' FOR UPDATE", [contre.id, u])).rowCount;
      if (!existe) continue;
      await noter(contre.id);
      // Une fiche qui attend déjà la réponse à une contradiction n'en reçoit pas une seconde.
      if ((await c.query("SELECT 1 FROM conflits WHERE utilisateur = $1 AND ancienne = $2 AND statut = 'ouvert'", [u, contre.id])).rowCount) continue;
      let nouvelle: string | null = null;
      if (k.nature === "fait" && k.nouveau_texte) {
        const r = await c.query<{ id: string }>(
          "INSERT INTO fiches (utilisateur, genre, theme, texte, citation, sante, statut, cle, cree) VALUES ($1,$2,$3,$4,$5,$6,'en_conflit',$7,clock_timestamp()) RETURNING id",
          [u, contre.genre, themeDe(contre.theme, santeNouvelle), k.nouveau_texte, k.citation, santeNouvelle, cleFiche(k.nouveau_texte)]);
        nouvelle = r.rows[0].id;
        await noter(nouvelle);
      }
      // clock_timestamp() et non now() : now() est figé au début de la transaction, et deux
      // contradictions du même message seraient posées dans un ordre aléatoire.
      await c.query("INSERT INTO conflits (utilisateur, ancienne, nouvelle, demande, question, cree) VALUES ($1,$2,$3,$4,$5,clock_timestamp())",
        [u, contre.id, nouvelle, k.nature === "demande" ? k.nouveau_texte : null, k.question]);
      if (k.nature === "fait") conflitsNouveaux = true; // une demande a déjà sa question dans la réponse
    }

    // 6. Les faits nouveaux. Santé selon l'accord ; doublons refusés par la base.
    const [{ n }] = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM fiches WHERE utilisateur = $1 AND statut <> 'remplacee'", [u])).rows;
    let place = FICHES_MAX_COMPTE - n;
    for (const f of m.retenir) {
      if (f.sante && accord === false) { effet.refuseesSante++; santeRefusee = true; continue; }
      // Déjà sue : rien de neuf, mais ce message la redit, il lui est lié.
      const deja = await ficheParCle(c, u, f.texte);
      if (deja && f.sante && !(await santeParmi(c, u, [deja]))) {
        // Une santé qui reprend une fiche ordinaire : la fiche devient de santé, et passe par l'accord.
        const statut = accord === true ? "active" : "attente_accord";
        await c.query("UPDATE fiches SET sante = true, theme = 'sante', statut = $3 WHERE id = $1 AND utilisateur = $2", [deja, u, statut]);
        await noter(deja);
        if (statut === "attente_accord") demanderAccord = true;
        continue;
      }
      if (deja) { await noter(deja); continue; }
      if (place <= 0) { effet.plein = true; continue; }
      const statut = f.sante && accord !== true ? "attente_accord" : "active";
      const id = await insererFiche(c, u, { ...f, statut });
      if (id) {
        place--;
        await noter(id);
        if (statut === "attente_accord") demanderAccord = true; else effet.retenues++;
      }
    }

    // Une santé dite alors que l'accord est refusé : son message ne reste pas, et n'est plus relu
    // (sinon la personne qui a dit non serait moins protégée que celle qui n'a pas répondu).
    if (santeRefusee) await effacerMessages(c, u, source ? [source] : []);

    // 7. La prochaine question : la contradiction ouverte la plus ancienne, si l'on vient d'en
    //    ouvrir une ou d'en fermer une (sinon elle a déjà été posée et attend sa réponse).
    if (conflitsNouveaux || effet.tranche) {
      const r = await c.query<{ question: string; demande: string | null; ancienne: string; nouvelle: string | null }>("SELECT question, demande, ancienne, nouvelle FROM conflits WHERE utilisateur = $1 AND statut = 'ouvert' ORDER BY cree, id LIMIT 1", [u]);
      const prochaine = r.rows[0];
      // La question recopie la fiche : la réponse qui la pose lui est liée.
      if (prochaine) touchees.add(prochaine.ancienne).add(prochaine.nouvelle ?? prochaine.ancienne);
      // Une contradiction sur une demande vient d'être posée par la réponse elle-même.
      if (prochaine && !(prochaine.demande && m.contradictions.some((k) => k.question === prochaine.question))) effet.question = prochaine.question;
    }
  });
  if (demanderAccord) effet.question = [effet.question, QUESTION_ACCORD_SANTE].filter(Boolean).join(" ");
  effet.fiches = [...touchees];
  if (effet.refuseesSante || effet.accord === false) effet.santeEffacee = true;
  return effet;
}

/** Ce que Lumia répond quand le modèle n'a rien dit : ce qui a VRAIMENT été fait, rien de plus. */
export function accuserReception(e: Effet): string {
  if (e.oubliees) return "C'est oublié.";
  if (e.refuseesSante && !e.retenues) return "Comme vous me l'avez demandé, je ne retiens pas les informations de santé.";
  if (e.plein && !e.retenues) return "Ma mémoire est pleine : je n'ai rien retenu de nouveau. Dites-moi ce que je peux oublier.";
  if (e.retenues) return "C'est noté, je m'en souviendrai.";
  if (e.tranche || e.accord !== null) return "Merci, c'est noté.";
  return "";
}

/** Le retrait de l'accord efface aussi la réponse santé gardée par le formulaire d'accueil. */
const SQL_RETRAIT = `UPDATE utilisateurs SET accord_sante = false, accord_sante_le = now(),
  accueil_reponses = CASE WHEN accueil_reponses IS NULL THEN NULL ELSE accueil_reponses || '{"sante_accord": false, "sante": ""}'::jsonb END WHERE id = $1`;

/** Retirer l'accord santé : les informations de santé sont effacées, comme promis. */
export async function retirerAccordSante(u: string): Promise<number> {
  return transaction(async (c) => {
    await verrouPersonne(c, u);
    await c.query(SQL_RETRAIT, [u]);
    // Le compte annoncé : les informations de santé actuelles, pas leurs anciennes versions remplacées.
    const [{ n }] = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM fiches WHERE utilisateur = $1 AND sante AND statut <> 'remplacee'", [u])).rows;
    await supprimer(c, u, "sante", []);
    // Même sans fiche restante (une santé déjà tranchée), la conversation d'avant n'est plus relue.
    await effacerMessages(c, u, []);
    return n;
  });
}

/** Ce que Lumia sait de la personne, pour la page « Mémoire » : les fiches actuelles, et la santé en attente d'accord. */
export async function listerFiches(u: string) {
  return q<{ id: string; genre: GenreFiche; theme: Theme; texte: string; sante: boolean; statut: string; cree: Date }>(
    "SELECT id, genre, CASE WHEN sante THEN 'sante' ELSE theme END AS theme, texte, sante, statut, cree FROM fiches WHERE utilisateur = $1 AND statut IN ('active','attente_accord') ORDER BY 3, cree", [u]);
}

/**
 * Oublier une fiche depuis la page « Mémoire » : même chemin qu'un « oublie que… » dit à Lumia
 * (anciennes versions, contradiction ouverte, messages qui la citent, réponse du formulaire), et la
 * conversation d'avant n'est plus relue (effacerMessages pose memoire_coupee).
 */
export async function oublierFiche(u: string, id: string): Promise<number> {
  return transaction(async (c) => {
    await verrouPersonne(c, u);
    return supprimer(c, u, "id = $2 AND statut IN ('active','attente_accord')", [id]);
  });
}
