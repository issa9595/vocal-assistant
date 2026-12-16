import Link from "next/link";
import type { ReactNode } from "react";
import { Iso, Pose } from "./Marque";

/** Connexion, inscription, mot de passe : l'écran de bienvenue façon Alan (silhouette, fond poudre). */
export function PageAcces({ titre, sous, children, pied }: { titre: string; sous?: string; children: ReactNode; pied?: ReactNode }) {
  return (
    <div className="cadre bienvenue">
      <main className="page" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <Link href="/" aria-label="Accueil de Lumia"><Iso /></Link>
        <div className="pose-accueil"><Pose n={4} /></div>
        <h1 className="salut t" style={{ marginTop: 14, textAlign: "center" }}>{titre}</h1>
        {sous ? <p className="sous" style={{ textAlign: "center" }}>{sous}</p> : null}
        {children}
        {pied ? <div style={{ marginTop: 18, fontSize: 14, textAlign: "center" }}>{pied}</div> : null}
      </main>
    </div>
  );
}
