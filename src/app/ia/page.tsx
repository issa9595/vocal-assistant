import { PageTexte } from "@/ui/PageTexte";

export const metadata = { title: "Lumia est une IA" };

export default function IA() {
  return (
    <PageTexte titre="Lumia est une intelligence artificielle">
      <p>Quand vous parlez à Lumia, vous parlez à une IA, pas à une personne. Elle s&apos;appuie sur le modèle Gemini de Google pour comprendre votre demande.</p>
      <h2>Ce qu&apos;elle fait</h2>
      <p>Vous dites une échéance (« un dîner samedi à 20 h, rien n&apos;est prêt »). Lumia trouve les étapes et leur durée. Un calcul, pas l&apos;IA, les place ensuite dans vos créneaux libres, sans toucher à vos rendez-vous.</p>
      <p>Elle retient aussi ce que vous lui dites de vous (vos horaires, vos proches, vos contraintes) pour mieux vous comprendre au fil des jours.</p>
      <h2>Ce qu&apos;elle ne fait pas</h2>
      <ul>
        <li>Elle n&apos;écrit rien dans votre agenda sans votre accord : vous voyez le plan, vous le posez, vous pouvez l&apos;annuler.</li>
        <li>Elle ne devine pas une date : s&apos;il manque le jour ou l&apos;heure, elle vous les demande.</li>
        <li>Elle ne remplace pas en silence ce qu&apos;elle sait de vous : si vous dites le contraire, elle vous pose la question.</li>
        <li>Elle ne donne pas de conseil médical, juridique ou financier.</li>
        <li>Elle peut se tromper sur une durée ou une étape : relisez le plan avant de le poser.</li>
      </ul>
      <p>Cette information est donnée au titre de l&apos;article 50 du règlement européen sur l&apos;IA.</p>
    </PageTexte>
  );
}
