"use client";
import { dateLongue, jourCle } from "@/lib/temps";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Pose } from "@/ui/Marque";
import { Onglets } from "@/ui/Onglets";

interface Fiche { id: string; genre: "fait" | "preference" | "habitude" | "personne" | "contrainte"; theme: string; texte: string; sante: boolean; statut: string; cree: string }

/** Les thèmes de la mémoire rangée, dans l'ordre de la page (la santé à part, en bas, avec son accord). */
const SECTIONS: { theme: string; titre: string }[] = [
  { theme: "famille", titre: "Vos proches" },
  { theme: "travail", titre: "Travail et études" },
  { theme: "habitudes", titre: "Vos habitudes et votre rythme" },
  { theme: "sport", titre: "Sport" },
  { theme: "projets", titre: "Vos projets" },
  { theme: "autre", titre: "Autres choses que vous m'avez dites" },
];
/** « 1er janvier », « 3 décembre » (heure de Paris), comme partout dans l'app. */
const date = (iso: string) => dateLongue(jourCle(new Date(iso)));

/** Ce que Lumia sait de vous, façon « forfaits » d'Alan : un sommaire, puis une liste par thème ; chaque fiche s'oublie. */
export default function Memoire() {
  const [fiches, setFiches] = useState<Fiche[] | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState<string | null>(null);
  const charger = useCallback(() => { api<{ fiches: Fiche[] }>("/api/memoire").then((r) => setFiches(r.fiches)).catch((e) => setProbleme(e.message)); }, []);
  useEffect(charger, [charger]);
  const oublier = async (f: Fiche) => {
    if (!confirm(`Lumia oubliera « ${f.texte} », et les messages où vous l'avez dit. Continuer ?`)) return;
    setProbleme(null);
    try { await api(`/api/memoire/${f.id}`, { methode: "DELETE" }); setAnnonce(`Oublié : « ${f.texte} ».`); charger(); }
    catch (e) { setProbleme((e as Error).message); charger(); }
  };
  const ligne = (f: Fiche) => (
    <div className="lst-l" key={f.id}>
      <span className="tx"><b>{f.texte}</b><small className={f.statut === "attente_accord" ? "a" : undefined}>{f.statut === "attente_accord" ? "En attente de votre accord" : `Retenu le ${date(f.cree)}`}</small></span>
      <button className="lien" style={{ padding: "0 4px", flex: "none" }} onClick={() => oublier(f)} aria-label={`Oublier « ${f.texte} »`}>Oublier</button>
    </div>
  );
  const sante = fiches?.filter((f) => f.sante) ?? [];
  return (
    <>
      <main className="page" style={{ paddingBottom: 24 }}>
        <div style={{ textAlign: "center", paddingTop: 20 }}><span style={{ display: "inline-block", width: 64 }}><Pose n={1} /></span></div>
        <h1 className="t" style={{ fontSize: 26, textAlign: "center", marginTop: 8 }}>Ce que je sais de vous</h1>
        <p className="sous" style={{ textAlign: "center" }}>Je le retiens pour mieux vous comprendre. Tout s&apos;oublie d&apos;un geste, ou en me disant « oublie que… ».</p>
        {annonce ? <p className="info" role="status">{annonce}</p> : null}
        {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
        {!fiches ? (probleme ? null : <p className="vide-etat">Un instant…</p>) : !fiches.length ? (
          <p className="vide-etat" style={{ textAlign: "center" }}>Je ne sais encore rien de vous. Parlez-moi de vos horaires, de vos proches, ou remplissez <Link className="lien lien-texte" href="/app/profil">le formulaire d&apos;accueil</Link>.</p>
        ) : (
          <>
            <p className="sous" style={{ textAlign: "center", marginTop: -4 }}>
              {SECTIONS.map((s) => ({ ...s, n: fiches.filter((f) => !f.sante && f.theme === s.theme).length })).filter((s) => s.n).map((s) => `${s.titre} (${s.n})`).concat(sante.length ? [`Santé (${sante.length})`] : []).join(" · ")}
            </p>
            <div className="mem-grille">
            {SECTIONS.map((s) => {
              const liste = fiches.filter((f) => !f.sante && f.theme === s.theme);
              return liste.length ? <section key={s.titre}><h2 className="titre-sec">{s.titre}</h2><div className="lst">{liste.map(ligne)}</div></section> : null;
            })}
            {sante.length ? <section><h2 className="titre-sec"><span>Santé <span className="etiq rose" style={{ marginLeft: 6 }}>Avec votre accord</span></span></h2><div className="lst">{sante.map(ligne)}</div></section> : null}
            </div>
            <p style={{ textAlign: "center", marginTop: 18 }}><Link className="lien" href="/app/profil">Compléter le formulaire d&apos;accueil</Link></p>
          </>
        )}
      </main>
      <Onglets />
    </>
  );
}
