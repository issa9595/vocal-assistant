"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/ui/api";
import { Iso } from "@/ui/Marque";
import { Onglets } from "@/ui/Onglets";
import { ajouterJours, dateLongue, heureFr, jourCle, jourCourt, jourLong, muralTexte, versMural, dureeFr } from "@/lib/temps";

interface Evt { id: string; titre: string; debut: string; fin: string; origine: "moi" | "lumia"; echeance: boolean; fait: boolean; proposition: string | null; lieu: string | null; trajet_min: number | null; trajet_tente: boolean; etape: boolean }

/** L'itinéraire dans l'appli de cartes du téléphone : Plans sur iPhone, Google Maps ailleurs. */
const lienItineraire = (lieu: string) => /iPhone|iPad|Macintosh/.test(navigator.userAgent)
  ? `https://maps.apple.com/?daddr=${encodeURIComponent(lieu)}` : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(lieu)}`;
/** « Partir à 14 h 05 (18 min de trajet) » : début moins le trajet moins 5 min de marge (comme le rappel). */
const depart = (e: Evt) => e.trajet_min === null ? null : new Date(new Date(e.debut).getTime() - (e.trajet_min + 5) * 60_000);
interface Msg { id: string; auteur: "moi" | "lumia"; texte: string; cree: string }
interface Jour { jour: string; evenements: Evt[]; messages: Msg[]; jours: Record<string, { lumia: boolean; echeance: boolean }> }

const H0 = 7, H1 = 23, PX = 56; // une heure = 56 px
/**
 * La place d'un instant sur la frise, en heure MURALE de Paris : les jours de changement d'heure, le
 * temps écoulé depuis minuit décalerait tout d'une heure par rapport aux libellés.
 */
const y = (d: Date, cle: string) => {
  const k = jourCle(d);
  if (k < cle) return 0;
  const w = versMural(d);
  return Math.max(0, ((k > cle ? 24 : w.h + w.mn / 60) - H0) * PX);
};

function Semaine({ cle, marques }: { cle: string; marques: Jour["jours"] }) {
  const auj = jourCle(new Date());
  return (
    <nav className="semaine" aria-label="Choisir un jour">
      {[-3, -2, -1, 0, 1, 2, 3].map((k) => {
        const c = ajouterJours(cle, k);
        const classes = [c === cle ? "choisi" : "", c === auj ? "auj" : "", marques[c]?.echeance ? "ech" : ""].join(" ");
        return <Link key={c} href={`/app/jour?d=${c}`} className={classes} aria-current={c === cle ? "date" : undefined}>{jourCourt(c)}<b>{c.slice(8).replace(/^0/, "")}</b>{marques[c]?.lumia ? <span className="pt" /> : null}</Link>;
      })}
    </nav>
  );
}

const NOMS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const deuxC = (n: number) => String(n).padStart(2, "0");
const joursDuMois = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

/** Un jour choisi par trois menus : toujours une date réelle (le jour est ramené au dernier du mois si besoin). */
function ChoixJour({ libelle, valeur, onChange, focus = false, rev = 0 }: { libelle: string; valeur: string; onChange: (v: string) => void; focus?: boolean; rev?: number }) {
  const [a, m, j] = valeur.split("-").map(Number);
  // Le jour VOULU (31) est gardé quand on change de mois ou d'année : au clavier, taper « juil » passe par
  // « juin » (30 jours), et le 31 ne doit pas rester ramené au 30.
  // Il est lié à la valeur qu'il a produite : si la date change d'ailleurs (début déplacé), on repart du jour affiché.
  // « rev » change à chaque modification venue d'ailleurs : le jour voulu est alors oublié, même si la date
  // revient ensuite exactement à la valeur qu'il avait produite.
  const [voulu, setVoulu] = useState({ pour: valeur, j, rev });
  const jVoulu = voulu.pour === valeur && voulu.rev === rev ? voulu.j : j;
  const cetteAnnee = new Date().getFullYear();
  const annees = Array.from({ length: Math.max(cetteAnnee + 3, a) - Math.min(cetteAnnee - 1, a) + 1 }, (_, i) => Math.min(cetteAnnee - 1, a) + i);
  const poser = (aa: number, mm: number, jj: number) => {
    const v = `${aa}-${deuxC(mm)}-${deuxC(Math.min(jj, joursDuMois(aa, mm)))}`;
    setVoulu({ pour: v, j: jj, rev });
    onChange(v);
  };
  return (
    <fieldset className="champ choix-jour">
      <legend>{libelle}</legend>
      <div>
        <select aria-label={`${libelle} : jour`} value={j} autoFocus={focus} onChange={(x) => poser(a, m, Number(x.target.value))}>
          {Array.from({ length: joursDuMois(a, m) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
        <select aria-label={`${libelle} : mois`} value={m} onChange={(x) => poser(a, Number(x.target.value), jVoulu)}>
          {NOMS_MOIS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
        </select>
        <select aria-label={`${libelle} : année`} value={a} onChange={(x) => poser(Number(x.target.value), m, jVoulu)}>
          {annees.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>
    </fieldset>
  );
}

function Fiche({ e, fermer, recharger }: { e: Evt | "nouveau"; fermer: () => void; recharger: () => void; }) {
  const nouveau = e === "nouveau";
  const base = nouveau ? null : e;
  const cleJour = useSearchParams().get("d") ?? jourCle(new Date());
  const router = useRouter();
  const [titre, setTitre] = useState(base?.titre ?? "");
  const [lieu, setLieu] = useState(base?.lieu ?? "");
  // Jours choisis par menus (jour, mois, année) : toujours une date complète et réelle, sans valeur
  // intermédiaire de frappe (les champs de date du navigateur en envoyaient, ce qui perdait des chiffres).
  const [jour, setJourDebut] = useState(base ? jourCle(new Date(base.debut)) : cleJour);
  const [jourFin, setJourFin] = useState(base ? jourCle(new Date(base.fin)) : cleJour);
  // « Finit un autre jour » : une nuit ou un moment sur plusieurs jours, même créé à la main.
  const [autreJour, setAutreJour] = useState(!!base && jourCle(new Date(base.fin)) !== jourCle(new Date(base.debut)));
  // « Finit un autre jour » touché : le focus va sur le jour de fin qui apparaît (le bouton disparaît).
  const [focusFin, setFocusFin] = useState(false);
  const surPlusieursJours = autreJour || jourFin !== jour;
  /** Changer le début déplace le moment en bloc : la fin garde le même écart de jours. */
  const [revFin, setRevFin] = useState(0);
  const setJour = (j: string) => {
    setJourFin((f) => ajouterJours(j, Math.round((Date.parse(f) - Date.parse(jour)) / 86_400_000)));
    setRevFin((n) => n + 1);
    setJourDebut(j); setProbleme(null);
  };
  const [debut, setDebut] = useState(base ? muralTexte(new Date(base.debut)).slice(11) : "09:00");
  const [fin, setFin] = useState(base ? muralTexte(new Date(base.fin)).slice(11) : "10:00");
  const [probleme, setProbleme] = useState<string | null>(null);
  // Au clavier : le focus entre dans la fiche, Échap la ferme, et il revient au moment qui l'a ouverte.
  const feuille = useRef<HTMLDivElement>(null);
  // fermer change à chaque rendu du parent : on le lit par une référence, l'effet ne tourne qu'à l'ouverture.
  const fermerRef = useRef(fermer);
  // Un moment retiré disparaît après le rechargement : le focus ira alors sur « Ajouter un moment ».
  const retire = useRef(false);
  useEffect(() => { fermerRef.current = fermer; });
  useEffect(() => {
    const avant = document.activeElement as HTMLElement | null;
    // Un nouveau moment : on tape tout de suite. Un moment existant : on le consulte, sans faire monter
    // le clavier du téléphone ; le focus va sur la fiche elle-même.
    if (nouveau) feuille.current?.querySelector<HTMLElement>("input")?.focus();
    else feuille.current?.focus();
    const touche = (x: KeyboardEvent) => {
      if (x.key === "Escape") { x.preventDefault(); fermerRef.current(); return; }
      if (x.key !== "Tab" || !feuille.current) return;
      // Fiche modale : Tab tourne dans la fiche, jamais vers ce qui est caché derrière le voile.
      const f = [...feuille.current.querySelectorAll<HTMLElement>("button, input, [href]")].filter((n) => !n.hasAttribute("disabled"));
      if (!f.length) return;
      const premier = f[0], dernier = f[f.length - 1];
      const ici = document.activeElement;
      if (x.shiftKey && (ici === premier || ici === feuille.current)) { x.preventDefault(); dernier.focus(); }
      else if (!x.shiftKey && (ici === dernier || !feuille.current.contains(ici))) { x.preventDefault(); premier.focus(); }
    };
    document.addEventListener("keydown", touche);
    return () => {
      document.removeEventListener("keydown", touche);
      // Le moment a pu être retiré : le focus va alors sur « Ajouter un moment ».
      if (avant?.isConnected && !retire.current) avant.focus(); else document.querySelector<HTMLElement>(".ajout-moment")?.focus();
    };
  }, [nouveau]);
  async function agir(action: () => Promise<unknown>) {
    setProbleme(null);
    try { await action(); recharger(); fermer(); } catch (x) { setProbleme((x as Error).message); }
  }
  const modifie = !!base && (titre !== base.titre || lieu !== (base.lieu ?? "") || jour !== jourCle(new Date(base.debut)) || jourFin !== jourCle(new Date(base.fin))
    || debut !== muralTexte(new Date(base.debut)).slice(11) || fin !== muralTexte(new Date(base.fin)).slice(11));
  const corps = { titre, lieu, debut: `${jour}T${debut}`, fin: `${jourFin}T${fin}` };
  const part = base ? depart(base) : null;
  return (
    <>
      <div className="voile" onClick={fermer} aria-hidden="true" />
      <div className="feuille" ref={feuille} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="titre-fiche">
        <div className="poignee" />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 id="titre-fiche" className="t" style={{ fontSize: 22, minWidth: 0 }}>{nouveau ? "Ajouter un moment" : base!.titre}</h2>
          {nouveau ? null : <button className="lien" onClick={fermer} style={{ flexShrink: 0 }}>Fermer</button>}
        </div>
        <label className="champ"><span>Titre</span><input value={titre} onChange={(x) => { setTitre(x.target.value); setProbleme(null); }} maxLength={120} /></label>
        <label className="champ"><span>Lieu <small className="gris" style={{ fontWeight: 400 }}>(facultatif)</small></span><input value={lieu} onChange={(x) => { setLieu(x.target.value); setProbleme(null); }} maxLength={200} placeholder="Adresse ou nom du lieu" autoComplete="off" /></label>
        {base?.lieu && lieu === base.lieu ? (
          <p className="trajet">
            {part ? <span><b>Partir à {heureFr(part)}</b> · {base.trajet_min} min de trajet depuis chez vous</span>
              : base.trajet_tente ? <span>Trajet introuvable pour cette adresse : précisez la ville.</span> : null}
            <a className="lien" href={lienItineraire(base.lieu)} target="_blank" rel="noopener noreferrer">Itinéraire</a>
          </p>
        ) : null}
        <ChoixJour libelle={surPlusieursJours ? "Commence le" : "Jour"} valeur={jour} onChange={setJour} />
        {surPlusieursJours
          ? <ChoixJour libelle="Finit le" valeur={jourFin} focus={focusFin} rev={revFin} onChange={(j) => { setJourFin(j); setProbleme(null); }} />
          : <p style={{ margin: "8px 0 0" }}><button type="button" className="lien" onClick={() => { setAutreJour(true); setFocusFin(true); setJourFin(ajouterJours(jour, 1)); }}>Finit un autre jour</button></p>}
        <div className="duo" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label className="champ"><span>Début</span><input type="time" value={debut} onChange={(x) => { setDebut(x.target.value); setProbleme(null); }} /></label>
          <label className="champ"><span>Fin</span><input type="time" value={fin} onChange={(x) => { setFin(x.target.value); setProbleme(null); }} /></label>
        </div>
        {!nouveau && base!.etape ? (
          <label className="case"><input type="checkbox" checked={base!.fait} onChange={() => {
            // Cocher enregistre et ferme : des retouches non enregistrées seraient perdues sans un mot.
            if (modifie) { setProbleme("Enregistrez d'abord vos modifications, puis cochez l'étape."); return; }
            agir(() => api(`/api/evenements/${base!.id}`, { methode: "PATCH", corps: { fait: !base!.fait } }));
          }} /> <span>Étape faite</span></label>
        ) : null}
        {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
        <div className="duo" style={{ marginTop: 16 }}>
          {nouveau ? <button className="btn vide" onClick={fermer}>Fermer</button>
            : <button className="btn vide danger" onClick={() => { if (confirm("Retirer ce moment de votre agenda ?")) agir(async () => { await api(`/api/evenements/${base!.id}`, { methode: "DELETE" }); retire.current = true; }); }}>Retirer</button>}
          <button className="btn plein" onClick={() => {
            if (Date.parse(jourFin) < Date.parse(jour)) { setProbleme("Le jour de fin doit venir après le jour de début."); return; }
            const envoi = { ...corps, debut: `${jour}T${debut}`, fin: `${jourFin}T${fin}` };
            // Le moment quitte le jour affiché : son bouton va disparaître, le focus ira sur « Ajouter un moment ».
            const quitteLeJour = !nouveau && (jour > cleJour || jourFin < cleJour);
            agir(async () => {
              await (nouveau ? api("/api/evenements", { corps: envoi }) : api(`/api/evenements/${base!.id}`, { methode: "PATCH", corps: envoi }));
              if (quitteLeJour) retire.current = true; // seulement si l'enregistrement a réussi
              // Enregistré hors du jour affiché : on va sur son jour, sinon il disparaîtrait sans un mot.
              if (jour > cleJour || jourFin < cleJour) router.push(`/app/jour?d=${jour}`);
            });
          }}>Enregistrer</button>
        </div>
      </div>
    </>
  );
}

function Fil() {
  const params = useSearchParams();
  const router = useRouter();
  const cle = params.get("d") ?? jourCle(new Date());
  const pose = params.get("pose");
  const [donnees, setD] = useState<Jour | null>(null);
  // Changement de jour : la journée d'avant ne reste pas affichée sous le nouvel en-tête pendant le chargement.
  const d = donnees?.jour === cle ? donnees : null;
  const [fiche, setFiche] = useState<Evt | "nouveau" | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [maintenant, setMaintenant] = useState(() => new Date());
  const fil = useRef<HTMLDivElement>(null);
  // Seule la réponse de la DERNIÈRE demande compte : une réponse lente d'un autre jour est ignorée
  // (sinon l'agenda du vendredi s'afficherait sous « samedi »).
  const derniere = useRef(0);
  const charger = useCallback(() => {
    const n = ++derniere.current;
    api<Jour>(`/api/jour?d=${cle}`)
      .then((r) => { if (n === derniere.current) { setD(r); setProbleme(null); } })
      .catch((e) => { if (n === derniere.current) setProbleme(e.message); });
  }, [cle]);
  useEffect(charger, [charger]);
  // Ce qu'on vient de dire à Lumia (et sa réponse) apparaît sur la frise sans recharger la page.
  useEffect(() => { window.addEventListener("lumia:echange", charger); return () => window.removeEventListener("lumia:echange", charger); }, [charger]);
  useEffect(() => { const t = setInterval(() => setMaintenant(new Date()), 60_000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!d || !fil.current) return;
    const cible = cle === jourCle(new Date()) ? y(new Date(), cle) - 120 : (d.evenements[0] ? y(new Date(d.evenements[0].debut), cle) - 60 : 0);
    fil.current.scrollTop = Math.max(0, cible);
  }, [d, cle]);

  // Une bulle de conversation ne recouvre jamais un moment : on la descend sous celui qu'elle chevauche.
  useLayoutEffect(() => {
    const zone = fil.current;
    if (!zone) return;
    const blocs = [...zone.querySelectorAll<HTMLElement>(".ev")].map((e) => [e.offsetTop, e.offsetTop + e.offsetHeight]);
    let plancher = 0;
    for (const b of [...zone.querySelectorAll<HTMLElement>(".dit")]) {
      let top = Math.max(Number(b.dataset.top), plancher);
      for (let essai = 0; essai < 20; essai++) {
        const gene = blocs.find(([a, z]) => top < z && top + b.offsetHeight > a);
        if (!gene) break;
        top = gene[1] + 6;
      }
      b.style.top = `${top}px`;
      plancher = top + b.offsetHeight + 6;
    }
    // Des bulles repoussées sous les moments peuvent dépasser 23 h : la frise grandit avec elles,
    // sinon elles débordent sur « Ajouter un moment à la main » et le rendent incliquable.
    const frise = zone.querySelector<HTMLElement>(".fil");
    if (frise) frise.style.height = `${Math.max((H1 - H0) * PX + 24, plancher + 12)}px`;
  }, [d]);

  async function annuler() {
    try {
      await api(`/api/propositions/${pose}/annuler`, { corps: {} }); router.replace(`/app/jour?d=${cle}`); charger();
      // Le bouton du toast disparaît : le focus va sur « Ajouter un moment » plutôt que dans le vide.
      document.querySelector<HTMLElement>(".ajout-moment")?.focus();
    }
    catch (e) { setProbleme((e as Error).message); }
  }

  const colonnes = placerEnColonnes(d?.evenements ?? [], cle);
  const aujourdhui = cle === jourCle(new Date());
  const hauteur = (H1 - H0) * PX + 24;
  const w = versMural(maintenant);
  // Le trait « maintenant » seulement dans les heures affichées (pas collé en haut avant 7 h).
  const maintVisible = aujourdhui && w.h >= H0 && w.h < H1;
  return (
    <div className="ecran-jour">
      <header className="haut">
        <h1 className="grand t" style={{ fontSize: 26 }}>{jourLong(cle)} {dateLongue(cle)}</h1>
      </header>
      <Semaine cle={cle} marques={d?.jours ?? {}} />
      {pose ? <div className="toast" role="status"><span>{params.get("retrait") ? "Retiré de votre agenda" : "C’est dans votre agenda"}</span><button onClick={annuler}>Annuler</button></div> : null}
      {probleme ? <p className="erreur" role="alert" style={{ margin: "0 16px 10px" }}>{probleme}</p> : null}
      {/* Hors de la zone qui défile : toujours visible, quelle que soit l'heure où la journée s'ouvre. */}
      <p style={{ textAlign: "right", padding: "0 16px 6px" }}><button className="lien ajout-moment" onClick={() => setFiche("nouveau")}>Ajouter un moment à la main</button></p>
      <div className="defile" ref={fil}>
      <div className="fil" style={{ height: hauteur }}>
        <div className="rail" />
        {Array.from({ length: H1 - H0 + 1 }, (_, i) => (
          // Un libellé d'heure que l'étiquette « maintenant » recouvrirait s'efface (comparé en pixels).
          <div key={i} className="h" style={{ top: i * PX + 4, visibility: maintVisible && Math.abs(i * PX + 4 - (y(maintenant, cle) - 3)) < 18 ? "hidden" : undefined }}>{H0 + i} h</div>
        ))}
        {d?.evenements.map((e) => {
          const { top, h } = place(e, cle);
          const { col, n } = colonnes.get(e.id) ?? { col: 0, n: 1 };
          // Deux moments qui se chevauchent : côte à côte, chacun lisible et cliquable.
          const cote = n > 1 ? { left: `calc(70px + (100% - 86px) * ${col} / ${n})`, right: "auto", width: `calc((100% - 86px) / ${n}${col < n - 1 ? " - 4px" : ""})` } : {};
          const classe = e.echeance ? "echeance" : e.origine === "lumia" ? "lumia" : "moi";
          const duree = (new Date(e.fin).getTime() - new Date(e.debut).getTime()) / 60000;
          // Commencé un jour d'avant : le bloc dit « suite », pas l'heure de départ de la veille.
          const suite = jourCle(new Date(e.debut)) < cle;
          const finJour = jourCle(new Date(e.fin)) > cle ? "toute la journée" : `jusqu'à ${heureFr(new Date(e.fin))}`;
          const quand = suite ? `suite, ${finJour}` : `${heureFr(new Date(e.debut))} · ${dureeFr(duree)}`;
          return (
            <button key={e.id} className={`ev ${classe}${e.fait ? " fait" : ""}${n > 1 ? " serre" : ""}`} style={{ top, height: h, ...cote }} onClick={() => setFiche(e)} title={e.titre}
              aria-label={[...(suite ? [e.titre, `suite, ${finJour}`] : n > 1 ? [heureFr(new Date(e.debut)), e.titre, dureeFr(duree)] : [e.titre, heureFr(new Date(e.debut)), dureeFr(duree)]),
                ...(e.echeance ? ["échéance"] : []), ...(e.fait ? ["fait"] : []), ...(e.origine === "lumia" && !e.echeance ? ["proposé par Lumia"] : [])].join(", ")}>
              {n > 1
                // En colonne étroite : l'heure d'abord, puis le titre sur une ligne (coupé proprement).
                ? <><small>{suite ? "suite" : heureFr(new Date(e.debut))}</small><span className="titre-ev">{e.fait ? "✓ " : ""}{e.titre}</span></>
                : <><span className="titre-ev">{e.fait ? "✓ " : ""}{e.titre}</span><small>{quand}{e.origine === "lumia" && !e.echeance ? " · Lumia" : ""}</small></>}
            </button>
          );
        })}
        {d?.messages.map((m) => (
          <div key={m.id} className={`dit ${m.auteur}`} data-top={y(new Date(m.cree), cle) + 6} style={{ top: y(new Date(m.cree), cle) + 6 }}>
            {m.auteur === "lumia" ? <Iso classe="iso" alt="" /> : null}
            <div className="bulle">{m.texte}</div>
          </div>
        ))}
        {maintVisible ? <div className="maint" style={{ top: y(maintenant, cle) + 6 }}><span>{w.mn === 0 ? `${w.h} h` : `${w.h} h ${String(w.mn).padStart(2, "0")}`}</span></div> : null}
        {d && !d.evenements.length && !d.messages.length ? <p className="vide-etat" style={{ position: "absolute", left: 70, right: 16, top: 2 * PX }}>Rien ce jour-là. Dites à Lumia ce qui vous attend, ou ajoutez un moment (en haut).</p> : null}
      </div>
      </div>
      <Onglets />
      {fiche ? <Fiche e={fiche} fermer={() => setFiche(null)} recharger={charger} /> : null}
    </div>
  );
}

/** La place d'un moment sur la frise : haut et hauteur affichée (46 px au moins, pour rester lisible). */
function place(e: { debut: string | Date; fin: string | Date }, cle: string) {
  // Hauteur prise sur la frise du jour (un moment qui commence la veille ou finit le lendemain est coupé
  // au bord), pas sur sa durée réelle.
  const top = y(new Date(e.debut), cle) + 6;
  const h = Math.max(y(new Date(e.fin), cle) + 6 - top - 4, 46);
  return { top, h };
}

/** Les moments qui se chevauchent À L'ÉCRAN sont rangés en colonnes : colonne de chacun, et nombre de colonnes de son groupe. */
function placerEnColonnes(evts: { id: string; debut: string | Date; fin: string | Date }[], cle: string) {
  const res = new Map<string, { col: number; n: number }>();
  const tries = evts.map((e) => ({ id: e.id, ...place(e, cle) })).sort((a, b) => a.top - b.top);
  let groupe: { id: string; col: number }[] = []; let finGroupe = -Infinity; let fins: number[] = [];
  const clore = () => { const n = Math.max(1, fins.length); for (const g of groupe) res.set(g.id, { col: g.col, n }); groupe = []; fins = []; };
  for (const e of tries) {
    if (e.top >= finGroupe) clore();
    let col = fins.findIndex((f) => f <= e.top);
    if (col < 0) { col = fins.length; fins.push(0); }
    fins[col] = e.top + e.h;
    groupe.push({ id: e.id, col });
    finGroupe = Math.max(finGroupe, e.top + e.h);
  }
  clore();
  return res;
}

export default function JourPage() {
  return <Suspense fallback={<p className="vide-etat" style={{ padding: 20 }}>Un instant…</p>}><Fil /></Suspense>;
}
