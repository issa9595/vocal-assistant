"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Ecoute } from "./Ecoute";
import { IconeMicro, Iso, Logo } from "./Marque";
import { ONGLETS } from "./Icones";

/**
 * Le menu de gauche, sur tablette (barre d'icônes) et ordinateur (menu complet) ; sur téléphone,
 * c'est la barre d'onglets du bas (Onglets.tsx) qui fait ce travail. L'affichage se règle en CSS.
 */
export function Menu() {
  const chemin = usePathname();
  const [ouvert, setOuvertEtat] = useState(false);
  const ouvreur = useRef<HTMLElement | null>(null);
  const setOuvert = (o: boolean) => {
    if (o) ouvreur.current = document.activeElement as HTMLElement | null;
    setOuvertEtat(o);
    if (!o) requestAnimationFrame(() => ouvreur.current?.focus());
  };
  // court : le libellé de la barre d'icônes (tablette), où « Compte et données » prendrait trois lignes.
  const lien = (href: string, nom: string, icone: React.ReactNode, actif: boolean, court = nom) => (
    <Link href={href} aria-current={actif ? "page" : undefined} title={nom}>{icone}<span className="long">{nom}</span><span className="court" aria-hidden="true">{court}</span></Link>
  );
  return (
    <aside className="menu-lateral" aria-label="Menu">
      <Link href="/app" className="menu-logo" aria-label="Lumia, accueil"><span className="menu-logo-grand"><Logo /></span><span className="menu-logo-petit"><Iso /></span></Link>
      <button className="menu-parler" onClick={() => setOuvert(true)} aria-label="Parler à Lumia"><IconeMicro /><span>Parler à Lumia</span></button>
      <nav aria-label="Navigation">
        {lien("/app", "Accueil", ONGLETS.accueil, chemin === "/app")}
        {lien("/app/jour", "Journée", ONGLETS.journee, chemin.startsWith("/app/jour"))}
        {lien("/app/courses", "Liste de courses", ONGLETS.courses, chemin.startsWith("/app/courses"), "Courses")}
        {lien("/app/budget", "Budget", ONGLETS.budget, chemin.startsWith("/app/budget"))}
        {lien("/app/mails", "Mails", ONGLETS.mails, chemin.startsWith("/app/mails"))}
        {lien("/app/memoire", "Mémoire", ONGLETS.memoire, chemin.startsWith("/app/memoire"))}
        {lien("/app/donnees", "Compte et données", ONGLETS.compte, chemin.startsWith("/app/donnees"), "Compte")}
      </nav>
      {ouvert ? <Ecoute mode="voix" fermer={() => setOuvert(false)} /> : null}
    </aside>
  );
}
