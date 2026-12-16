"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Pose } from "@/ui/Marque";
import { Onglets } from "@/ui/Onglets";
import { CATEGORIES, decalerMois, euros, moisDe, moisLong, NOMS_CATEGORIES, type Categorie } from "@/lib/budget";
import { dateLongue, jourCle } from "@/lib/temps";

interface Depense { id: string; montant_cts: number; categorie: Categorie; libelle: string | null; jour: string }
interface Mois { mois: string; budget: number | null; total: number; parCategorie: Record<Categorie, number>; depenses: Depense[] }

/** Le budget du mois civil : ce qui est dépensé face au budget, par catégorie, et chaque dépense (qui se retire d'un geste). */
export default function Budget() {
  const ceMois = moisDe(jourCle(new Date()));
  const [mois, setMois] = useState(ceMois);
  const [d, setD] = useState<Mois | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [montant, setMontant] = useState("");
  const [categorie, setCategorie] = useState<Categorie>("courses");
  const [libelle, setLibelle] = useState("");
  const [editBudget, setEditBudget] = useState<string | null>(null);
  const charger = useCallback(() => {
    api<Mois>(`/api/budget?mois=${mois}`).then(setD).catch((e) => setProbleme(e.message));
  }, [mois]);
  useEffect(charger, [charger]);
  const vue = d?.mois === mois ? d : null;

  async function ajouter(e: React.FormEvent) {
    e.preventDefault();
    setProbleme(null); setAnnonce(null);
    try {
      await api("/api/budget", { corps: { montant, categorie, libelle } });
      setAnnonce(`Noté : ${montant.replace(".", ",")} € (${NOMS_CATEGORIES[categorie].toLowerCase()}).`);
      setMontant(""); setLibelle(""); setMois(ceMois); charger();
    } catch (x) { setProbleme((x as Error).message); }
  }
  async function retirer(x: Depense) {
    setProbleme(null);
    setD((v) => v && { ...v, depenses: v.depenses.filter((y) => y.id !== x.id), total: v.total - x.montant_cts, parCategorie: { ...v.parCategorie, [x.categorie]: v.parCategorie[x.categorie] - x.montant_cts } });
    try { await api(`/api/budget/${x.id}`, { methode: "DELETE" }); setAnnonce(`Retiré : ${euros(x.montant_cts)}.`); }
    catch (er) { setProbleme((er as Error).message); charger(); }
  }
  async function enregistrerBudget(e: React.FormEvent) {
    e.preventDefault();
    setProbleme(null);
    try { await api("/api/budget", { methode: "PUT", corps: { budget: editBudget?.trim() ? editBudget : null } }); setEditBudget(null); charger(); }
    catch (x) { setProbleme((x as Error).message); }
  }

  const part = vue?.budget ? Math.min(100, Math.round((vue.total / vue.budget) * 100)) : 0;
  const depasse = !!vue?.budget && vue.total > vue.budget;
  const cats = vue ? CATEGORIES.filter((c) => vue.parCategorie[c] > 0).sort((a, b) => vue.parCategorie[b] - vue.parCategorie[a]) : [];
  const jours = vue ? [...new Set(vue.depenses.map((x) => x.jour))] : [];
  return (
    <>
      <main className="page" style={{ paddingBottom: 24 }}>
        <div style={{ textAlign: "center", paddingTop: 20 }}><span style={{ display: "inline-block", width: 64 }}><Pose n={4} /></span></div>
        <h1 className="t" style={{ fontSize: 26, textAlign: "center", marginTop: 8 }}>Budget</h1>
        <p className="sous" style={{ textAlign: "center" }}>Dites à Lumia « j&apos;ai dépensé 45 € de courses », ou notez ici.</p>

        <div className="mois-nav">
          <button className="lien" onClick={() => setMois(decalerMois(mois, -1))} aria-label="Mois précédent">‹</button>
          <h2 className="t" aria-live="polite">{moisLong(mois)}</h2>
          <button className="lien" onClick={() => setMois(decalerMois(mois, 1))} aria-label="Mois suivant" disabled={mois >= ceMois}>›</button>
        </div>

        {annonce ? <p className="info" role="status">{annonce}</p> : null}
        {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}

        {!vue ? (probleme ? null : <p className="vide-etat">Un instant…</p>) : (
          <div className="mem-grille">
            <div>
              <section className="carte bilan-budget">
                <p className="lab">Dépensé</p>
                <p className="t total">{euros(vue.total)}{vue.budget ? <small> sur {euros(vue.budget)}</small> : null}</p>
                {vue.budget ? (
                  <>
                    <div className={`jauge-budget${depasse ? " depasse" : ""}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={part} aria-label="Part du budget dépensée"><i style={{ width: `${part}%` }} /></div>
                    <p className={depasse ? "reste depasse" : "reste"}>{depasse ? `Budget dépassé de ${euros(vue.total - vue.budget)}` : `Il reste ${euros(vue.budget - vue.total)}`}</p>
                  </>
                ) : null}
                {editBudget === null ? (
                  <button className="lien" onClick={() => setEditBudget(vue.budget ? String(vue.budget / 100).replace(".", ",") : "")}>{vue.budget ? "Modifier le budget du mois" : "Fixer un budget par mois"}</button>
                ) : (
                  <form className="ligne-form" onSubmit={enregistrerBudget}>
                    <label className="vh" htmlFor="budget">Budget par mois, en euros</label>
                    <input id="budget" className="saisie" inputMode="decimal" value={editBudget} onChange={(x) => setEditBudget(x.target.value)} placeholder="800" autoFocus />
                    <button className="btn plein">OK</button>
                  </form>
                )}
              </section>

              {mois === ceMois ? (
                <form className="carte ajout-depense" onSubmit={ajouter} style={{ marginTop: 16 }}>
                  <h2 className="t" style={{ fontSize: 17, margin: 0 }}>Noter une dépense</h2>
                  <div className="ligne-form">
                    <label className="vh" htmlFor="montant">Montant en euros</label>
                    <input id="montant" className="saisie montant" inputMode="decimal" value={montant} onChange={(x) => setMontant(x.target.value)} placeholder="0,00 €" autoComplete="off" />
                    <label className="vh" htmlFor="categorie">Catégorie</label>
                    <select id="categorie" className="saisie" value={categorie} onChange={(x) => setCategorie(x.target.value as Categorie)}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{NOMS_CATEGORIES[c]}</option>)}
                    </select>
                  </div>
                  <label className="vh" htmlFor="libelle">Détail (facultatif)</label>
                  <input id="libelle" className="saisie" style={{ marginTop: 10 }} value={libelle} onChange={(x) => setLibelle(x.target.value)} placeholder="Détail (facultatif)" maxLength={80} autoComplete="off" />
                  <button className="btn plein" style={{ marginTop: 10, width: "100%" }} aria-disabled={!montant.trim()}>Noter</button>
                </form>
              ) : null}

              {cats.length ? (
                <section>
                  <h2 className="titre-sec">Par catégorie</h2>
                  <div className="lst">
                    {cats.map((c) => (
                      <div className="lst-l cat-budget" key={c}>
                        <span className="tx"><b>{NOMS_CATEGORIES[c]}</b><span className="barre" aria-hidden="true"><i style={{ width: `${Math.round((vue.parCategorie[c] / vue.total) * 100)}%` }} /></span></span>
                        <span className="somme">{euros(vue.parCategorie[c])}</span>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>

            <section>
              <h2 className="titre-sec">Dépenses ({vue.depenses.length})</h2>
              {!vue.depenses.length ? <p className="vide-etat">Aucune dépense en {moisLong(mois)}.</p> : jours.map((j) => (
                <div key={j} style={{ marginBottom: 12 }}>
                  <p className="jour-dep">{dateLongue(j)}</p>
                  <div className="lst">
                    {vue.depenses.filter((x) => x.jour === j).map((x) => (
                      <div className="lst-l article" key={x.id}>
                        <span className="tx"><b>{x.libelle ?? NOMS_CATEGORIES[x.categorie]}</b>{x.libelle ? <small>{NOMS_CATEGORIES[x.categorie]}</small> : null}</span>
                        <span className="somme">{euros(x.montant_cts)}</span>
                        <button className="retirer" onClick={() => retirer(x)} aria-label={`Retirer la dépense de ${euros(x.montant_cts)}`}>×</button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}
      </main>
      <Onglets />
    </>
  );
}
