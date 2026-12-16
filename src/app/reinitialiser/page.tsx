import { Formulaire } from "@/ui/Formulaire";
import { PageAcces } from "@/ui/PageAcces";

export const metadata = { title: "Nouveau mot de passe", robots: { index: false } };

export default async function Reinitialiser({ searchParams }: { searchParams: Promise<{ jeton?: string }> }) {
  const { jeton = "" } = await searchParams;
  return (
    <PageAcces titre="Nouveau mot de passe">
      <Formulaire action="/api/auth/reinitialiser" vers="/app" bouton="Enregistrer">
        <input type="hidden" name="jeton" value={jeton} />
        <label className="champ"><span>Nouveau mot de passe (10 caractères au moins)</span><input name="mdp" type="password" autoComplete="new-password" minLength={10} required /></label>
      </Formulaire>
    </PageAcces>
  );
}
