"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Onglets } from "@/ui/Onglets";
import { Parrainage } from "@/ui/Parrainage";
import { Rappels } from "@/ui/Rappels";
import { Trajets } from "@/ui/Trajets";
import { ONGLETS } from "@/ui/Icones";

export default function Donnees() {
  const [moi, setMoi] = useState<{ prenom: string; email: string; accord_sante: boolean | null } | null>(null);
  const [mdp, setMdp] = useState("");
  const [supprimer, setSupprimer] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [santeRetiree, setSanteRetiree] = useState<number | null>(null);
  useEffect(() => { api<{ prenom: string; email: string; accord_sante: boolean | null }>("/api/moi").then(setMoi).catch((e) => setProbleme(e.message)); }, []);
  const retirerSante = async () => {
    try {
      const r = await api<{ effacees: number }>("/api/moi/sante", { methode: "DELETE", corps: {} });
      setSanteRetiree(r.effacees); setMoi((m) => (m ? { ...m, accord_sante: false } : m));
    } catch (e) { setProbleme((e as Error).message); }
  };
  const deconnexion = async () => {
    try { await api("/api/auth/deconnexion", { corps: {} }); window.location.href = "/"; }
    catch (e) { setProbleme((e as Error).message); }
  };
  const effacer = async () => {
    try { await api("/api/moi", { methode: "DELETE", corps: { mdp } }); window.location.href = "/?compte=supprime"; }
    catch (e) { setProbleme((e as Error).message); }
  };
  return (
    <>
    <main className="texte" style={{ flex: 1 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 18 }}>
        <span className="avatar" style={{ width: 56, height: 56, borderRadius: 18, fontSize: 21, fontFamily: "var(--titre)", fontWeight: 600 }} aria-hidden="true">{moi?.prenom?.[0]?.toUpperCase() ?? ""}</span>
        <span><span className="t" style={{ fontSize: 22, display: "block" }}>{moi?.prenom ?? "Votre compte"}</span>{moi ? <span className="gris" style={{ fontSize: 14 }}>{moi.email}</span> : null}</span>
      </div>
      {/* Sur téléphone, la barre du bas n'a que quatre onglets : les autres pages sont ici (sur ordinateur, dans le menu). */}
      <div className="lst outils" style={{ marginTop: 18 }}>
        <Link className="lst-l" href="/app/courses"><span className="tuile">{ONGLETS.courses}</span><span className="tx"><b>Liste de courses</b><small>Ajoutez en parlant, cochez au magasin</small></span><span className="chev" aria-hidden="true">›</span></Link>
        <Link className="lst-l" href="/app/budget"><span className="tuile">{ONGLETS.budget}</span><span className="tx"><b>Budget</b><small>Vos dépenses du mois, par catégorie</small></span><span className="chev" aria-hidden="true">›</span></Link>
        <Link className="lst-l" href="/app/mails"><span className="tuile">{ONGLETS.mails}</span><span className="tx"><b>Mails</b><small>Vos boîtes et la synthèse de la semaine</small></span><span className="chev" aria-hidden="true">›</span></Link>
      </div>
      <Rappels />
      <Trajets />
      <Parrainage />
      <div className="lst" style={{ marginTop: 18 }}>
        <Link className="lst-l" href="/app/memoire"><span className="tx"><b>Ce que Lumia sait de vous</b><small>Vos habitudes, vos proches, vos contraintes</small></span><span className="chev" aria-hidden="true">›</span></Link>
        <Link className="lst-l" href="/app/profil"><span className="tx"><b>Formulaire d&apos;accueil</b><small>Vos horaires et vos réponses</small></span><span className="chev" aria-hidden="true">›</span></Link>
      </div>
      <h1 style={{ fontSize: 22 }}>Vos données</h1>
      <h2>Ce qui part, et chez qui</h2>
      <div className="flux">
        <div className="ligne"><div className="q">Votre voix</div><div className="r">Transcrite par votre navigateur</div><div className="d">Sur Chrome et Safari, le navigateur peut passer par le service de reconnaissance de Google ou d&apos;Apple. Lumia reçoit le texte, jamais l&apos;enregistrement.</div></div>
        <div className="ligne"><div className="q">Le sens de la demande</div><div className="r">Analysé par Gemini (Google)</div><div className="d">Le texte de la demande, vos derniers échanges, vos 14 prochains jours et ce que Lumia sait de vous partent chez Google, le temps de comprendre. Google ne s&apos;en sert pas pour améliorer ses produits. <Link className="lien lien-texte" href="/confidentialite">Le détail</Link></div></div>
        <div className="ligne"><div className="q">Ce que Lumia sait de vous</div><div className="r">Appris en parlant, sur le serveur de Lumia</div><div className="d">Vos horaires, vos habitudes, vos proches, vos contraintes. Demandez-lui « qu&apos;est-ce que tu sais de moi ? », ou dites « oublie que… ». Tout figure aussi dans le téléchargement de vos données. <Link className="lien lien-texte" href="/app/profil">Répondre aux questions d&apos;accueil</Link></div></div>
        <div className="ligne"><div className="q">Vos mails, si vous branchez une boîte</div><div className="r">Extraits lus par Lumia, résumés par Gemini</div><div className="d">L&apos;expéditeur, le sujet et un extrait de chaque mail reçu, gardés 30 jours ; le mot de passe d&apos;application est chiffré. « Déconnecter » efface tout. <Link className="lien lien-texte" href="/app/mails">Vos boîtes</Link></div></div>
        <div className="ligne"><div className="q">Votre agenda et vos messages</div><div className="r">Sur le serveur de Lumia, en Europe</div><div className="d">Lumia n&apos;écrit qu&apos;après votre accord, et vous pouvez annuler un plan posé. Une sauvegarde chiffrée est gardée 14 jours, sur ce serveur et sur Google Drive.</div></div>
      </div>
      <h2>Informations de santé</h2>
      {moi?.accord_sante ? (
        <p>Vous avez accepté que Lumia retienne des informations de santé. <button className="lien lien-texte danger" onClick={retirerSante}>Retirer mon accord et les effacer</button></p>
      ) : (
        <p className="gris">{santeRetiree !== null ? `Accord retiré : ${santeRetiree} information${santeRetiree > 1 ? "s" : ""} de santé effacée${santeRetiree > 1 ? "s" : ""}. ` : ""}{moi?.accord_sante === false
          ? "Vous avez retiré votre accord : Lumia ne retient plus aucune information de santé. Pour le redonner, cochez la case santé du formulaire d'accueil (lien plus haut)."
          : "Lumia ne retient aucune information de santé sans votre accord exprès. Elle vous le demande le jour où vous lui en confiez une."}</p>
      )}
      <h2>Vos droits</h2>
      <p><a className="lien" href="/api/moi/export" download>Télécharger toutes mes données</a></p>
      <p><button className="lien" onClick={deconnexion}>Se déconnecter</button></p>
      <div style={{ borderTop: "1px solid var(--trait)", marginTop: 18, paddingTop: 8 }}>
        {!supprimer ? <button className="lien danger" onClick={() => setSupprimer(true)}>Supprimer mon compte</button> : (
          <>
            <p>La suppression efface votre compte, votre agenda, vos plans, vos messages et tout ce que Lumia sait de vous, définitivement.</p>
            <label className="champ"><span>Votre mot de passe, pour confirmer</span><input type="password" value={mdp} onChange={(e) => setMdp(e.target.value)} autoComplete="current-password" /></label>
            <div className="duo" style={{ marginTop: 12 }}><button className="btn vide" onClick={() => setSupprimer(false)}>Garder mon compte</button><button className="btn plein" style={{ background: "#8a1c1c" }} onClick={effacer} disabled={!mdp}>Tout supprimer</button></div>
          </>
        )}
      </div>
      {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
      <p className="gris" style={{ marginTop: 22, fontSize: 13 }}><Link className="lien" href="/ia">Lumia est une IA</Link> · <Link className="lien" href="/mentions-legales">Mentions légales</Link></p>
    </main>
    <Onglets />
    </>
  );
}
