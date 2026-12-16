"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Ecoute } from "./Ecoute";
import { IconeMicro } from "./Marque";
import { ONGLETS } from "./Icones";

/** La barre du bas, façon Alan : quatre onglets et « Parler à Lumia » au centre. */
export function Onglets() {
  const chemin = usePathname();
  const [ouvert, setOuvertEtat] = useState(false);
  // Fermer la feuille rend le focus au bouton qui l'avait ouverte (clavier, lecteur d'écran).
  const ouvreur = useRef<HTMLElement | null>(null);
  const setOuvert = (o: boolean) => {
    if (o) ouvreur.current = document.activeElement as HTMLElement | null;
    setOuvertEtat(o);
    if (!o) requestAnimationFrame(() => ouvreur.current?.focus());
  };
  const lien = (href: string, nom: string, icone: React.ReactNode, actif: boolean) => (
    <Link href={href} aria-current={actif ? "page" : undefined}>{icone}{nom}</Link>
  );
  return (
    <>
      <nav className="onglets" aria-label="Navigation">
        {lien("/app", "Accueil", ONGLETS.accueil, chemin === "/app")}
        {lien("/app/jour", "Journée", ONGLETS.journee, chemin.startsWith("/app/jour"))}
        <button onClick={() => setOuvert(true)} aria-label="Parler à Lumia"><span className="parler"><IconeMicro /></span></button>
        {lien("/app/memoire", "Mémoire", ONGLETS.memoire, chemin.startsWith("/app/memoire"))}
        {lien("/app/donnees", "Compte", ONGLETS.compte, chemin.startsWith("/app/donnees"))}
      </nav>
      {ouvert ? <Ecoute mode="voix" fermer={() => setOuvert(false)} /> : null}
    </>
  );
}
