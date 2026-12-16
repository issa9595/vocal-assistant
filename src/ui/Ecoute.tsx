"use client";
/**
 * La feuille qui monte sur la journée : on parle (ou on écrit), Lumia comprend
 * et ouvre la proposition. Le micro ne démarre que sur un geste explicite.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition";
import { api } from "./api";
import { IconeMicro, Pose } from "./Marque";
import { joindre, LONGUEUR_MAX } from "@/lib/dictee";

const RELECTURE_MS = 700;

interface Reponse { message: { texte: string }; proposition: { id: string } | null }

/** initial : une phrase de départ (un raccourci de l'accueil), à compléter avant d'envoyer. */
export function Ecoute({ mode, fermer, initial = "" }: { mode: "voix" | "texte"; fermer: () => void; initial?: string }) {
  const router = useRouter();
  const [texte, setTexte] = useState(initial);
  const [reponse, setReponse] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [probleme, setProbleme] = useState<string | null>(null);
  const champ = useRef<HTMLTextAreaElement>(null);
  const feuille = useRef<HTMLDivElement>(null);
  const [avant, setAvant] = useState("");
  // À chaque fin d'écoute, avec ou sans texte entendu, « Envoyer » reste inerte le temps de relire :
  // un double appui sur « J'ai fini » ne peut pas envoyer, quelle que soit la vitesse du moteur.
  const [relecture, setRelecture] = useState(false);
  const [coupe, setCoupe] = useState(false);
  const ouverte = useRef(true);
  const voix = useSpeechRecognition((dit) => {
    if (dit) { const j = joindre(avant, dit); setTexte(j.texte); setCoupe(j.coupe); }
    setRelecture(true);
  });
  const ecoute = voix.status === "listening";
  const finit = voix.status === "stopping";
  const inerte = finit || relecture;

  function ecouter() { setAvant(texte); voix.startListening(); }

  useEffect(() => {
    if (!relecture) return;
    const t = setTimeout(() => setRelecture(false), RELECTURE_MS);
    return () => clearTimeout(t);
  }, [relecture]);

  // Un bouton qui disparaît ou se désactive sous le focus le renvoie hors de la fenêtre :
  // on le rend à la feuille, pour qu'on puisse continuer au clavier.
  useEffect(() => {
    const f = feuille.current;
    if (f && !f.contains(document.activeElement)) f.focus();
  }, [voix.status, relecture, envoi]);

  useEffect(() => {
    // Remise à vrai à chaque montage : le mode strict de React démonte puis remonte en gardant les refs.
    ouverte.current = true;
    if (mode === "voix" && voix.isSupported) voix.startListening();
    else {
      champ.current?.focus();
      // Une phrase de départ : le curseur se place à la fin, prêt à compléter.
      const n = champ.current?.value.length ?? 0;
      champ.current?.setSelectionRange(n, n);
    }
    return () => { ouverte.current = false; voix.cancelListening(); };
    // démarrage unique à l'ouverture, sur le geste qui a ouvert la feuille
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const phrase = ecoute || finit ? joindre(avant, voix.transcript).texte : texte;

  async function envoyer() {
    const t = (phrase || "").trim();
    if (!t || envoi) return;
    voix.cancelListening(); setEnvoi(true); setProbleme(null);
    try {
      const r = await api<Reponse>("/api/assistant", { corps: { texte: t } });
      if (!ouverte.current) return; // la feuille a été fermée pendant l'envoi
      if (r.proposition) router.push(`/app/proposition/${r.proposition.id}`);
      else { setReponse(r.message.texte); setTexte(""); setAvant(""); setCoupe(false); voix.resetTranscript(); router.refresh(); window.dispatchEvent(new Event("lumia:echange")); }
    } catch (e) { setProbleme((e as Error).message); }
    finally { setEnvoi(false); }
  }

  /** Une vraie fenêtre au clavier : Échap ferme, Tab tourne dans la feuille. */
  function clavier(e: React.KeyboardEvent<HTMLDivElement>) {
    // Pendant une composition (accent par touche morte, saisie japonaise), Échap annule la composition.
    if (e.key === "Escape" && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); fermer(); return; }
    if (e.key !== "Tab") return;
    const cibles = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("button:not([disabled]), textarea"));
    if (!cibles.length) return;
    // Tab est géré ici en entier : Safari saute sinon les boutons et sortirait de la feuille.
    e.preventDefault();
    const i = cibles.indexOf(document.activeElement as HTMLElement);
    const n = cibles.length;
    cibles[i < 0 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? n - 1 : 1)) % n].focus();
  }

  // Jamais « disabled » sur ce bouton : un bouton désactivé sous le focus le jette hors de la feuille.
  const bloque = !ecoute && (inerte || envoi || !phrase.trim());
  const voixImpossible = mode === "voix" && !voix.isSupported;
  return (
    <>
      <div className="voile" onClick={fermer} aria-hidden="true" />
      <div ref={feuille} tabIndex={-1} onKeyDown={clavier} className="feuille" role="dialog" aria-modal="true" aria-label="Parler à Lumia">
        <div className="poignee" />
        <Pose n={3} classe="pose pose-ecoute" />
        <p className="etat" aria-live="polite">{envoi ? "Je prépare…" : finit ? "Je termine…" : ecoute ? "Je vous écoute" : reponse ? "Lumia" : "Dites ce qui vous attend"}</p>
        {reponse && !phrase ? <p className="phrase t" style={{ fontSize: 20 }}>{reponse}</p> : null}
        {ecoute || finit ? (
          <>
            <p className="phrase t">{phrase || <span>Parlez, je vous écoute…</span>}</p>
            <div className="niveaux" aria-hidden="true">{[40, 70, 55, 90, 65, 100, 75, 50, 85, 60, 35, 70, 45, 25].map((h, i) => <i key={i} style={{ height: `${h}%`, animationDelay: `${i * 70}ms` }} />)}</div>
          </>
        ) : (
          <textarea ref={champ} value={phrase} readOnly={envoi} onChange={(e) => { setTexte(e.target.value); setCoupe(false); }} placeholder="Par exemple : j'ai un dîner samedi à 20 h pour six personnes, rien n'est prêt." aria-label="Votre demande" maxLength={LONGUEUR_MAX} />
        )}
        {voixImpossible ? <p className="info">Votre navigateur ne gère pas la voix : écrivez votre demande.</p> : null}
        {voix.errorMessage ? <p className="info" role="alert">{voix.errorMessage}</p> : null}
        {coupe && !ecoute ? <p className="info" role="alert">Une demande tient en {LONGUEUR_MAX} caractères : la fin de la dictée n&apos;a pas été gardée.</p> : null}
        {voix.isSupported && !ecoute && !finit && !envoi ? <button className="ou" onClick={ecouter}><IconeMicro couleur="#65499b" taille={18} /> {mode === "voix" ? "Parler de nouveau" : "Dicter"}</button> : null}
        {probleme ? <p className="erreur">{probleme}</p> : null}
        <p className="gris" style={{ fontSize: 12, marginTop: 10 }}>Lumia est une IA : elle peut se tromper. Elle vous montre toujours le plan avant d&apos;écrire quoi que ce soit.</p>
        <div className="duo" style={{ marginTop: 12 }}>
          <button className="btn vide" onClick={fermer}>Fermer</button>
          {/* Un seul bouton qui change de rôle, inerte (aria-disabled, le focus reste) pendant la fin
              de phrase et le temps de relecture. */}
          <button className="btn plein" onClick={ecoute ? voix.stopListening : bloque ? undefined : envoyer} aria-disabled={bloque || undefined}>
            {ecoute ? "J'ai fini" : finit || envoi ? "Un instant…" : "Envoyer"}
          </button>
        </div>
      </div>
    </>
  );
}
