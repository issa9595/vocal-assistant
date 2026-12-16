"use client";
/**
 * Dictée par la reconnaissance vocale du navigateur (Chrome, Edge, Safari).
 *
 * Un moteur neuf à chaque écoute, gardé dans une référence : un rendu de la page ne recrée ni ne
 * coupe jamais l'écoute en cours. Le texte provisoire s'affiche pendant qu'on parle ; le texte
 * final part au rappel quand l'écoute se termine (fin de phrase, « J'ai fini » ou erreur).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechRecognitionStatus } from "@/types/speech";
import { assembler } from "@/lib/dictee";

interface Resultat { isFinal: boolean; length: number; [i: number]: { transcript: string } }
interface Moteur {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<Resultat> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Constructeur = new () => Moteur;

function constructeur(): Constructeur | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Constructeur; webkitSpeechRecognition?: Constructeur };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const MESSAGES: Record<string, string> = {
  "not-allowed": "Lumia n'a pas accès au micro. Autorisez-le dans les réglages du navigateur (le cadenas à gauche de l'adresse), ou écrivez votre demande.",
  "service-not-allowed": "La dictée est coupée sur cet appareil. Sur iPhone : Réglages, Général, Clavier, Activer la dictée. Vous pouvez aussi écrire votre demande.",
  "no-speech": "Aucune parole détectée. Réessayez, ou écrivez votre demande.",
  "audio-capture": "Aucun micro détecté sur cet appareil.",
  network: "La dictée a besoin d'Internet. Vérifiez la connexion, ou écrivez votre demande.",
  "language-not-supported": "Ce navigateur ne sait pas dicter en français. Écrivez votre demande.",
};
const MESSAGE_PAR_DEFAUT = "La dictée s'est arrêtée. Réessayez, ou écrivez votre demande.";
/** Si le navigateur ne signale pas la fin après « J'ai fini », on clôt l'écoute nous-mêmes. */
const DELAI_FIN_MS = 2000;

export function useSpeechRecognition(onResult?: (texte: string) => void) {
  const [isSupported] = useState(() => constructeur() !== null);
  const [status, setStatus] = useState<SpeechRecognitionStatus>("idle");
  const [transcript, setTranscript] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const moteur = useRef<Moteur | null>(null);
  const entendu = useRef("");
  const minuteur = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rappel = useRef(onResult);
  useEffect(() => { rappel.current = onResult; }, [onResult]);

  /** Détache le moteur : plus aucun de ses événements n'atteint la page. */
  const lacher = useCallback((r: Moteur) => {
    r.onresult = null; r.onerror = null; r.onend = null;
    if (moteur.current === r) moteur.current = null;
    if (minuteur.current) { clearTimeout(minuteur.current); minuteur.current = null; }
  }, []);

  const terminer = useCallback((r: Moteur) => {
    if (moteur.current !== r) return;
    lacher(r);
    setStatus("idle");
    // Rappel à chaque fin d'écoute, même sans rien entendu (texte vide) : la page sait que c'est fini.
    rappel.current?.(entendu.current);
  }, [lacher]);

  const startListening = useCallback(() => {
    const C = constructeur();
    if (!C || moteur.current) return;
    const r = new C();
    r.lang = "fr-FR";
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      const morceaux: string[] = [];
      for (let i = 0; i < e.results.length; i++) morceaux.push(e.results[i][0]?.transcript ?? "");
      entendu.current = assembler(morceaux);
      setTranscript(entendu.current);
    };
    r.onerror = (e) => {
      if (e.error === "aborted") return;
      setErrorMessage(MESSAGES[e.error] ?? MESSAGE_PAR_DEFAUT);
    };
    r.onend = () => terminer(r);
    entendu.current = "";
    setTranscript("");
    setErrorMessage(null);
    moteur.current = r;
    try {
      r.start();
      setStatus("listening");
    } catch {
      lacher(r);
      setStatus("idle");
      setErrorMessage(MESSAGE_PAR_DEFAUT);
    }
  }, [lacher, terminer]);

  /** Fin demandée : le navigateur rend la fin de la phrase, puis l'écoute se clôt. */
  const stopListening = useCallback(() => {
    const r = moteur.current;
    if (!r) return;
    // L'état se pose avant stop() : un moteur qui rend onend tout de suite repasse bien à « idle ».
    setStatus("stopping");
    try { r.stop(); } catch { terminer(r); return; }
    if (moteur.current === r && !minuteur.current) minuteur.current = setTimeout(() => { try { r.abort(); } catch { /* déjà arrêté */ } terminer(r); }, DELAI_FIN_MS);
  }, [terminer]);

  /** Abandon : rien de ce qui a été entendu n'est gardé (fermeture, envoi). */
  const cancelListening = useCallback(() => {
    const r = moteur.current;
    if (!r) return;
    lacher(r);
    try { r.abort(); } catch { /* déjà arrêté */ }
    setStatus("idle");
  }, [lacher]);

  useEffect(() => () => {
    const r = moteur.current;
    if (r) { lacher(r); try { r.abort(); } catch { /* déjà arrêté */ } }
  }, [lacher]);

  const resetTranscript = useCallback(() => { entendu.current = ""; setTranscript(""); }, []);

  return { transcript, status, isSupported, startListening, stopListening, cancelListening, resetTranscript, errorMessage };
}
