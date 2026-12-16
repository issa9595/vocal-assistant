import Link from "next/link";
import { Formulaire } from "@/ui/Formulaire";
import { PageAcces } from "@/ui/PageAcces";

export const metadata = { title: "Mot de passe oublié" };

export default function Oubli() {
  return (
    <PageAcces titre="Mot de passe oublié" sous="Indiquez votre adresse : si un compte existe, vous recevrez un lien valable une heure." pied={<Link className="lien" href="/connexion">Retour à la connexion</Link>}>
      <Formulaire action="/api/auth/oubli" bouton="Recevoir le lien" succes="Si un compte existe avec cette adresse, un e-mail vient de partir. Pensez à regarder dans les indésirables.">
        <label className="champ"><span>Adresse e-mail</span><input name="email" type="email" autoComplete="email" required /></label>
      </Formulaire>
    </PageAcces>
  );
}
