import Link from "next/link";
import "./landing.css";
import { Logo, Pose } from "@/ui/Marque";
import { INSCRIPTIONS_OUVERTES, SUR_INVITATION } from "@/lib/inscriptions";

/** Icônes propres à la landing, dans le style de la silhouette (aplats nuit, violet, lavande, poudre). */
const S = ({ children }: { children: React.ReactNode }) => <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>;
const I = {
  micro: <S><rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="#babaf4" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5" fill="none" stroke="#65499b" strokeWidth="2" strokeLinecap="round" /></S>,
  rebours: <S><circle cx="12" cy="12" r="9" fill="#f9dede" /><path d="M12 6.5V12l3.5 2.5" fill="none" stroke="#65499b" strokeWidth="2" strokeLinecap="round" /></S>,
  annuler: <S><circle cx="12" cy="12" r="9" fill="#babaf4" /><path d="M8 12.5 11 15.5 16.5 9" fill="none" stroke="#230e54" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></S>,
  europe: <S><circle cx="12" cy="12" r="9" fill="#babaf4" /><g fill="#230e54">{[[12, 6.5], [16, 8], [17.5, 12], [16, 16], [12, 17.5], [8, 16], [6.5, 12], [8, 8]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1" />)}</g></S>,
  sante: <S><path d="M12 20.5s-7.5-4.6-7.5-10a4.3 4.3 0 0 1 7.5-2.8 4.3 4.3 0 0 1 7.5 2.8c0 5.4-7.5 10-7.5 10z" fill="#eab9b9" /><path d="M12 9v6M9 12h6" stroke="#9c4f58" strokeWidth="1.8" strokeLinecap="round" /></S>,
  oubli: <S><rect x="6" y="7.5" width="12" height="13.5" rx="2.5" fill="#f9dede" /><rect x="4" y="5" width="16" height="2.4" rx="1.2" fill="#65499b" /><rect x="10" y="3" width="4" height="2.4" rx="1" fill="#65499b" /></S>,
  cadenas: <S><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="#65499b" strokeWidth="2" /><rect x="5" y="10" width="14" height="11" rx="3" fill="#babaf4" /><circle cx="12" cy="15.5" r="1.7" fill="#230e54" /></S>,
  caddie: <S><path d="M5 6h15l-1.8 8H7z" fill="#babaf4" /><path d="M2 3.5h3l3 12h11" fill="none" stroke="#65499b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /><circle cx="9" cy="19.5" r="1.7" fill="#230e54" /><circle cx="17" cy="19.5" r="1.7" fill="#230e54" /></S>,
  dessert: <S><path d="M5.5 12h13l-1.8 8.2c-.1.5-.5.8-1 .8H8.3c-.5 0-.9-.3-1-.8z" fill="#65499b" /><path d="M4.5 12.5C4.5 8 8 5 12 5s7.5 3 7.5 7.5z" fill="#f9dede" /><circle cx="12" cy="4.2" r="1.8" fill="#eab9b9" /></S>,
  voiture: <S><path d="M4 12.5 6 7.5c.3-.8 1-1.3 1.9-1.3h8.2c.9 0 1.6.5 1.9 1.3l2 5V17H4z" fill="#babaf4" /><rect x="3" y="12" width="18" height="5" rx="2" fill="#65499b" /><circle cx="7.5" cy="18" r="2" fill="#230e54" /><circle cx="16.5" cy="18" r="2" fill="#230e54" /></S>,
};

/** Le bouton principal suit le mode d'inscription (src/lib/inscriptions.ts). */
const Principal = () => INSCRIPTIONS_OUVERTES
  ? <Link className="btn plein" href="/inscription">Créer mon compte</Link>
  : SUR_INVITATION ? <Link className="btn plein" href="/inscription">J&apos;ai une invitation</Link>
    : <Link className="btn plein" href="/connexion">Se connecter</Link>;

const BETA = INSCRIPTIONS_OUVERTES ? "Gratuit pendant la bêta" : SUR_INVITATION ? "Sur invitation pendant la bêta" : "Bêta privée";

export default async function Vitrine({ searchParams }: { searchParams: Promise<{ compte?: string }> }) {
  const { compte } = await searchParams;
  return (
    <div className="landing">
      <header className="entete">
        <div className="mur">
          <Link href="/" aria-label="Lumia, accueil"><Logo /></Link>
          <nav aria-label="Navigation principale"><a href="#comment">Comment ça marche</a><a href="#accord">Rien sans votre accord</a><a href="#donnees">Vos données</a><a href="#exemples">Exemples</a></nav>
          <div className="actions"><Link href="/connexion">Se connecter</Link><Principal /></div>
        </div>
      </header>

      <main>
        {compte === "supprime" ? <div className="mur"><p className="info" role="status">Votre compte et toutes vos données ont été supprimés. Une copie de sauvegarde chiffrée disparaît d&apos;elle-même sous 14 jours.</p></div> : null}
        <section className="ouverture">
          <div className="mur">
            <div>
              <span className="pastille">{BETA}</span>
              <h1 className="t" style={{ marginTop: 18 }}>Dites ce qui vous attend. Lumia prépare le reste.</h1>
              <p className="chapo">Une échéance, une phrase. Lumia trouve les étapes cachées et les place dans vos créneaux libres. Vous validez : rien ne s&apos;écrit sans vous.</p>
              <div className="cta"><Principal /><a className="btn vide" href="#comment">Voir comment ça marche</a></div>
              <p className="note">Serveur en Europe, sauvegardes chiffrées.</p>
            </div>
            <div className="scene" aria-hidden="true">
              <Pose n={4} classe="pose grande" />
              <div className="flottante f-bulle">J&apos;ai un dîner samedi à 20 h, on sera 6, rien n&apos;est prêt.</div>
              <div className="flottante f-plan"><b>Dîner, 6 personnes</b><small>3 étapes, dans vos créneaux libres</small>
                <div style={{ marginTop: 8 }}><div className="lig"><span>Commander les courses</span><span>jeu. 12 h 30</span></div><div className="lig"><span>Préparer le dessert</span><span>ven. 19 h</span></div><div className="lig"><span>Récupérer les courses</span><span>sam. 10 h</span></div></div>
              </div>
              <div className="flottante f-ok"><span className="coche">✓</span><span><b>C&apos;est dans votre agenda</b><small>Annuler en un geste</small></span></div>
            </div>
          </div>
        </section>

        <section className="chiffres" aria-label="Lumia en bref">
          <div className="mur">
            <div><b>1 phrase</b><span>suffit, à la voix<br />ou au clavier</span></div>
            <div><b>14 jours</b><span>avant l&apos;échéance, où Lumia<br />cherche vos créneaux libres</span></div>
            <div><b>0 écriture</b><span>dans votre agenda<br />sans votre accord</span></div>
            <div><b>1 geste</b><span>pour annuler et revenir<br />exactement à l&apos;agenda d&apos;avant</span></div>
          </div>
        </section>

        <section className="phrase" id="comment">
          <div className="mur">
            <h2 className="t">Un rendez-vous se note. Une échéance se prépare.</h2>
            <p>Les courses avant le dessert, le dessert le temps qu&apos;il refroidisse, la table avant l&apos;heure. Lumia voit les étapes que l&apos;agenda ne montre pas.</p>
          </div>
        </section>

        <section className="rangee">
          <div className="mur">
            <div className="texte-l">
              <h3 className="t">Vous parlez, comme à quelqu&apos;un.</h3>
              <p>Pas de formulaire, pas de rappel à régler. Vous dites ce qui vous attend, avec vos mots. Le micro ne s&apos;allume que quand vous le touchez.</p>
              <div className="mesure">{I.micro}<span><b>Une phrase suffit</b><small>à la voix ou au clavier</small></span></div>
              <Principal />
            </div>
            <div className="visuel lav" aria-hidden="true">
              <span style={{ position: "absolute", width: 150, right: 30, bottom: -10 }}><Pose n={3} /></span>
              <div className="flottante ecoute-carte"><b className="t" style={{ fontSize: 20 }}>Je vous écoute</b><div className="onde">{[14, 28, 40, 24, 44, 20, 34, 12].map((h, i) => <i key={i} style={{ height: h }} />)}</div><span style={{ fontSize: 15 }}>« L&apos;anniversaire de maman, c&apos;est le 14… »</span></div>
            </div>
          </div>
        </section>

        <section className="rangee inverse">
          <div className="mur">
            <div className="texte-l">
              <h3 className="t">Les étapes, à rebours, là où vous êtes libre.</h3>
              <p>Lumia part de l&apos;échéance et remonte le temps. Chaque étape va dans un créneau libre, sans toucher à ce qui est déjà prévu. Celle qui ne trouve pas de place, Lumia vous le dit.</p>
              <div className="mesure">{I.rebours}<span><b>Calculé, pas deviné</b><small>l&apos;IA trouve les étapes, le calcul place les heures</small></span></div>
            </div>
            <div className="visuel rose" aria-hidden="true">
              <span style={{ position: "absolute", width: 130, left: 26, bottom: -14 }}><Pose n={2} /></span>
              <div className="flottante plan-carte"><b>Dîner, 6 personnes</b><small>3 étapes placées sur 4</small>
                <div className="barre"><i /><i /><i /><i className="r" /></div>
                <div className="lig"><span className="tuile">{I.caddie}</span><span><b>Commander les courses</b><small>jeu. 12 h 30, 15 min</small></span></div>
                <div className="lig"><span className="tuile">{I.dessert}</span><span><b>Préparer le dessert</b><small>ven. 19 h, 45 min</small></span></div>
                <div className="lig"><span className="tuile">{I.voiture}</span><span><b>Récupérer les courses</b><small>sam. 10 h, 30 min</small></span></div>
              </div>
            </div>
          </div>
        </section>

        <section className="rangee" id="accord">
          <div className="mur">
            <div className="texte-l">
              <h3 className="t">Rien sans votre accord. Tout s&apos;annule.</h3>
              <p>Vous voyez le plan avant qu&apos;il existe. Vous changez une heure, vous le posez. Un geste, et votre agenda revient exactement comme avant.</p>
              <div className="mesure">{I.annuler}<span><b>Un geste pour annuler</b><small>et retrouver l&apos;agenda d&apos;avant</small></span></div>
            </div>
            <div className="visuel creme" aria-hidden="true">
              <span style={{ position: "absolute", width: 120, right: 40, top: 30 }}><Pose n={1} /></span>
              <div className="flottante toast-l"><span>C&apos;est dans votre agenda</span><u>Annuler</u></div>
            </div>
          </div>
        </section>

        <section className="bandeau" id="donnees">
          <div className="mur">
            <div className="carte-ia" aria-hidden="true"><div className="rond"><div style={{ width: 120 }}><Pose n={5} /></div></div></div>
            <div>
              <h3 className="t">Une IA qui demande avant de retenir.</h3>
              <p>Lumia retient vos habitudes et vos proches pour mieux vous comprendre. Vous voyez tout ce qu&apos;elle sait, et tout s&apos;oublie d&apos;un geste.</p>
              <ul>
                <li>Une information de santé n&apos;est gardée qu&apos;avec votre accord exprès.</li>
                <li>Une contradiction ? Lumia vous pose la question, elle n&apos;écrase rien.</li>
                <li>Vos données s&apos;exportent et votre compte se supprime en un clic.</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="pourvous">
          <div className="mur">
            <span className="pastille">Pour vous</span>
            <h2 className="t">Votre temps vous appartient. Vos données aussi.</h2>
            <p>Lumia est en bêta. Elle grandit avec ceux qui l&apos;utilisent.</p>
            <div className="constellation">
              <div className="atout a1">{I.europe}<span>Serveur en Europe, sauvegarde chiffrée</span></div>
              <div className="atout a2">{I.sante}<span>La santé, seulement avec votre accord</span></div>
              <div className="atout a3">{I.oubli}<span>Tout ce qu&apos;elle sait s&apos;oublie d&apos;un geste</span></div>
              <div className="atout a4">{I.cadenas}<span>Vos données s&apos;exportent en un clic</span></div>
              <Pose n={4} />
            </div>
          </div>
        </section>

        <section className="exemples" id="exemples">
          <div className="mur">
            <h2 className="t">Ce que vous pouvez lui dire</h2>
            <div className="grille">
              <div className="ex"><q>J&apos;ai un dîner samedi à 20 h, on sera 6, rien n&apos;est prêt.</q><small>Courses, dessert, table : les étapes avant samedi, dans vos créneaux libres.</small></div>
              <div className="ex"><q>Je déménage le 10 janvier.</q><small>Cartons, résiliations, état des lieux : Lumia remonte les deux semaines d&apos;avant.</small></div>
              <div className="ex"><q>Déplace le dentiste à jeudi 17 h.</q><small>Le moment change de place, et Lumia vous prévient s&apos;il en gêne un autre.</small></div>
              <div className="ex"><q>Oublie que je cours le mardi.</q><small>L&apos;information disparaît, avec les messages où vous l&apos;aviez dite.</small></div>
            </div>
          </div>
        </section>

        <section className="final">
          <div className="mur">
            <h2 className="t">Moins de choses à retenir, <span>plus de temps pour le reste.</span></h2>
            <p>{BETA}. Une phrase, et c&apos;est parti.</p>
            <div className="cta"><Principal /><Link className="btn vide" href="/connexion">Se connecter</Link></div>
          </div>
        </section>
      </main>

      <footer className="pied-l">
        <div className="mur">
          <div className="colonnes">
            <div><span className="logo-blanc"><Logo /></span><p style={{ marginTop: 16, fontSize: 14.5, lineHeight: 1.55, maxWidth: "30ch" }}>Votre assistant de vie. Une échéance, une phrase, et les étapes se placent toutes seules.</p></div>
            <div><h4>Lumia</h4><a href="#comment">Comment ça marche</a><a href="#exemples">Exemples</a><Link href="/connexion">Se connecter</Link></div>
            <div><h4>Vos données</h4><Link href="/confidentialite">Confidentialité</Link><Link href="/ia">Lumia est une IA</Link></div>
            <div><h4>Légal</h4><Link href="/mentions-legales">Mentions légales</Link></div>
          </div>
          <div className="bas-l"><span>Lumia, {BETA.toLowerCase()}. Serveur en Europe.</span><span>Lumia est une IA : elle peut se tromper, elle vous montre toujours le plan avant d&apos;écrire.</span></div>
        </div>
      </footer>
    </div>
  );
}
