import { PageTexte } from "@/ui/PageTexte";
import { editeur } from "@/server/editeur";

export const metadata = { title: "Mentions légales" };
export const dynamic = "force-dynamic";

export default function Mentions() {
  const e = editeur();
  return (
    <PageTexte titre="Mentions légales">
      <h2>Éditeur</h2>
      <p>{e.nom}{e.siren ? `, SIREN ${e.siren}` : ""}.{e.adresse ? ` ${e.adresse}.` : ""}</p>
      {e.contact ? <p>Contact : <a className="lien" style={{ padding: 0 }} href={`mailto:${e.contact}`}>{e.contact}</a></p> : null}
      <p>Directeur de la publication : Antonin Lebas.</p>
      <p>Lumia est un projet étudiant porté par Antonin Lebas, Maëlane et Issa, dans le cadre du MBA de MyDigitalSchool.</p>
      <h2>Hébergement</h2>
      <p>{e.hebergeur}. Serveur situé dans l&apos;{e.paysServeur}.</p>
      <h2>Propriété</h2>
      <p>La marque, le logo et les textes de Lumia appartiennent à leurs auteurs. Toute reproduction demande leur accord.</p>
    </PageTexte>
  );
}
