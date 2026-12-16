import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./Marque";

export function PageTexte({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <div className="vitrine">
      <header><Link href="/"><Logo /></Link><Link className="lien" href="/app">Ouvrir l&apos;app</Link></header>
      <main className="texte" style={{ maxWidth: 720, padding: "0 0 40px" }}><h1>{titre}</h1>{children}</main>
      <Pied />
    </div>
  );
}

export const Pied = () => (
  <footer className="pied">
    <Link href="/ia">Lumia est une IA</Link><Link href="/confidentialite">Confidentialité</Link><Link href="/mentions-legales">Mentions légales</Link>
  </footer>
);
