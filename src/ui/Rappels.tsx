"use client";
import { useEffect, useState } from "react";
import { api } from "./api";

type Etat = "chargement" | "indisponible" | "iphone" | "refuse" | "eteint" | "allume";

/** La clé publique VAPID, en base64url, telle que PushManager l'attend. */
function cleBinaire(b64: string): Uint8Array {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const surIphoneHorsAppli = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;

/** « Rappels sur ce téléphone » (page Compte) : 15 min avant chaque moment, après autorisation. */
export function Rappels() {
  const [etat, setEtat] = useState<Etat>("chargement");
  const [cle, setCle] = useState<string | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const r = await api<{ actif: boolean; cle: string | null }>("/api/push");
        if (!r.actif || !r.cle) { setEtat("indisponible"); return; }
        setCle(r.cle);
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setEtat(surIphoneHorsAppli() ? "iphone" : "indisponible"); return; }
        if (Notification.permission === "denied") { setEtat("refuse"); return; }
        const reg = await navigator.serviceWorker.getRegistration("/sw.js");
        setEtat((await reg?.pushManager.getSubscription()) ? "allume" : "eteint");
      } catch { setEtat("indisponible"); }
    })();
  }, []);

  async function activer() {
    if (!cle || envoi) return;
    setEnvoi(true); setProbleme(null); setAnnonce(null);
    try {
      await navigator.serviceWorker.register("/sw.js");
      if ((await Notification.requestPermission()) !== "granted") { setEtat("refuse"); return; }
      // S'abonner sur un service worker pas encore actif échoue (« no active Service Worker ») : on attend qu'il le soit.
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cleBinaire(cle) as BufferSource });
      await api("/api/push", { corps: { abonnement: sub.toJSON() } });
      setEtat("allume"); setAnnonce("Rappels activés sur cet appareil.");
    } catch (e) {
      // Les erreurs du navigateur sont en anglais et techniques : la personne lit un message clair, la console garde le détail.
      console.error("[rappels]", e);
      setProbleme(e instanceof Error && /^[A-ZÀ-Ü][^']*\.$/.test(e.message) && !/[a-z]+Error|Failed|execute/.test(e.message) ? e.message : "Activation impossible sur cet appareil. Réessayez dans un instant.");
    }
    finally { setEnvoi(false); }
  }
  async function desactiver() {
    if (envoi) return;
    setEnvoi(true); setProbleme(null); setAnnonce(null);
    try {
      const sub = await (await navigator.serviceWorker.getRegistration("/sw.js"))?.pushManager.getSubscription();
      if (sub) { await api("/api/push", { methode: "DELETE", corps: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
      setEtat("eteint"); setAnnonce("Rappels désactivés sur cet appareil.");
    } catch (e) { setProbleme((e as Error).message); }
    finally { setEnvoi(false); }
  }
  async function essai() {
    setProbleme(null); setAnnonce(null);
    try { await api("/api/push/essai", { corps: {} }); setAnnonce("Essai envoyé : il arrive dans quelques secondes."); }
    catch (e) { setProbleme((e as Error).message); }
  }

  if (etat === "chargement") return null;
  return (
    <section className="carte" aria-labelledby="titre-rappels" style={{ marginTop: 18 }}>
      <h2 id="titre-rappels" className="t" style={{ fontSize: 18, margin: 0 }}>Rappels sur ce téléphone</h2>
      <p className="gris" style={{ fontSize: 14, marginTop: 4 }}>Une notification 15 minutes avant chaque moment de votre agenda. Le contenu est chiffré : le service de notification de votre téléphone ne peut pas le lire.</p>
      {etat === "indisponible" ? <p className="info">Ce navigateur ne reçoit pas les notifications. Sur téléphone, ouvrez Lumia dans Chrome ou Safari.</p> : null}
      {etat === "iphone" ? <p className="info">Sur iPhone, ajoutez d&apos;abord Lumia à l&apos;écran d&apos;accueil : bouton Partager, puis « Sur l&apos;écran d&apos;accueil ». Ouvrez Lumia depuis cette icône et revenez ici.</p> : null}
      {etat === "refuse" ? <p className="info">Les notifications de Lumia sont bloquées dans les réglages de votre navigateur ou de votre téléphone. Autorisez-les, puis revenez ici.</p> : null}
      {etat === "eteint" ? <button className="btn plein" style={{ marginTop: 12 }} onClick={activer} aria-disabled={envoi}>{envoi ? "Un instant…" : "Activer les rappels"}</button> : null}
      {etat === "allume" ? (
        <div className="duo duo-egal" style={{ marginTop: 12 }}>
          <button className="btn vide" onClick={desactiver} aria-disabled={envoi}>Désactiver</button>
          <button className="btn plein" onClick={essai}>Tester</button>
        </div>
      ) : null}
      {annonce ? <p className="info" role="status">{annonce}</p> : null}
      {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
    </section>
  );
}
