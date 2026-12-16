"use client";
import { dateLongue, jourCle } from "@/lib/temps";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

interface Invitation { cree: string; expire: string; utilise_le: string | null; note: string | null }
interface Etat { max: number; restantes: number; invitations: Invitation[] }
/** « 1er janvier », « 3 décembre » (heure de Paris), comme partout dans l'app. */
const date = (iso: string) => dateLongue(jourCle(new Date(iso)));

/** « Invitez un proche » (page Compte) : chaque membre a quelques liens d'invitation, montrés une seule fois. */
export function Parrainage() {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [note, setNote] = useState("");
  const [lien, setLien] = useState<string | null>(null);
  const [copie, setCopie] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const charger = useCallback(() => { api<Etat>("/api/parrainage").then(setEtat).catch((e) => setProbleme(e.message)); }, []);
  useEffect(charger, [charger]);

  async function creer() {
    if (envoi) return;
    setEnvoi(true); setProbleme(null); setCopie(false);
    try { const r = await api<{ lien: string }>("/api/parrainage", { corps: { note } }); setLien(r.lien); setNote(""); charger(); }
    catch (e) { setProbleme((e as Error).message); }
    finally { setEnvoi(false); }
  }
  async function copier() {
    if (!lien) return;
    try { await navigator.clipboard.writeText(lien); setCopie(true); } catch { setProbleme("Copie impossible : sélectionnez le lien et copiez-le à la main."); }
  }
  async function partager() {
    if (!lien) return;
    try { await navigator.share({ title: "Lumia", text: "Je t'invite sur Lumia, l'assistant qui prépare tes échéances :", url: lien }); }
    catch { /* partage annulé : rien à dire */ }
  }
  const peutPartager = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <section className="carte parrainage" aria-labelledby="titre-parrainage" style={{ marginTop: 18, background: "var(--lav-pale)", boxShadow: "none" }}>
      <h2 id="titre-parrainage" className="t" style={{ fontSize: 18, margin: 0 }}>Invitez un proche</h2>
      <p className="gris" style={{ fontSize: 14, marginTop: 4 }}>
        Lumia est sur invitation pendant la bêta.{etat ? ` Il vous reste ${etat.restantes} invitation${etat.restantes > 1 ? "s" : ""} sur ${etat.max}.` : ""}
      </p>
      {lien ? (
        <div style={{ marginTop: 12 }}>
          <p style={{ fontSize: 14, fontWeight: 500 }}>Votre lien, à envoyer maintenant : il ne s&apos;affichera plus ensuite.</p>
          <input className="saisie" readOnly value={lien} onFocus={(e) => e.currentTarget.select()} aria-label="Lien d'invitation" style={{ marginTop: 8, fontSize: 14 }} />
          <div className="duo duo-egal" style={{ marginTop: 10 }}>
            <button className="btn vide" onClick={copier}>{copie ? "Copié" : "Copier le lien"}</button>
            {peutPartager ? <button className="btn plein" onClick={partager}>Partager</button> : <button className="btn plein" onClick={() => setLien(null)}>C&apos;est envoyé</button>}
          </div>
          <p role="status" className="vh">{copie ? "Lien copié" : ""}</p>
        </div>
      ) : etat && etat.restantes > 0 ? (
        <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input className="saisie" value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="Pour qui ?" aria-label="Pour qui (facultatif)" style={{ flex: "1 1 180px" }} />
          <button className="btn plein" onClick={creer} aria-disabled={envoi}>{envoi ? "Un instant…" : "Créer un lien"}</button>
        </div>
      ) : null}
      {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
      {etat?.invitations.length ? (
        <div className="lst" style={{ marginTop: 12 }}>
          {etat.invitations.map((i) => (
            <div className="lst-l" key={i.cree}>
              <span className="tx"><b>{i.note ? `Pour ${i.note}` : "Invitation"}</b>
                <small className={i.utilise_le ? "v" : undefined}>{i.utilise_le ? `Utilisée le ${date(i.utilise_le)}` : `En attente, jusqu'au ${date(i.expire)}`}</small></span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
