/** Le formulaire d'accueil : ses réponses deviennent des fiches (aucun appel au modèle). */
import type { GenreFiche, Theme } from "./gemini";

export interface Reponses {
  passer?: boolean;
  horaires?: string; indisponible?: string; lever?: string; coucher?: string;
  proches?: string; contraintes?: string;
  sante_accord?: boolean; sante?: string;
}

/** Un champ du formulaire : du texte uniquement (un objet ou une liste envoyés à la main sont ignorés). */
const champ = (v: unknown, max = 200) => (typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, max);
const heure = (v: unknown) => { const s = champ(v, 5); return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s.replace(/^0/, "").replace(":", " h ").replace(/ h 00$/, " h") : ""; };

/**
 * Les réponses du formulaire, sans l'information de ces fiches (oubliée, ou corrigée en parlant) :
 * sinon le formulaire la reproposerait, et un renvoi tel quel la recréerait.
 */
export function sansFiches(r: Reponses, textes: string[]): Reponses {
  const x: Reponses = { ...r };
  for (const t of textes) {
    if (t.startsWith("Horaires de travail ou d'études : ")) x.horaires = "";
    else if (t.startsWith("N'est pas disponible : ")) x.indisponible = "";
    else if (t.startsWith("Contrainte fixe : ")) x.contraintes = "";
    else if (t.startsWith("Santé : ")) { x.sante = ""; x.sante_accord = false; }
    else if (/^Se lève vers|^se couche vers/i.test(t)) { x.lever = ""; x.coucher = ""; }
    else if (t.startsWith("Proche : ")) {
      // Comparés sans la casse : la base refuse « léa » en doublon de « Léa », l'oubli doit retirer les deux.
      const meme = (p: string) => champ(p, 120).toLowerCase();
      const nom = meme(t.slice("Proche : ".length));
      x.proches = (typeof x.proches === "string" ? x.proches : "").split(/[;\n]+/).map((p) => p.trim()).filter((p) => p && meme(p) !== nom).join("\n");
    }
  }
  return x;
}

/** Ce qu'on garde des réponses pour préremplir le formulaire (la santé seulement avec la case cochée). */
export function reponsesGardees(r: Reponses): Reponses {
  const t = (v: unknown, max: number) => champ(v, max);
  return { horaires: t(r.horaires, 200), indisponible: t(r.indisponible, 200), lever: t(r.lever, 5), coucher: t(r.coucher, 5),
    proches: typeof r.proches === "string" ? r.proches.slice(0, 400) : "", contraintes: t(r.contraintes, 200),
    sante_accord: r.sante_accord === true, sante: r.sante_accord === true ? t(r.sante, 200) : "" };
}

/** Les réponses du formulaire d'accueil, mises en fiches. Les champs vides ne créent rien. */
export function fichesDepuis(r: Reponses): { genre: GenreFiche; theme: Theme; texte: string; sante: boolean }[] {
  const f: { genre: GenreFiche; theme: Theme; texte: string; sante: boolean }[] = [];
  const h = champ(r.horaires); if (h) f.push({ genre: "habitude", theme: "travail", texte: `Horaires de travail ou d'études : ${h}`, sante: false });
  const i = champ(r.indisponible); if (i) f.push({ genre: "contrainte", theme: "habitudes", texte: `N'est pas disponible : ${i}`, sante: false });
  const l = heure(r.lever), c = heure(r.coucher);
  if (l || c) f.push({ genre: "habitude", theme: "habitudes", texte: [l && `Se lève vers ${l}`, c && `se couche vers ${c}`].filter(Boolean).join(" et "), sante: false });
  // Découper AVANT de nettoyer : champ() fond les retours à la ligne en espaces.
  for (const p of (typeof r.proches === "string" ? r.proches : "").slice(0, 400).split(/[;\n]+/).map((x) => champ(x, 120)).filter(Boolean).slice(0, 8)) f.push({ genre: "personne", theme: "famille", texte: `Proche : ${p}`, sante: false });
  const k = champ(r.contraintes); if (k) f.push({ genre: "contrainte", theme: "autre", texte: `Contrainte fixe : ${k}`, sante: false });
  const s = champ(r.sante); if (r.sante_accord === true && s) f.push({ genre: "contrainte", theme: "sante", texte: `Santé : ${s}`, sante: true });
  return f;
}
