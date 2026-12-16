/**
 * Le rétro-planning : on part de l'échéance et on place chaque étape, de la
 * dernière à la première, dans le créneau libre le plus tardif qui convient.
 * Calcul déterministe côté serveur (cadrage V3, décision n° 1) : le modèle
 * propose les étapes et leurs durées, il ne choisit jamais les horaires.
 */
import { ajouterJours, depuisMural, jourCle } from "./temps";

export interface EtapeDemandee { titre: string; duree_min: number; delai_apres_min?: number }
export interface Occupation { debut: Date; fin: Date }
export interface EtapePlacee { titre: string; debut: string; fin: string; duree_min: number; place: boolean }

/** Heures où Lumia accepte de poser une étape (heure de Paris). */
export const PLAGE = { debut: 7 * 60, fin: 22 * 60 + 30 };
const MARGE_MIN = 5;
const AU_PLUS_TOT_MIN = 15; // jamais une étape qui commence dans moins d'un quart d'heure
/** Le calcul cherche jusqu'à 14 jours avant l'échéance. */
export const HORIZON_JOURS = 14;

const MIN = 60_000;
const arrondi5 = (d: Date) => new Date(Math.floor(d.getTime() / (5 * MIN)) * 5 * MIN);

const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Les nuits (hors plage) comptent comme occupées. */
function nuits(depuis: Date, jusqua: Date): Occupation[] {
  const r: Occupation[] = [];
  const premier = ajouterJours(jourCle(depuis), -1);
  for (let k = 0; k <= HORIZON_JOURS + 2; k++) {
    const cle = ajouterJours(premier, k);
    const soir = depuisMural(`${cle}T${hhmm(PLAGE.fin)}`);
    const matin = depuisMural(`${ajouterJours(cle, 1)}T${hhmm(PLAGE.debut)}`);
    if (soir && matin && matin > depuis && soir < jusqua) r.push({ debut: soir, fin: matin });
  }
  return r;
}

/** Les créneaux libres d'au moins `duree` ms entre `depuis` et `jusqua`, dans l'ordre. */
export function creneauxLibres(pris: Occupation[], depuis: Date, jusqua: Date, duree = 0): Occupation[] {
  const tries = pris.filter((o) => o.debut < jusqua && o.fin > depuis).sort((a, b) => a.debut.getTime() - b.debut.getTime());
  const libres: Occupation[] = [];
  let curseur = new Date(depuis);
  for (const o of tries) {
    if (o.debut > curseur && o.debut.getTime() - curseur.getTime() >= duree) libres.push({ debut: new Date(curseur), fin: new Date(o.debut) });
    if (o.fin > curseur) curseur = new Date(o.fin);
  }
  if (curseur < jusqua && jusqua.getTime() - curseur.getTime() >= duree) libres.push({ debut: new Date(curseur), fin: new Date(jusqua) });
  return libres;
}

/**
 * Place les étapes avant `echeance`. Une étape qui ne trouve pas de place est
 * rendue avec `place: false` : l'interface le dit, Lumia n'invente jamais un créneau.
 */
export function placerEtapes(etapes: EtapeDemandee[], echeance: Date, occupe: Occupation[], maintenant: Date): EtapePlacee[] {
  const auPlusTot = new Date(maintenant.getTime() + AU_PLUS_TOT_MIN * MIN);
  const debutRecherche = new Date(Math.max(auPlusTot.getTime(), echeance.getTime() - HORIZON_JOURS * 86_400_000));
  const pris: Occupation[] = [...occupe, ...nuits(debutRecherche, echeance)];
  const resultat: EtapePlacee[] = new Array(etapes.length);
  let borne = new Date(echeance.getTime() - MARGE_MIN * MIN);

  for (let i = etapes.length - 1; i >= 0; i--) {
    const e = etapes[i];
    const duree = Math.max(5, Math.min(8 * 60, Math.round(e.duree_min))) * MIN;
    const delai = Math.min(24 * 60, Math.max(0, e.delai_apres_min ?? 0));
    const finMax = arrondi5(new Date(borne.getTime() - delai * MIN));
    const libres = creneauxLibres(pris, debutRecherche, finMax, duree);
    const dernier = libres[libres.length - 1];
    if (!dernier) {
      resultat[i] = { titre: e.titre, debut: "", fin: "", duree_min: duree / MIN, place: false };
      continue;
    }
    const fin = arrondi5(dernier.fin);
    const debut = new Date(fin.getTime() - duree);
    if (debut < dernier.debut) { // l'arrondi a mangé la marge : on repart du début du créneau
      resultat[i] = { titre: e.titre, debut: dernier.debut.toISOString(), fin: new Date(dernier.debut.getTime() + duree).toISOString(), duree_min: duree / MIN, place: true };
    } else {
      resultat[i] = { titre: e.titre, debut: debut.toISOString(), fin: fin.toISOString(), duree_min: duree / MIN, place: true };
    }
    const p = resultat[i];
    pris.push({ debut: new Date(p.debut), fin: new Date(p.fin) });
    borne = new Date(new Date(p.debut).getTime() - MARGE_MIN * MIN);
  }
  return resultat;
}
