/**
 * Une proposition est ce que Lumia suggère. Elle n'écrit rien dans l'agenda
 * tant qu'elle n'est pas posée, et une proposition posée peut être annulée :
 * l'agenda revient exactement à l'état d'avant.
 */
import type { PoolClient } from "pg";
import { q, transaction } from "./db";
import { HORIZON_JOURS, placerEtapes, type EtapePlacee } from "@/lib/planif";
import { dateLongue, depuisMural, heureFr, jourCle } from "@/lib/temps";
import type { Intention } from "./gemini";

export type Genre = "plan" | "ajout" | "deplacement" | "suppression";
export interface Creneau { debut: string; fin: string }
export interface ContenuPlan { echeance: { titre: string; lieu?: string } & Creneau; etapes: EtapePlacee[] }
export interface ContenuAjout { titre: string; debut: string; fin: string; lieu?: string }
export interface ContenuDeplacement { evenement_id: string; titre: string; ancien: Creneau; nouveau: Creneau }
export interface ContenuSuppression { evenement: { id: string; titre: string; origine: string; echeance: boolean; fait: boolean; proposition: string | null; cree: string; lieu?: string | null } & Creneau }
export type Contenu = ContenuPlan | ContenuAjout | ContenuDeplacement | ContenuSuppression;

export interface Proposition { id: string; genre: Genre; titre: string; contenu: Contenu; statut: string; cree: string }
interface Evt { id: string; titre: string; debut: Date; fin: Date; origine: string; echeance: boolean; fait: boolean; proposition: string | null; cree: Date }

/** Erreur attendue : la route la traduit en 409, pas en erreur serveur. */
export class Conflit extends Error {
  /** definitif : la proposition ne pourra jamais être posée (le moment visé a disparu). */
  constructor(message: string, readonly definitif = false) { super(message); }
}

const MIN = 60_000;
const iso = (d: Date) => d.toISOString();

export async function agendaProche(u: string, depuis: Date, jours = 14): Promise<Evt[]> {
  return q<Evt>(
    `SELECT id, titre, debut, fin, origine, echeance, fait, proposition, cree FROM evenements
     WHERE utilisateur = $1 AND fin > $2 AND debut < $3 ORDER BY debut`,
    [u, depuis, new Date(depuis.getTime() + jours * 86_400_000)]);
}

/** Les rendez-vous déjà posés qui chevauchent [debut, fin[, à n'importe quelle date (sauf celui qu'on déplace). */
async function chevauchements(u: string, debut: Date, fin: Date, sauf?: string): Promise<{ titre: string; debut: Date; fin: Date }[]> {
  return q<{ titre: string; debut: Date; fin: Date }>(
    "SELECT titre, debut, fin FROM evenements WHERE utilisateur = $1 AND debut < $3 AND fin > $2 AND ($4::uuid IS NULL OR id <> $4) ORDER BY debut LIMIT 4",
    [u, debut, fin, sauf ?? null]);
}
/** « « Dentiste » de 17 h à 18 h », ou « « Vacances » du 16 novembre 8 h au 19 novembre 20 h » s'il déborde. */
const plage = (e: { titre: string; debut: Date; fin: Date }) => jourCle(e.debut) === jourCle(e.fin)
  ? `« ${e.titre} » de ${heureFr(e.debut)} à ${heureFr(e.fin)}`
  : `« ${e.titre} » du ${dateLongue(jourCle(e.debut))} ${heureFr(e.debut)} au ${dateLongue(jourCle(e.fin))} ${heureFr(e.fin)}`;
/** « Attention : vous avez déjà « Dentiste » de 17 h à 18 h à ce moment-là. » */
export function alerteChevauchement(gene: { titre: string; debut: Date; fin: Date }[]): string | undefined {
  if (!gene.length) return undefined;
  return `Attention : vous avez déjà ${gene.slice(0, 3).map(plage).join(", ")} à ce moment-là. Posez seulement si ${gene.length > 1 ? "tout tient" : "les deux tiennent"}, ou dites-moi où le mettre.`;
}

/**
 * L'alerte d'une proposition, recalculée MAINTENANT (le rendez-vous gêneur a pu être supprimé, un autre
 * ajouté depuis) : c'est elle que montre la page de proposition, juste avant de poser.
 */
export async function alerteActuelle(u: string, p: Proposition): Promise<string | undefined> {
  const c = p.contenu as Partial<ContenuAjout & ContenuDeplacement & ContenuPlan>;
  // Pour un plan, l'échéance ET ses étapes placées : une étape corrigée à la main peut tomber sur un rendez-vous.
  const fenetres = p.genre === "ajout" ? [{ debut: c.debut, fin: c.fin }]
    : p.genre === "deplacement" ? [c.nouveau]
    : p.genre === "plan" ? [c.echeance, ...(c.etapes ?? []).filter((e) => e.place)] : [];
  const gene = new Map<string, { titre: string; debut: Date; fin: Date }>();
  for (const f of fenetres) {
    if (!f?.debut || !f.fin) continue;
    for (const e of await chevauchements(u, new Date(f.debut), new Date(f.fin), p.genre === "deplacement" ? c.evenement_id : undefined))
      gene.set(`${e.titre}|${new Date(e.debut).toISOString()}`, e);
  }
  return alerteChevauchement([...gene.values()].sort((a, b) => +new Date(a.debut) - +new Date(b.debut)));
}

/**
 * Traduit l'intention du modèle en proposition vérifiée. Renvoie null si rien n'est à proposer, ou un
 * message d'impossibilité ; l'alerte signale un chevauchement avec un rendez-vous déjà posé.
 */
export async function construire(u: string, it: Intention, maintenant: Date): Promise<{ titre: string; genre: Genre; contenu: Contenu; alerte?: string } | { impossible: string } | null> {
  const agenda = () => agendaProche(u, new Date(maintenant.getTime() - 86_400_000), 15);
  switch (it.genre) {
    case "plan": {
      const debut = depuisMural(it.echeance.debut);
      if (!debut || debut <= maintenant) return { impossible: "Je n'ai pas compris quand a lieu l'échéance. Pouvez-vous me redonner le jour et l'heure ?" };
      const fin = new Date(debut.getTime() + Math.max(15, it.echeance.duree_min) * MIN);
      // L'agenda de la fenêtre où le calcul cherche (jusqu'à 14 jours avant l'échéance), pas celui des
      // 15 prochains jours : une échéance lointaine verrait sinon tout libre et poserait des étapes sur
      // des rendez-vous.
      const depuis = new Date(Math.max(maintenant.getTime(), debut.getTime() - (HORIZON_JOURS + 1) * 86_400_000));
      const occupe = await agendaProche(u, depuis, Math.ceil((debut.getTime() - depuis.getTime()) / 86_400_000) + 1);
      const etapes = placerEtapes(it.etapes, debut, occupe.map((e) => ({ debut: e.debut, fin: e.fin })), maintenant);
      return { genre: "plan", titre: it.echeance.titre, contenu: { echeance: { titre: it.echeance.titre, debut: iso(debut), fin: iso(fin), ...(it.echeance.lieu ? { lieu: it.echeance.lieu } : {}) }, etapes }, alerte: alerteChevauchement(await chevauchements(u, debut, fin)) };
    }
    case "ajout": {
      const debut = depuisMural(it.debut);
      if (!debut) return { impossible: "Je n'ai pas compris l'heure. Pouvez-vous la redonner ?" };
      const fin = new Date(debut.getTime() + Math.max(5, it.duree_min) * MIN);
      return { genre: "ajout", titre: it.titre, contenu: { titre: it.titre, debut: iso(debut), fin: iso(fin), ...(it.lieu ? { lieu: it.lieu } : {}) }, alerte: alerteChevauchement(await chevauchements(u, debut, fin)) };
    }
    case "deplacement": {
      const e = (await agenda()).find((x) => x.id === it.evenement_id);
      const debut = depuisMural(it.nouveau_debut);
      if (!e || !debut) return { impossible: "Je n'ai pas retrouvé cet évènement. Lequel voulez-vous déplacer ?" };
      const fin = new Date(debut.getTime() + (e.fin.getTime() - e.debut.getTime()));
      return { genre: "deplacement", titre: e.titre, contenu: { evenement_id: e.id, titre: e.titre, ancien: { debut: iso(e.debut), fin: iso(e.fin) }, nouveau: { debut: iso(debut), fin: iso(fin) } }, alerte: alerteChevauchement(await chevauchements(u, debut, fin, e.id)) };
    }
    case "suppression": {
      const e = (await agenda()).find((x) => x.id === it.evenement_id);
      if (!e) return { impossible: "Je n'ai pas retrouvé cet évènement. Lequel voulez-vous retirer ?" };
      return { genre: "suppression", titre: e.titre, contenu: { evenement: { id: e.id, titre: e.titre, origine: e.origine, echeance: e.echeance, fait: e.fait, proposition: e.proposition, cree: iso(e.cree), debut: iso(e.debut), fin: iso(e.fin) } } };
    }
    default:
      return null;
  }
}

/**
 * Enregistre la proposition (la précédente en attente est abandonnée) DANS la transaction de
 * l'appelant : avec la réponse de Lumia, tout est écrit ou rien (pas de proposition orpheline).
 */
export async function enregistrer(c: PoolClient, u: string, p: { titre: string; genre: Genre; contenu: Contenu; alerte?: string }): Promise<Proposition> {
  await c.query("UPDATE propositions SET statut = 'abandonnee' WHERE utilisateur = $1 AND statut = 'proposee'", [u]);
  const r = await c.query<Proposition>(
    "INSERT INTO propositions (utilisateur, genre, titre, contenu) VALUES ($1,$2,$3,$4) RETURNING id, genre, titre, contenu, statut, cree",
    [u, p.genre, p.titre.slice(0, 160), JSON.stringify(p.alerte ? { ...p.contenu, alerte: p.alerte } : p.contenu)]);
  return r.rows[0];
}

export async function lire(u: string, id: string): Promise<Proposition | null> {
  const r = await q<Proposition>("SELECT id, genre, titre, contenu, statut, cree FROM propositions WHERE id = $1 AND utilisateur = $2", [id, u]);
  return r[0] ?? null;
}

async function inserer(c: PoolClient, u: string, prop: string, titre: string, cr: Creneau, echeance = false, lieu: string | null = null) {
  await c.query("INSERT INTO evenements (utilisateur, titre, debut, fin, origine, echeance, proposition, lieu) VALUES ($1,$2,$3,$4,'lumia',$5,$6,$7)",
    [u, titre, cr.debut, cr.fin, echeance, prop, lieu]);
}

/**
 * Une proposition laissée « pour plus tard » dont le moment est passé ne se pose plus telle quelle.
 * definitif : le moment visé (échéance, ajout, nouvel horaire) est passé, elle est à refaire.
 * Sinon (une étape d'un plan dont l'échéance reste à venir) : l'heure de l'étape se corrige.
 */
export function perimee(p: Proposition, maintenant = new Date()): { message: string; definitif: boolean } | null {
  const passe = (iso: string) => new Date(iso) < maintenant;
  if (p.genre === "plan") {
    const k = p.contenu as ContenuPlan;
    if (passe(k.echeance.debut)) return { message: "Ce plan est dépassé : son échéance est passée. Redemandez-le à Lumia si besoin.", definitif: true };
    if (k.etapes.some((e) => e.place && passe(e.debut))) return { message: "Une étape de ce plan est à une heure déjà passée : changez son heure avant de poser.", definitif: false };
  } else if (p.genre === "ajout") {
    if (passe((p.contenu as ContenuAjout).debut)) return { message: "Ce moment est déjà passé : il n'est plus proposé.", definitif: true };
  } else if (p.genre === "deplacement") {
    if (passe((p.contenu as ContenuDeplacement).nouveau.debut)) return { message: "Le nouvel horaire est déjà passé : ce déplacement n'est plus proposé.", definitif: true };
  }
  return null;
}

export async function poser(u: string, p: Proposition): Promise<void> {
  const trop = perimee(p);
  if (trop) throw new Conflit(trop.message, trop.definitif);
  await transaction(async (c) => {
    const verrou = await c.query("UPDATE propositions SET statut = 'posee', posee = now() WHERE id = $1 AND utilisateur = $2 AND statut = 'proposee' RETURNING id", [p.id, u]);
    if (!verrou.rowCount) throw new Conflit("Cette proposition est déjà traitée.");
    if (p.genre === "plan") {
      const k = p.contenu as ContenuPlan;
      for (const e of k.etapes) if (e.place) await inserer(c, u, p.id, e.titre, e);
      await inserer(c, u, p.id, k.echeance.titre, k.echeance, true, k.echeance.lieu ?? null);
    } else if (p.genre === "ajout") {
      const k = p.contenu as ContenuAjout;
      await inserer(c, u, p.id, k.titre, k, false, k.lieu ?? null);
    } else if (p.genre === "deplacement") {
      // L'heure réelle au moment de poser (elle a pu changer depuis la proposition) : c'est elle
      // qu'« Annuler » remettra, pas celle vue par Lumia.
      const k = p.contenu as ContenuDeplacement;
      const r = await c.query<{ debut: Date; fin: Date }>(
        `UPDATE evenements e SET debut = $1, fin = $2, rappel_envoye = NULL, depart_envoye = NULL FROM (SELECT id, debut, fin FROM evenements WHERE id = $3 AND utilisateur = $4 FOR UPDATE) avant
         WHERE e.id = avant.id RETURNING avant.debut, avant.fin`, [k.nouveau.debut, k.nouveau.fin, k.evenement_id, u]);
      if (!r.rowCount) throw new Conflit("Ce moment n'existe plus dans votre agenda.", true);
      const ancien = { debut: iso(r.rows[0].debut), fin: iso(r.rows[0].fin) };
      await c.query("UPDATE propositions SET contenu = jsonb_set(contenu, '{ancien}', $1::jsonb) WHERE id = $2", [JSON.stringify(ancien), p.id]);
    } else {
      // L'évènement tel qu'il est au moment de poser (« fait », heure, lien au plan) : c'est lui qu'« Annuler » rend.
      const k = p.contenu as ContenuSuppression;
      const r = await c.query<{ id: string; titre: string; debut: Date; fin: Date; origine: string; echeance: boolean; fait: boolean; proposition: string | null; cree: Date; lieu: string | null }>(
        "DELETE FROM evenements WHERE id = $1 AND utilisateur = $2 RETURNING id, titre, debut, fin, origine, echeance, fait, proposition, cree, lieu", [k.evenement.id, u]);
      if (!r.rowCount) throw new Conflit("Ce moment n'existe plus dans votre agenda.", true);
      const e = r.rows[0];
      const evenement = { ...e, debut: iso(e.debut), fin: iso(e.fin), cree: iso(e.cree) };
      await c.query("UPDATE propositions SET contenu = jsonb_set(contenu, '{evenement}', $1::jsonb) WHERE id = $2", [JSON.stringify(evenement), p.id]);
    }
  });
}

export async function annuler(u: string, p: Proposition): Promise<void> {
  await transaction(async (c) => {
    // Le contenu relu sous le verrou : c'est lui qui porte l'état réel noté au moment de poser.
    const verrou = await c.query<{ contenu: Contenu }>("UPDATE propositions SET statut = 'annulee' WHERE id = $1 AND utilisateur = $2 AND statut = 'posee' RETURNING contenu", [p.id, u]);
    if (!verrou.rowCount) throw new Conflit("Il n'y a rien à annuler.");
    p = { ...p, contenu: verrou.rows[0].contenu };
    if (p.genre === "plan" || p.genre === "ajout") {
      await c.query("DELETE FROM evenements WHERE proposition = $1 AND utilisateur = $2", [p.id, u]);
    } else if (p.genre === "deplacement") {
      const k = p.contenu as ContenuDeplacement;
      await c.query("UPDATE evenements SET debut = $1, fin = $2, rappel_envoye = NULL, depart_envoye = NULL WHERE id = $3 AND utilisateur = $4", [k.ancien.debut, k.ancien.fin, k.evenement_id, u]);
    } else {
      const e = (p.contenu as ContenuSuppression).evenement;
      // Une étape d'un plan qu'on a annulé entre-temps revient seule, sans lien vers ce plan défait.
      const plan = e.proposition ? await c.query("SELECT 1 FROM propositions WHERE id = $1 AND statut = 'posee'", [e.proposition]) : null;
      await c.query("INSERT INTO evenements (id, utilisateur, titre, debut, fin, origine, echeance, fait, proposition, cree, lieu) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING",
        [e.id, u, e.titre, e.debut, e.fin, e.origine, e.echeance, e.fait, plan?.rowCount ? e.proposition : null, e.cree, e.lieu ?? null]);
    }
  });
}

/** Pourquoi cette heure ne tient pas pour cette étape, ou null si elle tient. */
export function refusEtape(k: ContenuPlan, index: number, debut: Date, maintenant = new Date()): string | null {
  const e = k.etapes[index];
  if (!e) return "Cette étape n'existe plus.";
  const fin = new Date(debut.getTime() + e.duree_min * MIN);
  if (debut < maintenant) return "Cette heure est déjà passée.";
  if (fin > new Date(k.echeance.debut)) return `Elle finirait après le début de « ${k.echeance.titre} » (${heureFr(new Date(k.echeance.debut))}).`;
  const autre = k.etapes.find((x, i) => i !== index && x.place && new Date(x.debut) < fin && new Date(x.fin) > debut);
  if (autre) return `Elle tomberait sur « ${autre.titre} ».`;
  return null;
}

/** Avant de poser, la personne peut corriger l'heure d'une étape : jamais dans le passé, ni par-dessus une autre étape. */
export function corrigerEtape(k: ContenuPlan, index: number, debut: Date, maintenant = new Date()): ContenuPlan | null {
  if (refusEtape(k, index, debut, maintenant)) return null;
  const e = k.etapes[index];
  const fin = new Date(debut.getTime() + e.duree_min * MIN);
  const etapes = k.etapes.map((x, i) => (i === index ? { ...x, debut: iso(debut), fin: iso(fin), place: true } : x));
  return { ...k, etapes };
}
