"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Pose } from "@/ui/Marque";
import { Onglets } from "@/ui/Onglets";
import { fournisseurDe, FOURNISSEURS } from "@/lib/boites";
import { dateLongue, heureFr, jourCle } from "@/lib/temps";

interface Boite { id: string; adresse: string; hote: string; derniere_lecture: string | null; erreur: string | null }
interface Synthese {
  resume: string;
  a_repondre: { de: string; sujet: string; pourquoi: string }[];
  dates: { quoi: string; quand: string; de: string }[];
  argent: { quoi: string; montant: string; echeance: string; de: string }[];
  a_lire: { de: string; sujet: string; pourquoi: string }[];
}
interface Etat { actif: boolean; boites: Boite[]; synthese: { semaine: string; contenu: Synthese; nb_mails: number; cree: string } | null; mails_semaine: number }

const quand = (iso: string) => `${dateLongue(jourCle(new Date(iso)))} à ${heureFr(new Date(iso))}`;
/** « Léa Martin <lea@…> » → « Léa Martin » */
const nom = (de: string) => de.replace(/\s*<[^>]*>\s*$/, "").replace(/^"|"$/g, "") || de;

/** Les mails : les boîtes branchées et la synthèse de la semaine (à répondre, dates, argent, à lire). */
export default function Mails() {
  const [e, setE] = useState<Etat | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [ajout, setAjout] = useState(false);
  const [adresse, setAdresse] = useState("");
  const [hote, setHote] = useState("");
  const [mdp, setMdp] = useState("");
  const [accord, setAccord] = useState(false);
  const [envoi, setEnvoi] = useState<"boite" | "synthese" | null>(null);
  const charger = useCallback(() => { api<Etat>("/api/mails").then(setE).catch((x) => setProbleme(x.message)); }, []);
  useEffect(charger, [charger]);
  const f = adresse.includes("@") ? fournisseurDe(adresse) : null;

  async function brancher(x: React.FormEvent) {
    x.preventDefault();
    if (envoi) return;
    setEnvoi("boite"); setProbleme(null); setAnnonce(null);
    try {
      await api("/api/mails", { corps: { adresse, hote, mdp, accord } });
      setAnnonce(`${adresse} est branchée. Lumia lit vos mails récents, cela prend une minute.`);
      setAjout(false); setAdresse(""); setHote(""); setMdp(""); setAccord(false); charger();
    } catch (er) { setProbleme((er as Error).message); }
    finally { setEnvoi(null); }
  }
  async function deconnecter(b: Boite) {
    if (!confirm(`Déconnecter ${b.adresse} ? Lumia oublie son mot de passe d'application et les extraits de ses mails.`)) return;
    setProbleme(null);
    try { await api(`/api/mails/${b.id}`, { methode: "DELETE" }); setAnnonce(`${b.adresse} est déconnectée.`); charger(); }
    catch (er) { setProbleme((er as Error).message); }
  }
  async function synthese() {
    if (envoi) return;
    setEnvoi("synthese"); setProbleme(null); setAnnonce(null);
    try { await api("/api/mails/synthese", { corps: {} }); charger(); setAnnonce("Synthèse des 7 derniers jours prête."); }
    catch (er) { setProbleme((er as Error).message); }
    finally { setEnvoi(null); }
  }

  const s = e?.synthese?.contenu;
  const vide = s && !s.a_repondre.length && !s.dates.length && !s.argent.length && !s.a_lire.length;
  return (
    <>
      <main className="page" style={{ paddingBottom: 24 }}>
        <div style={{ textAlign: "center", paddingTop: 20 }}><span style={{ display: "inline-block", width: 64 }}><Pose n={5} /></span></div>
        <h1 className="t" style={{ fontSize: 26, textAlign: "center", marginTop: 8 }}>Vos mails</h1>
        <p className="sous" style={{ textAlign: "center" }}>Lumia lit vos boîtes et vous fait chaque lundi la synthèse de la semaine : ce qui attend une réponse, les dates, l&apos;argent.</p>
        {annonce ? <p className="info" role="status">{annonce}</p> : null}
        {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}

        {!e ? (probleme ? null : <p className="vide-etat">Un instant…</p>) : !e.actif ? <p className="info">La lecture des mails arrive très bientôt.</p> : (
          <div className={e.boites.length ? "mem-grille" : "une-colonne"}>
            <div>
              {e.synthese && s ? (
                <section className="carte synthese">
                  <p className="lab">Synthèse du {quand(e.synthese.cree)} · {e.synthese.nb_mails} mail{e.synthese.nb_mails > 1 ? "s" : ""}</p>
                  <p className="resume">{s.resume}</p>
                  {vide ? <p className="gris" style={{ fontSize: 14 }}>Rien qui demande votre attention.</p> : null}
                  {s.a_repondre.length ? <Bloc titre="À répondre" lignes={s.a_repondre.map((x) => ({ haut: x.sujet, bas: `${nom(x.de)} · ${x.pourquoi}` }))} /> : null}
                  {s.dates.length ? <Bloc titre="Dates et rendez-vous" lignes={s.dates.map((x) => ({ haut: x.quoi, bas: `${x.quand} · ${nom(x.de)}` }))} /> : null}
                  {s.argent.length ? <Bloc titre="Factures et argent" lignes={s.argent.map((x) => ({ haut: x.quoi, bas: [x.montant, x.echeance && `avant le ${x.echeance}`, nom(x.de)].filter(Boolean).join(" · ") }))} /> : null}
                  {s.a_lire.length ? <Bloc titre="À lire" lignes={s.a_lire.map((x) => ({ haut: x.sujet, bas: `${nom(x.de)} · ${x.pourquoi}` }))} /> : null}
                </section>
              ) : e.boites.length ? <p className="vide-etat">La première synthèse arrive lundi matin. Vous pouvez aussi la demander maintenant.</p> : null}
              {e.boites.length ? (
                <button className="btn plein" style={{ width: "100%", marginTop: 14 }} onClick={synthese} aria-disabled={!!envoi}>
                  {envoi === "synthese" ? "Lumia lit vos mails…" : "Faire la synthèse des 7 derniers jours"}
                </button>
              ) : null}
            </div>

            <section>
              <h2 className="titre-sec">Boîtes branchées ({e.boites.length})</h2>
              {e.boites.length ? (
                <div className="lst">
                  {e.boites.map((b) => (
                    <div className="lst-l" key={b.id}>
                      <span className="tx"><b>{b.adresse}</b>
                        <small className={b.erreur ? "a" : undefined}>{b.erreur ?? (b.derniere_lecture ? `Lue le ${quand(b.derniere_lecture)}` : "Première lecture en cours")}</small></span>
                      <button className="lien" style={{ padding: "0 4px", flex: "none" }} onClick={() => deconnecter(b)}>Déconnecter</button>
                    </div>
                  ))}
                </div>
              ) : <p className="vide-etat">Aucune boîte branchée.</p>}
              <p className="gris" style={{ fontSize: 13, marginTop: 8 }}>{e.mails_semaine} mail{e.mails_semaine > 1 ? "s" : ""} lu{e.mails_semaine > 1 ? "s" : ""} ces 7 derniers jours.</p>

              {!ajout ? <button className="btn vide" style={{ width: "100%", marginTop: 8 }} onClick={() => setAjout(true)}>Brancher une boîte mail</button> : (
                <form className="carte" onSubmit={brancher} style={{ marginTop: 8 }}>
                  <h3 className="t" style={{ fontSize: 17, margin: 0 }}>Brancher une boîte</h3>
                  <label className="champ"><span>Adresse mail</span><input type="email" value={adresse} onChange={(x) => setAdresse(x.target.value)} autoComplete="email" placeholder="vous@gmail.com" required /></label>
                  {adresse.includes("@") && !f ? (
                    <label className="champ"><span>Serveur de réception (IMAP)</span><input value={hote} onChange={(x) => setHote(x.target.value)} placeholder="imap.exemple.fr" autoComplete="off" /></label>
                  ) : null}
                  <label className="champ"><span>Mot de passe d&apos;application</span><input type="password" value={mdp} onChange={(x) => setMdp(x.target.value)} autoComplete="off" placeholder="xxxx xxxx xxxx xxxx" required /></label>
                  <p className="gris" style={{ fontSize: 13, marginTop: 6, lineHeight: 1.45 }}>
                    Pas votre mot de passe habituel : un mot de passe d&apos;application, que vous pouvez annuler à tout moment chez votre fournisseur.
                    {f?.aide ? <> <a className="lien lien-texte" href={f.aide} target="_blank" rel="noopener noreferrer">Créer celui de {f.nom}</a>.</> : f ? null : <> Fournisseurs reconnus : {FOURNISSEURS.map((x) => x.nom).join(", ")}.</>}
                  </p>
                  <label className="case" style={{ marginTop: 12 }}><input type="checkbox" checked={accord} onChange={(x) => setAccord(x.target.checked)} />
                    <span style={{ fontSize: 14, lineHeight: 1.45 }}>J&apos;accepte que Lumia lise les mails reçus dans cette boîte et en envoie des extraits à Google (Gemini) pour la synthèse. Lumia ne modifie, ne supprime et n&apos;envoie rien.</span></label>
                  <div className="duo" style={{ marginTop: 14 }}>
                    <button type="button" className="btn vide" onClick={() => setAjout(false)}>Annuler</button>
                    <button className="btn plein" aria-disabled={!!envoi || !accord}>{envoi === "boite" ? "Essai de connexion…" : "Brancher"}</button>
                  </div>
                </form>
              )}
            </section>
          </div>
        )}
      </main>
      <Onglets />
    </>
  );
}

function Bloc({ titre, lignes }: { titre: string; lignes: { haut: string; bas: string }[] }) {
  return (
    <div className="bloc-synthese">
      <h2>{titre} <span className="etiq">{lignes.length}</span></h2>
      <ul>{lignes.map((l, i) => <li key={i}><b>{l.haut}</b><small>{l.bas}</small></li>)}</ul>
    </div>
  );
}
