import Link from "next/link";
import { redirect } from "next/navigation";
import { utilisateurCourant } from "@/server/auth";
import { Formulaire } from "@/ui/Formulaire";
import { PageAcces } from "@/ui/PageAcces";
import { INSCRIPTION_POSSIBLE, SUR_INVITATION } from "@/lib/inscriptions";

export const metadata = INSCRIPTION_POSSIBLE
  ? { title: "Créer un compte", robots: SUR_INVITATION ? { index: false } : undefined }
  : { title: "Inscriptions fermées", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Inscription({ searchParams }: { searchParams: Promise<{ code?: string | string[] }> }) {
  if (await utilisateurCourant()) redirect("/app");
  const pied = <>Déjà un compte ? <Link className="lien" href="/connexion">Se connecter</Link></>;
  if (!INSCRIPTION_POSSIBLE) return (
    <PageAcces titre="Inscriptions fermées" sous="Lumia est en usage privé pour le moment." pied={pied}>
      {null}
    </PageAcces>
  );
  const { code } = await searchParams;
  const codeRecu = (typeof code === "string" ? code : "").slice(0, 40);
  return (
    <PageAcces titre="Créer un compte" sous={SUR_INVITATION ? "Sur invitation pendant la bêta. Serveur en Europe, sauvegarde chaque nuit." : "Gratuit pendant la bêta. Serveur en Europe, sauvegarde chaque nuit."} pied={pied}>
      <Formulaire action="/api/auth/inscription" vers="/app" bouton="Créer mon compte">
        {SUR_INVITATION ? <label className="champ"><span>Code d&apos;invitation</span><input name="code" defaultValue={codeRecu} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} placeholder="XXXX-XXXX-XXXX" required /></label> : null}
        <label className="champ"><span>Prénom</span><input name="prenom" autoComplete="given-name" maxLength={60} required /></label>
        <label className="champ"><span>Adresse e-mail</span><input name="email" type="email" autoComplete="email" required /></label>
        <label className="champ"><span>Mot de passe (10 caractères au moins)</span><input name="mdp" type="password" autoComplete="new-password" minLength={10} required /></label>
        <label className="case"><input type="checkbox" name="accord" required /> <span>J&apos;accepte que Lumia traite mes demandes pour organiser mon agenda, comme expliqué dans la <Link className="lien lien-texte" href="/confidentialite">politique de confidentialité</Link>. J&apos;ai compris que Lumia est une IA.</span></label>
      </Formulaire>
    </PageAcces>
  );
}
