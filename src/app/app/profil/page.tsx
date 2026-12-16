"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/ui/api";
import { Iso } from "@/ui/Marque";

type Champs = { horaires: string; indisponible: string; lever: string; coucher: string; proches: string; contraintes: string; sante: string };
const VIDE: Champs = { horaires: "", indisponible: "", lever: "", coucher: "", proches: "", contraintes: "", sante: "" };

/** Le formulaire d'accueil : ce que Lumia doit savoir pour bien vous organiser. Tout est facultatif. */
export default function Profil() {
  const router = useRouter();
  const [c, setC] = useState<Champs>(VIDE);
  const [accordSante, setAccordSante] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  // Tant que les réponses déjà données ne sont pas chargées, le formulaire ne s'envoie pas : un envoi
  // remplace TOUTES les réponses, il effacerait celles qu'on ne voit pas.
  const [charge, setCharge] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  // On revient au formulaire depuis Vos données : il reprend les réponses déjà données.
  useEffect(() => {
    api<{ reponses: Partial<Champs> & { sante_accord?: boolean }; accord_sante: boolean | null }>("/api/profil").then((r) => {
      setC((x) => ({ ...x, ...Object.fromEntries(Object.entries(r.reponses).filter(([k, v]) => k in VIDE && typeof v === "string")) }));
      setAccordSante(r.accord_sante === true);
      setCharge(true);
    }).catch(() => setProbleme("Je n'ai pas pu reprendre vos réponses précédentes. Rechargez la page avant d'envoyer, sinon elles seraient remplacées."));
  }, []);
  const maj = (k: keyof Champs) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setC({ ...c, [k]: e.target.value });

  const envoyer = async (passer: boolean) => {
    if (envoi) return;
    if (!passer && !charge) { setProbleme("Vos réponses précédentes ne sont pas encore reprises : rechargez la page, puis envoyez."); return; }
    setEnvoi(true); setProbleme(null);
    try {
      const r = await api<{ plein?: boolean }>("/api/profil", { corps: passer ? { passer: true } : { ...c, sante_accord: accordSante, sante: accordSante ? c.sante : "" } });
      if (r.plein) {
        setProbleme("Vos réponses sont gardées, mais la mémoire de Lumia est pleine : elle n'a pas pu les retenir toutes. Dites-lui « oublie que… » pour libérer de la place, puis renvoyez.");
        setEnvoi(false); return;
      }
      router.replace("/app");
    } catch (e) { setProbleme((e as Error).message); setEnvoi(false); }
  };

  return (
    <main className="texte" style={{ flex: 1 }}>
      <div className="haut" style={{ padding: "10px 0 0" }}><span /><Iso /></div>
      <h1>Faisons connaissance</h1>
      <p>Quelques questions pour que Lumia vous connaisse : elle s&apos;en sert pour comprendre vos demandes et vous prévenir quand un rendez-vous tombe mal. Tout est facultatif. Vous pourrez aussi lui dire ces choses en parlant : elle les retient.</p>
      <p className="gris" style={{ fontSize: 14 }}>Ne mettez aucune information de santé dans ces champs : il y a une case pour ça, plus bas, qui demande votre accord.</p>
      <form onSubmit={(e) => { e.preventDefault(); envoyer(false); }}>
        <label className="champ"><span>Vos horaires de travail ou d&apos;études</span>
          <input value={c.horaires} onChange={maj("horaires")} placeholder="du lundi au vendredi, 9 h à 18 h" maxLength={200} autoComplete="off" />
        </label>
        <label className="champ"><span>Les moments où vous n&apos;êtes jamais disponible</span>
          <input value={c.indisponible} onChange={maj("indisponible")} placeholder="le mercredi après-midi" maxLength={200} autoComplete="off" />
        </label>
        <div className="duo duo-egal">
          <label className="champ"><span>Vous vous levez vers</span><input type="time" value={c.lever} onChange={maj("lever")} /></label>
          <label className="champ"><span>Vous vous couchez vers</span><input type="time" value={c.coucher} onChange={maj("coucher")} /></label>
        </div>
        <label className="champ"><span>Vos proches, que vous citerez peut-être</span>
          <textarea className="saisie" value={c.proches} onChange={maj("proches")} placeholder="Léa, ma sœur ; Tom, mon fils" maxLength={400} rows={2} />
        </label>
        <label className="champ"><span>Vos contraintes fixes</span>
          <input value={c.contraintes} onChange={maj("contraintes")} placeholder="récupérer les enfants à 16 h 30" maxLength={200} autoComplete="off" />
        </label>

        <label className="case">
          <input type="checkbox" checked={accordSante} onChange={(e) => setAccordSante(e.target.checked)} />
          <span>J&apos;accepte que Lumia retienne des informations de santé (allergies, régime). Décocher retire l&apos;accord et efface ces informations. Elles partent chez Google (Gemini) avec mes demandes, le temps de les comprendre. Je peux retirer cet accord à tout moment dans Vos données.</span>
        </label>
        {accordSante ? (
          <label className="champ"><span>Allergies, régime, ce qui compte pour vos repas ou vos rendez-vous</span>
            <input value={c.sante} onChange={maj("sante")} placeholder="allergique aux cacahuètes" maxLength={200} autoComplete="off" />
          </label>
        ) : null}

        {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
        <div className="duo" style={{ marginTop: 22 }}>
          <button type="button" className="btn vide" onClick={() => envoyer(true)} aria-disabled={envoi}>Plus tard</button>
          <button type="submit" className="btn plein" aria-disabled={envoi}>{envoi ? "Un instant…" : "C'est parti"}</button>
        </div>
      </form>
    </main>
  );
}
