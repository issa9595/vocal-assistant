"use client";
import { useState } from "react";
import { api } from "./api";

/** Transparence (IA Act, art. 50) : à la première visite, Lumia dit qu'elle est une IA. */
export function AvisIA({ dejaLu }: { dejaLu: boolean }) {
  const [lu, setLu] = useState(dejaLu);
  if (lu) return null;
  return (
    <div className="avis-ia" role="note">
      <b>Lumia est une intelligence artificielle.</b> Elle comprend vos demandes et propose des plans, mais elle peut se tromper.
      Elle vous montre toujours le plan avant d&apos;écrire dans votre agenda. <a className="lien lien-texte" href="/ia">En savoir plus</a>
      <div><button className="btn vide" onClick={() => { setLu(true); api("/api/moi/ia-lue", { corps: {} }).catch(() => undefined); }}>J&apos;ai compris</button></div>
    </div>
  );
}
