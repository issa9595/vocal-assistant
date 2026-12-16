/**
 * Recette de la mémoire sur la VRAIE app (ou un serveur local) : compte jetable, formulaire d'accueil,
 * conversation réelle, export, puis suppression du compte même en cas d'échec.
 *   node tests/navigateur/recette-memoire.mjs https://lumia.issa.madayev.mds-nantes.fr <dossier-captures>
 * Coût : 4 appels Gemini.
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const require = createRequire(process.env.PLAYWRIGHT_DIR ?? "/Users/antoninlebas/ClaudeCode/.tools/shotter/node_modules/");
const { chromium } = require("playwright-core");

const BASE = process.argv[2] ?? "https://lumia.issa.madayev.mds-nantes.fr";
const SORTIE = process.argv[3] ?? "recette";
mkdirSync(SORTIE, { recursive: true });
const email = `recette-memoire-${Date.now()}@example.com`;
const mdp = `Recette-${Math.random().toString(36).slice(2)}-2026`;
const bilan = [];
const verifie = (nom, ok, detail = "") => { bilan.push({ nom, ok }); console.log(`${ok ? "ok " : "KO "} ${nom}${detail ? ` : ${detail}` : ""}`); };

const navigateur = await chromium.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "fr-FR" });
const page = await ctx.newPage();
const erreursConsole = [];
page.on("console", (m) => { if (m.type() === "error") erreursConsole.push(m.text()); });
const api = (chemin, methode = "GET", corps) => page.evaluate(async ({ chemin, methode, corps }) => {
  const r = await fetch(chemin, { method: methode, headers: corps ? { "Content-Type": "application/json" } : {}, body: corps ? JSON.stringify(corps) : undefined });
  return { statut: r.status, json: await r.json().catch(() => null) };
}, { chemin, methode, corps });

try {
  await page.goto(`${BASE}/inscription`);
  const ins = await api("/api/auth/inscription", "POST", { prenom: "Recette", email, mdp, accord: true, code: process.env.LUMIA_CODE_INVITATION } /* inscriptions sur invitation : bash deploiement/inviter.sh recette */);
  verifie("inscription", ins.statut === 201, String(ins.statut));

  // 1. Première visite : le formulaire d'accueil s'impose.
  await page.goto(`${BASE}/app`);
  await page.waitForURL("**/app/profil", { timeout: 15000 });
  verifie("redirection vers le formulaire d'accueil", page.url().endsWith("/app/profil"));
  await page.screenshot({ path: `${SORTIE}/profil-mobile.png`, fullPage: true });
  const santeCachee = await page.getByPlaceholder("allergique aux cacahuètes").count();
  verifie("champ santé caché tant que la case n'est pas cochée", santeCachee === 0);
  verifie("case santé non cochée par défaut", !(await page.locator("input[type=checkbox]").isChecked()));

  await page.getByPlaceholder("du lundi au vendredi, 9 h à 18 h").fill("du lundi au vendredi, 9 h à 18 h");
  await page.getByPlaceholder("le mercredi après-midi").fill("le mercredi après-midi");
  await page.getByPlaceholder("Léa, ma sœur ; Tom, mon fils").fill("Léa, ma sœur");
  await page.locator("input[type=checkbox]").check();
  await page.getByPlaceholder("allergique aux cacahuètes").fill("allergique aux cacahuètes");
  await page.screenshot({ path: `${SORTIE}/profil-rempli-mobile.png`, fullPage: true });
  await page.getByRole("button", { name: "C'est parti" }).click();
  await page.waitForURL(/\/app$/, { timeout: 15000 });
  verifie("retour à l'accueil après le formulaire", /\/app$/.test(page.url()));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SORTIE}/accueil-mobile.png` });
  await page.goto(`${BASE}/app`); await page.waitForTimeout(1500);
  verifie("le formulaire ne revient plus", /\/app$/.test(page.url()));

  // 2. La conversation, sur le vrai modèle.
  const dire = async (texte) => { const r = await api("/api/assistant", "POST", { texte }); return r.json?.message?.texte ?? `(${r.statut}) ${JSON.stringify(r.json)}`; };
  const r1 = await dire("J'ai un rendez-vous chez le dentiste");
  verifie("dentiste sans date : Lumia demande", /quel jour/i.test(r1) && /\?/.test(r1), r1);
  const r2 = await dire("jeudi à 17h");
  verifie("complété au tour suivant", /jeudi/i.test(r2) && /17/.test(r2), r2);
  const r3 = await dire("Prévois-moi de faire un gâteau aux cacahuètes samedi à 15h");
  verifie("cacahuètes : Lumia rappelle l'allergie", /allerg/i.test(r3) && /\?/.test(r3), r3);
  const r4 = await dire("Qu'est-ce que tu sais sur moi ?");
  verifie("elle sait ce que dit le formulaire", /Léa/.test(r4) && /9/.test(r4), r4);

  // 3. L'export contient les fiches.
  const exp = await page.evaluate(async () => (await fetch("/api/moi/export")).json());
  const fiches = exp.ce_que_lumia_sait_de_vous ?? [];
  verifie("export : fiches présentes", fiches.length >= 4, `${fiches.length} fiches`);
  verifie("export : accord santé noté", exp.compte?.accord_sante === true);

  // 4. Vos données : retrait de l'accord santé.
  await page.goto(`${BASE}/app/donnees`); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SORTIE}/donnees-mobile.png`, fullPage: true });
  await page.getByRole("button", { name: "Retirer mon accord et les effacer" }).click();
  await page.getByText(/Accord retiré : 1 information de santé effacée/).waitFor({ timeout: 10000 });
  verifie("retrait de l'accord : santé effacée", true);

  // 5. Desktop.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${BASE}/app/profil`); await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SORTIE}/profil-desktop.png`, fullPage: true });
  verifie("aucune erreur console", erreursConsole.length === 0, erreursConsole.slice(0, 3).join(" | "));
} catch (e) {
  verifie("déroulé sans exception", false, e.message.slice(0, 200));
} finally {
  const sup = await api("/api/moi", "DELETE", { mdp }).catch(() => ({ statut: 0 }));
  verifie("compte de recette supprimé", sup.statut === 200, String(sup.statut));
  await navigateur.close();
  const ko = bilan.filter((b) => !b.ok).length;
  console.log(`\n=== ${bilan.length - ko}/${bilan.length} vérifications vertes ===`);
  process.exit(ko ? 1 : 0);
}
