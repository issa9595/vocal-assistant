"use client";
import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/ui/api";
import { Iso, Pose } from "@/ui/Marque";
import { Onglets } from "@/ui/Onglets";
import { dateLongue, dureeFr, heureFr, jourCle, jourCourt, jourLong, muralTexte } from "@/lib/temps";

interface Etape { titre: string; debut: string; fin: string; duree_min: number; place: boolean }
interface Creneau { debut: string; fin: string }
interface Prop {
  id: string; genre: "plan" | "ajout" | "deplacement" | "suppression"; titre: string; statut: string; message?: string | null;
  contenu: { alerte?: string; echeance?: { titre: string } & Creneau; etapes?: Etape[]; titre?: string; lieu?: string; debut?: string; fin?: string; ancien?: Creneau; nouveau?: Creneau; evenement?: { titre: string } & Creneau };
}

const jourDe = (iso: string) => jourCle(new Date(iso));
const etiquetteJour = (cle: string) => `${jourCourt(cle).replace(/^./, (c) => c.toUpperCase())} ${cle.slice(8).replace(/^0/, "")}`;

/** heure null : la personne est revenue à l'heure retenue, rien à envoyer. */
type Corriger = (i: number, heure: string | null) => Promise<string | null>;

/**
 * Une étape du plan. Une heure refusée revient à l'heure retenue, et la raison s'affiche sous l'étape.
 * Une heure acceptée change e.debut, donc la clé : la ligne repart de la nouvelle heure.
 */
function LigneEtape({ e, i, modifiable, corriger }: { e: Etape; i: number; modifiable: boolean; corriger: Corriger }) {
  const retenue = e.place ? muralTexte(new Date(e.debut)).slice(11, 16) : "";
  const [valeur, setValeur] = useState(retenue);
  const [refus, setRefus] = useState<string | null>(null);
  if (!e.place) return <div className="etape manque"><span>{e.titre}<small>{dureeFr(e.duree_min)} · aucun créneau libre trouvé</small></span></div>;
  const valider = async () => {
    if (valeur === retenue) { setRefus(null); corriger(i, null); return; }
    const raison = await corriger(i, valeur);
    setRefus(raison);
    if (raison) setValeur(retenue);
  };
  return (
    <div className="etape">
      <span>{e.titre}<small>{heureFr(new Date(e.debut))} · {dureeFr(e.duree_min)}</small>
        {refus ? <small className="erreur" role="alert">{refus}</small> : null}</span>
      {modifiable ? <input type="time" aria-label={`Heure de « ${e.titre} »`} value={valeur} onChange={(x) => setValeur(x.target.value)} onBlur={valider} /> : null}
    </div>
  );
}

function Plan({ p, modifiable, corriger }: { p: Prop; modifiable: boolean; corriger: Corriger }) {
  const k = p.contenu;
  const etapes = (k.etapes ?? []).map((e, i) => ({ e, i }));
  const jours = [...new Set([...etapes.filter(({ e }) => e.place).map(({ e }) => jourDe(e.debut)), jourDe(k.echeance!.debut)])].sort();
  const manquent = etapes.filter(({ e }) => !e.place);
  return (
    <>
      {jours.map((j) => (
        <div className="prop-jour" key={j}>
          <div className="j t">{etiquetteJour(j)}</div>
          <div className="pile">
            {etapes.filter(({ e }) => e.place && jourDe(e.debut) === j).map(({ e, i }) => <LigneEtape key={`${i}-${e.debut}`} e={e} i={i} modifiable={modifiable} corriger={corriger} />)}
            {jourDe(k.echeance!.debut) === j ? <div className="etape ech"><span>{k.echeance!.titre}<small>{heureFr(new Date(k.echeance!.debut))}</small></span></div> : null}
          </div>
        </div>
      ))}
      {manquent.length ? (
        <div className="prop-jour"><div className="j t">À placer</div><div className="pile">{manquent.map(({ e, i }) => <LigneEtape key={i} e={e} i={i} modifiable={false} corriger={corriger} />)}</div></div>
      ) : null}
    </>
  );
}

function Simple({ p }: { p: Prop }) {
  const k = p.contenu;
  const ligne = (titre: string, c: Creneau, classe = "etape") => <div className={classe}><span>{titre}<small>{dateLongue(jourDe(c.debut))} · {heureFr(new Date(c.debut))} à {heureFr(new Date(c.fin))}</small></span></div>;
  return (
    <div style={{ padding: "10px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
      {p.genre === "ajout" ? ligne(k.lieu ? `${k.titre}, ${k.lieu}` : k.titre!, { debut: k.debut!, fin: k.fin! }) : null}
      {p.genre === "deplacement" ? <>{ligne(`${k.titre} (avant)`, k.ancien!, "etape fixe")}{ligne(`${k.titre} (après)`, k.nouveau!)}</> : null}
      {p.genre === "suppression" ? ligne(`Retirer : ${k.evenement!.titre}`, k.evenement!, "etape manque") : null}
    </div>
  );
}

export default function PropositionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [p, setP] = useState<Prop | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  // Après un échec, le focus revient au bouton (ou au message s'il a disparu) APRÈS le rendu qui le réactive.
  const [refocus, setRefocus] = useState(0);
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!refocus) return;
    if (bouton.current && !bouton.current.disabled) bouton.current.focus(); else message.current?.focus();
  }, [refocus]);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => { api<Prop>(`/api/propositions/${id}`).then(setP).catch((e) => setProbleme(e.message)); }, [id]);

  // La dernière correction : « Poser » l'attend. Refusée, le premier clic ne pose pas (la personne
  // croirait avoir posé l'heure qu'elle vient de taper) et le dit ; un second clic pose les heures affichées.
  const enCours = useRef<Promise<string | null>>(Promise.resolve(null));
  const bouton = useRef<HTMLButtonElement>(null);
  /** Renvoie null si l'heure est retenue, sinon la raison du refus. */
  function corriger(i: number, heure: string | null): Promise<string | null> {
    setProbleme(null);
    if (heure === null) return (enCours.current = Promise.resolve(null));
    if (!p?.contenu.etapes?.[i] || !/^\d{2}:\d{2}$/.test(heure)) return (enCours.current = Promise.resolve("Indiquez une heure, par exemple 14:30."));
    const jour = jourDe(p.contenu.etapes[i].debut);
    return (enCours.current = api<Prop>(`/api/propositions/${id}`, { methode: "PATCH", corps: { index: i, debut: `${jour}T${heure}` } })
      .then((r) => { setP(r); return null; }, (e: Error) => e.message));
  }
  async function poser() {
    setEnvoi(true);
    const refus = await enCours.current;
    enCours.current = Promise.resolve(null);
    if (refus) { setProbleme("Une heure n'a pas été acceptée (voyez sous l'étape) : ce sont les heures affichées qui seront posées. Touchez à nouveau le bouton pour les poser."); setEnvoi(false); setRefocus((n) => n + 1); return; }
    try {
      await api(`/api/propositions/${id}/poser`, { corps: {} });
      const cle = p!.genre === "plan" ? jourDe(p!.contenu.echeance!.debut) : jourDe((p!.contenu.debut ?? p!.contenu.nouveau?.debut ?? p!.contenu.evenement?.debut)!);
      router.push(`/app/jour?d=${cle}&pose=${id}${p!.genre === "suppression" ? "&retrait=1" : ""}`);
    } catch (e) {
      setProbleme((e as Error).message); setEnvoi(false);
      // La proposition a pu changer d'état (écartée parce que le moment a disparu) : on la relit.
      // Relue, elle peut ne plus être ouverte : le focus est replacé une seconde fois, sur le message.
      api<Prop>(`/api/propositions/${id}`).then((r) => { setP(r); if (r.statut !== "proposee") setRefocus((n) => n + 1); }).catch(() => undefined);
      // Le bouton était désactivé pendant l'envoi : le focus lui revient.
      setRefocus((n) => n + 1);
    }
  }

  const ouverte = p?.statut === "proposee";
  const places = p?.contenu.etapes?.filter((e) => e.place).length ?? 0;
  const libelle = p?.genre === "plan" ? `Poser les ${places} étape${places > 1 ? "s" : ""}` : p?.genre === "suppression" ? "Retirer" : "Poser dans l'agenda";
  return (
    <>
      <header className="plan-tete">
        <Link className="retour" href="/app" aria-label="Retour à l'accueil">‹</Link>
        <div className="ill"><Pose n={2} /></div>
        <h1 className="t">{p?.genre === "plan" ? p.contenu.echeance!.titre : "À valider"}</h1>
        {p?.genre === "plan" ? <p className="quand">{jourLong(jourDe(p.contenu.echeance!.debut))} {dateLongue(jourDe(p.contenu.echeance!.debut))} à {heureFr(new Date(p.contenu.echeance!.debut))}</p> : <p className="quand">Proposition de Lumia</p>}
        {p?.genre === "plan" && p.contenu.etapes?.length ? (
          <>
            <p style={{ fontSize: 15, fontWeight: 500, marginTop: 16 }}>{places} étape{places > 1 ? "s" : ""} placée{places > 1 ? "s" : ""} sur {p.contenu.etapes.length}</p>
            <div className="jauge2" aria-hidden="true">{p.contenu.etapes.map((x, i) => <i key={i} className={x.place ? "ok" : "manque"} />)}</div>
          </>
        ) : null}
      </header>
      <main style={{ flex: 1, paddingBottom: 20 }}>
        {/* Proposition ouverte : l'erreur s'affiche au-dessus du bouton, là où la personne regarde. */}
        {probleme && !ouverte ? <p ref={message} tabIndex={-1} className="erreur" role="alert" style={{ margin: "12px 16px" }}>{probleme}</p> : null}
        {!p ? (probleme ? null : <p className="vide-etat" style={{ padding: 20 }}>Un instant…</p>) : (
          <>
            <div className="bulle-lumia"><Iso classe="iso" alt="" /><div className="bulle">
              {p.genre === "plan" ? <><b>{places} étape{places > 1 ? "s" : ""} dans vos créneaux libres.</b> Rien n&apos;est encore écrit dans votre agenda. Vous pouvez changer une heure avant de poser.</> : "Voici ce que je propose. Rien ne change tant que vous n'avez pas validé."}
              {/* La réponse de Lumia, sans l'alerte (montrée à part, en évidence). */}
              {p.message ? <span className="dit-lumia">{p.message}</span> : null}
            </div></div>
            {p.contenu.alerte && ouverte ? <p className="alerte" role="alert">{p.contenu.alerte}</p> : null}
            {p.genre === "plan" ? <Plan p={p} modifiable={!!ouverte} corriger={corriger} /> : <Simple p={p} />}
            {!ouverte ? <p className="info" style={{ margin: "14px 16px" }}>{p.statut === "posee" ? "Cette proposition est déjà dans votre agenda." : "Cette proposition n'est plus active."}</p> : null}
          </>
        )}
      </main>
      {ouverte ? (
        <div className="bas">{probleme ? <p className="erreur" role="alert" style={{ margin: "0 0 10px" }}>{probleme}</p> : null}<div className="duo">
          <Link className="btn vide" href="/app">Plus tard</Link>
          <button ref={bouton} className="btn plein" onClick={poser} disabled={envoi || (p.genre === "plan" && !places)}>{envoi ? "Un instant…" : libelle}</button>
        </div></div>
      ) : <Onglets />}
    </>
  );
}
