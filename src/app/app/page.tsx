"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Iso, IconeMicro, IconeClavier, Pose } from "@/ui/Marque";
import { Onglets } from "@/ui/Onglets";
import { Ecoute } from "@/ui/Ecoute";
import { AvisIA } from "@/ui/AvisIA";
import { ICONES, type NomIcone } from "@/ui/Icones";
import { ApercuBudget, ApercuCourses } from "@/ui/Courses";
import { ajouterJours, dateLongue, heureFr, jourCle, jourLong } from "@/lib/temps";

interface Ligne { id: string; titre: string; debut: string; fin: string; origine: string; fait: boolean }
interface Accueil {
  prenom: string; ia_lue: boolean; accueil_fait: boolean; attente: null | { id: string; titre: string };
  echeance: null | { titre: string; debut: string; etapes: null | { total: number; faites: number; prochaine: Ligne | null } };
  aujourdhui: Ligne[]; demain: Ligne[];
}

function dans(debut: string): string {
  const jours = Math.round((new Date(jourCle(new Date(debut))).getTime() - new Date(jourCle(new Date())).getTime()) / 86_400_000);
  if (jours <= 0) return "Aujourd'hui";
  if (jours === 1) return "Demain";
  return `Dans ${jours} jours`;
}

/** Les raccourcis façon Alan : une phrase de départ, que la personne complète avant d'envoyer. */
const RACCOURCIS: { icone: NomIcone; nom: string; phrase: string }[] = [
  { icone: "diner", nom: "Un dîner", phrase: "J'ai un dîner " },
  { icone: "avion", nom: "Un voyage", phrase: "Je pars en voyage " },
  { icone: "drapeau", nom: "Une course", phrase: "J'ai une course " },
  { icone: "gateau", nom: "Un anniversaire", phrase: "J'ai un anniversaire à préparer " },
  { icone: "carton", nom: "Un déménagement", phrase: "Je déménage " },
  { icone: "rdv", nom: "Un rendez-vous", phrase: "J'ai un rendez-vous " },
];

/** jour : le jour de la liste ; un moment commencé avant s'affiche « en cours » plutôt qu'à son heure de départ. */
const Liste = ({ titre, lignes, jour }: { titre: string; lignes: Ligne[]; jour: string }) => (
  <>
    <h2 className="titre-sec"><span>{titre}</span><span>{lignes.length ? `${lignes.length} moment${lignes.length > 1 ? "s" : ""}` : ""}</span></h2>
    {lignes.length ? (
      <div className="lst">
        {lignes.map((l) => (
          <Link className="lst-l" key={l.id} href={`/app/jour?d=${jour}`}>
            <span className={`tuile${l.origine === "lumia" ? "" : " rose"}`} aria-hidden="true">{l.origine === "lumia" ? ICONES.drapeau : ICONES.rdv}</span>
            <span className="tx"><b>{l.fait ? <s>{l.titre}</s> : l.titre}</b>
              <small className={l.origine === "lumia" ? "v" : undefined}>{jourCle(new Date(l.debut)) < jour ? (jour === jourCle(new Date()) ? "en cours" : "suite") : `${heureFr(new Date(l.debut))} à ${heureFr(new Date(l.fin))}`}{l.origine === "lumia" ? ", proposé par Lumia" : ""}</small></span>
            <span className="chev" aria-hidden="true">›</span>
          </Link>
        ))}
      </div>
    ) : <p className="vide-etat" style={{ padding: "4px 0" }}>Rien de prévu.</p>}
  </>
);

export default function AccueilPage() {
  const [d, setD] = useState<Accueil | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const router = useRouter();
  // La feuille d'écoute : à la voix, au clavier, ou ouverte par un raccourci avec sa phrase de départ.
  const [feuille, setFeuille] = useState<null | { mode: "voix" | "texte"; initial?: string }>(null);
  useEffect(() => {
    api<Accueil>("/api/accueil").then((r) => {
      // Première visite : on fait connaissance avant tout (le formulaire se passe en un appui).
      if (!r.accueil_fait) router.replace("/app/profil"); else setD(r);
    }).catch((e) => setProbleme(e.message));
  }, [router]);
  const cle = jourCle(new Date());
  const e = d?.echeance;
  /** Un titre entre guillemets, sans doubler ceux qu'il contient déjà. */
  const cite = (t: string) => (t.includes("«") ? t : `«\u00a0${t}\u00a0»`);
  /** « mardi » cette semaine, « mardi 8 décembre » plus loin : un jour seul se lirait comme le prochain. */
  const quand = (iso: string) => {
    const k = jourCle(new Date(iso));
    if (k === cle) return "aujourd'hui";
    if (k < cle) return "en cours";
    if (k === ajouterJours(cle, 1)) return "demain";
    const jour = jourLong(k).toLowerCase();
    return Date.parse(k) - Date.parse(cle) < 6 * 86_400_000 ? jour : `${jour} ${dateLongue(k)}`;
  };
  const resume = !d ? "" : e ? `${dans(e.debut) === "Aujourd'hui" ? "Votre échéance est aujourd'hui." : `Une échéance arrive ${quand(e.debut)}.`} ${d.aujourdhui.length <= 2 ? "Le reste de votre journée est calme." : ""}` : "Dites-moi ce qui vous attend, je prépare les étapes.";

  return (
    <>
      <main className="page">
        <div className="entete-app">
          <Iso />
          <Link className="avatar" href="/app/donnees" aria-label="Votre compte et vos données">{d?.prenom?.[0]?.toUpperCase() ?? ""}</Link>
        </div>
        {probleme ? <p className="erreur">{probleme}</p> : null}
        {!d ? (probleme ? null : <p className="vide-etat">Un instant…</p>) : (
          <>
            <h1 className="bonjour t">Bonjour, {d.prenom} !</h1>
            <p className="sous" style={{ marginTop: 0 }}>{jourLong(cle)} {dateLongue(cle)}. {resume}</p>
            <AvisIA dejaLu={d.ia_lue} />
            {/* Deux colonnes sur ordinateur (globals.css) : ce qu'on fait à gauche, la journée à droite. */}
            <div className="acc-grille"><div>
            {d.attente ? (
              <Link className="carte ech2" href={`/app/proposition/${d.attente.id}`} style={{ marginTop: 16 }}>
                <div className="tete">
                  <span className="vignette"><Pose n={2} /></span>
                  <span><span className="etiq">En attente de votre accord</span><span className="quoi" style={{ display: "block" }}>{d.attente.titre}</span><span className="lab">Voir la proposition, la poser ou l&apos;écarter.</span></span>
                </div>
              </Link>
            ) : null}
            <div className="carte" style={{ marginTop: 16 }}>
              {e ? (
                <Link className="ech2" href={`/app/jour?d=${jourCle(new Date(e.debut))}`}>
                  <div className="tete">
                    <span className="vignette"><Pose n={1} /></span>
                    <span style={{ minWidth: 0 }}>
                      <span className="lab">{dans(e.debut)}, {heureFr(new Date(e.debut))}</span>
                      <span className="quoi" style={{ display: "block" }}>{e.titre}</span>
                      {e.etapes ? <span className="etiq">{e.etapes.faites} étape{e.etapes.faites > 1 ? "s" : ""} faite{e.etapes.faites > 1 ? "s" : ""} sur {e.etapes.total}</span> : null}
                    </span>
                  </div>
                  {e.etapes ? (
                    <>
                      <div className="jauge2" aria-hidden="true">{Array.from({ length: e.etapes.total }, (_, i) => <i key={i} className={i < e.etapes!.faites ? "ok" : ""} />)}</div>
                      <p style={{ fontSize: 13, lineHeight: 1.4, color: "var(--gris)" }}>{e.etapes.prochaine ? `Prochaine : ${cite(e.etapes.prochaine.titre)}, ${quand(e.etapes.prochaine.debut) === "en cours" ? "en cours" : `${quand(e.etapes.prochaine.debut)} à ${heureFr(new Date(e.etapes.prochaine.debut))}`}.`
                        : e.etapes.faites >= e.etapes.total ? "Toutes les étapes sont faites." : "Plus d'étape à venir avant l'échéance."}</p>
                    </>
                  ) : null}
                </Link>
              ) : <p style={{ fontSize: 15, lineHeight: 1.45 }}>Dites ce qui vous attend. Lumia trouve les étapes et les place dans vos créneaux libres.</p>}
              <button className="btn plein gros" onClick={() => setFeuille({ mode: "voix" })}><IconeMicro /> Parler à Lumia</button>
              <button className="ou" onClick={() => setFeuille({ mode: "texte" })}><IconeClavier /> ou écrire</button>
            </div>
            <h2 className="titre-sec">Préparer quelque chose</h2>
            <div className="raccourcis">
              {RACCOURCIS.map((r) => <button key={r.nom} className="puce" onClick={() => setFeuille({ mode: "texte", initial: r.phrase })}>{ICONES[r.icone]}{r.nom}</button>)}
            </div>
            <ApercuCourses />
            <ApercuBudget />
            </div><div>
            <Liste titre="Aujourd'hui" lignes={d.aujourdhui} jour={cle} />
            <Liste titre="Demain" lignes={d.demain} jour={ajouterJours(cle, 1)} />
            <p style={{ textAlign: "center", margin: "14px 0 24px" }}><Link className="lien" href={`/app/jour?d=${cle}`}>Voir toute la journée</Link></p>
            </div></div>
          </>
        )}
      </main>
      <Onglets />
      {feuille ? <Ecoute mode={feuille.mode} initial={feuille.initial} fermer={() => setFeuille(null)} /> : null}
    </>
  );
}
