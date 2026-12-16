import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { utilisateurCourant } from "@/server/auth";
import { Menu } from "@/ui/Menu";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function EspacePrive({ children }: { children: React.ReactNode }) {
  if (!(await utilisateurCourant())) {
    const chemin = (await headers()).get("x-lumia-chemin");
    redirect(chemin && chemin !== "/app" ? `/connexion?suite=${encodeURIComponent(chemin)}` : "/connexion");
  }
  // Téléphone : la colonne seule, onglets en bas. Tablette et ordinateur : le menu à gauche (globals.css).
  return <div className="espace-app"><Menu /><div className="cadre">{children}</div></div>;
}
