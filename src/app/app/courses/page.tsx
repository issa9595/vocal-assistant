"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/ui/api";
import { Pose } from "@/ui/Marque";
import { Onglets } from "@/ui/Onglets";
import type { Article } from "@/ui/Courses";

/** La liste de courses : on ajoute en écrivant ou en parlant à Lumia, on coche au magasin, on retire ce qui est acheté. */
export default function Courses() {
  const [articles, setArticles] = useState<Article[] | null>(null);
  const [texte, setTexte] = useState("");
  const [probleme, setProbleme] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const champ = useRef<HTMLInputElement>(null);
  const charger = useCallback(() => { api<{ articles: Article[] }>("/api/courses").then((r) => setArticles(r.articles)).catch((e) => setProbleme(e.message)); }, []);
  useEffect(charger, [charger]);

  async function ajouter(e: React.FormEvent) {
    e.preventDefault();
    if (!texte.trim() || envoi) return;
    setEnvoi(true); setProbleme(null); setAnnonce(null);
    try {
      const r = await api<{ ajoutes: string[]; articles: Article[] }>("/api/courses", { corps: { texte } });
      setArticles(r.articles); setTexte("");
      setAnnonce(r.ajoutes.length ? `Ajouté : ${r.ajoutes.join(", ")}.` : "C'est déjà sur la liste.");
      champ.current?.focus();
    } catch (er) { setProbleme((er as Error).message); }
    finally { setEnvoi(false); }
  }
  async function cocher(a: Article) {
    setProbleme(null);
    setArticles((l) => l?.map((x) => (x.id === a.id ? { ...x, coche: !a.coche } : x)) ?? l);
    try { await api(`/api/courses/${a.id}`, { methode: "PATCH", corps: { coche: !a.coche } }); }
    catch (er) { setProbleme((er as Error).message); charger(); }
  }
  async function retirer(a: Article) {
    setProbleme(null);
    setArticles((l) => l?.filter((x) => x.id !== a.id) ?? l);
    try { await api(`/api/courses/${a.id}`, { methode: "DELETE" }); setAnnonce(`Retiré : ${a.texte}.`); }
    catch (er) { setProbleme((er as Error).message); charger(); }
  }
  async function viderPanier() {
    setProbleme(null);
    try { const r = await api<{ retires: number; articles: Article[] }>("/api/courses", { methode: "DELETE" }); setArticles(r.articles); setAnnonce(`${r.retires} article${r.retires > 1 ? "s" : ""} retiré${r.retires > 1 ? "s" : ""} de la liste.`); }
    catch (er) { setProbleme((er as Error).message); }
  }

  const ligne = (a: Article) => (
    <div className={`lst-l article${a.coche ? " coche" : ""}`} key={a.id}>
      <button className="case" onClick={() => cocher(a)} role="checkbox" aria-checked={a.coche} aria-label={a.coche ? `Remettre « ${a.texte} » à acheter` : `Cocher « ${a.texte} »`}>
        {a.coche ? <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
      </button>
      <span className="tx"><b>{a.texte}</b></span>
      <button className="retirer" onClick={() => retirer(a)} aria-label={`Retirer « ${a.texte} » de la liste`}>×</button>
    </div>
  );
  const aAcheter = articles?.filter((a) => !a.coche) ?? [];
  const panier = articles?.filter((a) => a.coche) ?? [];
  return (
    <>
      <main className="page" style={{ paddingBottom: 24 }}>
        <div style={{ textAlign: "center", paddingTop: 20 }}><span style={{ display: "inline-block", width: 64 }}><Pose n={3} /></span></div>
        <h1 className="t" style={{ fontSize: 26, textAlign: "center", marginTop: 8 }}>Liste de courses</h1>
        <p className="sous" style={{ textAlign: "center" }}>Ajoutez ici, ou dites à Lumia « ajoute du lait et des œufs ». Cochez au magasin.</p>
        <form className="ajout-course" onSubmit={ajouter}>
          <label className="vh" htmlFor="article">Article à ajouter</label>
          <input id="article" ref={champ} className="saisie" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Lait, œufs, pain…" maxLength={400} autoComplete="off" enterKeyHint="done" />
          <button className="btn plein" aria-disabled={envoi || !texte.trim()}>Ajouter</button>
        </form>
        {annonce ? <p className="info" role="status">{annonce}</p> : null}
        {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
        {!articles ? (probleme ? null : <p className="vide-etat">Un instant…</p>) : !articles.length ? (
          <p className="vide-etat" style={{ textAlign: "center" }}>Votre liste est vide.</p>
        ) : (
          <div className="mem-grille">
            <section>
              <h2 className="titre-sec">À acheter ({aAcheter.length})</h2>
              {aAcheter.length ? <div className="lst">{aAcheter.map(ligne)}</div> : <p className="vide-etat">Tout est dans le panier.</p>}
            </section>
            {panier.length ? (
              <section>
                <h2 className="titre-sec"><span>Dans le panier ({panier.length})</span><button className="lien" onClick={viderPanier}>Retirer les articles cochés</button></h2>
                <div className="lst">{panier.map(ligne)}</div>
              </section>
            ) : null}
          </div>
        )}
      </main>
      <Onglets />
    </>
  );
}
