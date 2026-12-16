import Link from "next/link";
import { redirect } from "next/navigation";
import { utilisateurCourant } from "@/server/auth";
import { Formulaire } from "@/ui/Formulaire";
import { PageAcces } from "@/ui/PageAcces";
import { INSCRIPTIONS_OUVERTES, SUR_INVITATION } from "@/lib/inscriptions";

export const metadata = { title: "Se connecter" };
export const dynamic = "force-dynamic";

/** Seulement un chemin de l'espace privé (jamais une autre adresse : pas de redirection ouverte). */
const suiteSure = (s: string | undefined) => (s && /^\/app(\/|\?|$)/.test(s) && !s.startsWith("//") ? s : "/app");

export default async function Connexion({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const vers = suiteSure((await searchParams).suite);
  if (await utilisateurCourant()) redirect(vers);
  return (
    <PageAcces titre="Se connecter" pied={INSCRIPTIONS_OUVERTES ? <>Pas encore de compte ? <Link className="lien" href="/inscription">Créer un compte</Link></> : SUR_INVITATION ? <>Vous avez reçu une invitation ? <Link className="lien" href="/inscription">Créer votre compte</Link></> : undefined}>
      <Formulaire action="/api/auth/connexion" vers={vers} bouton="Se connecter">
        <label className="champ"><span>Adresse e-mail</span><input name="email" type="email" autoComplete="email" required /></label>
        <label className="champ"><span>Mot de passe</span><input name="mdp" type="password" autoComplete="current-password" required /></label>
      </Formulaire>
      <p style={{ marginTop: 10 }}><Link className="lien" href="/mot-de-passe">Mot de passe oublié</Link></p>
    </PageAcces>
  );
}
