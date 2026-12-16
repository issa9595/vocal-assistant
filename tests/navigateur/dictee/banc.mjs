// Banc de la dictée Lumia : vrai Chrome, faux moteur de reconnaissance vocale injecté.
// Usage, en local (harnais, aucun compte) :
//   npx vite --config tests/navigateur/dictee/harnais/vite.config.mjs   puis
//   node tests/navigateur/dictee/banc.mjs http://localhost:5199 [chrome|webkit]
// Sur la production : node tests/navigateur/dictee/banc.mjs https://lumia.issa.madayev.mds-nantes.fr
//   (crée un compte de recette @example.com et le supprime à la fin).
import { createRequire } from "node:module";
// playwright-core n'est pas une dépendance de l'app : on le prend là où il est installé.
const require = createRequire(process.env.PLAYWRIGHT_DIR ?? "/Users/antoninlebas/ClaudeCode/.tools/shotter/node_modules/");
const { chromium, webkit } = require("playwright-core");

// Une sortie coupée (« | head ») ne doit pas tuer le banc avant la suppression du compte de recette.
process.stdout.on("error", () => {});
const BASE = process.argv[2] ?? "https://lumia.issa.madayev.mds-nantes.fr";
const MOTEUR = process.argv[3] ?? "chrome";
const email = `banc-dictee-${Date.now()}@example.com`;
const mdp = "banc-dictee-" + Math.random().toString(36).slice(2, 12);

const faux = () => {
  window.__journal = [];
  window.__instances = [];
  const j = (...a) => window.__journal.push(a.join(" "));
  class Resultat extends Array { constructor(t, fin) { super(); this.push({ transcript: t, confidence: 0.9 }); this.isFinal = fin; } }
  class FauxReco {
    constructor() { this.id = window.__instances.length + 1; this.actif = false; this.morceaux = []; window.__instances.push(this); j("new", this.id); }
    start() { if (this.actif) throw new DOMException("already started", "InvalidStateError"); this.actif = true; j("start", this.id); setTimeout(() => this.onstart?.(new Event("start")), 5); }
    stop() { j("stop", this.id); if (!this.actif) return; setTimeout(() => { this.morceaux = this.morceaux.map((m) => ({ ...m, fin: true })); if (this.morceaux.length) this._emettre(); this._finir(); }, 60); }
    abort() { j("abort", this.id); if (!this.actif) return; this.actif = false; this.onerror?.({ error: "aborted", message: "" }); this.onend?.(new Event("end")); }
    _emettre() { const results = this.morceaux.map((m) => new Resultat(m.t, m.fin)); this.onresult?.({ results, resultIndex: Math.max(0, results.length - 1) }); }
    _finir() { if (!this.actif) return; this.actif = false; j("end", this.id); this.onend?.(new Event("end")); }
  }
  const actif = () => [...window.__instances].reverse().find((r) => r.actif);
  window.__dire = (t, fin) => { const r = actif(); if (!r) return false; const last = r.morceaux.at(-1); if (last && !last.fin) { last.t = t; last.fin = fin; } else r.morceaux.push({ t, fin }); r._emettre(); return true; };
  window.__finir = () => { const r = actif(); if (!r) return false; r._finir(); return true; };
  window.__erreur = (code) => { const r = actif(); if (!r) return false; r.onerror?.({ error: code, message: "" }); r._finir(); return true; };
  window.__actifs = () => window.__instances.filter((r) => r.actif).length;
  if (!window.__sansVoix) { window.SpeechRecognition = FauxReco; window.webkitSpeechRecognition = FauxReco; } else { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; }
};

const res = [];
const note = (nom, ok, detail = "") => { res.push({ nom, ok }); console.log(`${ok ? "OK " : "KO "} ${nom}${detail ? " : " + detail : ""}`); };
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

const navigateur = MOTEUR === "webkit" ? await webkit.launch() : await chromium.launch({ executablePath: process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
const ctx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: MOTEUR !== "webkit", locale: "fr-FR" });
await ctx.addInitScript(faux);
const page = await ctx.newPage();
page.setDefaultTimeout(5000);
const erreursJs = [];
page.on("pageerror", (e) => erreursJs.push(e.message));

async function ouvrir(chemin = "/app") { await page.goto(BASE + chemin, { waitUntil: "networkidle" }); }
async function parler() { await page.getByRole("button", { name: /Parler à Lumia/ }).first().tap(); await attendre(700); }
const etat = () => page.locator(".feuille .etat").innerText();
const champ = () => page.locator(".feuille textarea");
async function fermer() { await page.getByRole("button", { name: "Fermer" }).tap(); await attendre(200); }

try {
  const local = BASE.includes("localhost");
  await ouvrir("/");
  const ins = local ? 201 : await page.evaluate(async ({ email, mdp, code }) => { const r = await fetch("/api/auth/inscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prenom: "Banc", email, mdp, accord: true, code }) }); return r.status; }, { email, mdp, code: process.env.LUMIA_CODE_INVITATION });
  if (ins !== 201) throw new Error("inscription " + ins);
  // Depuis le 10/11/2026, un compte neuf passe d'abord par le formulaire d'accueil : on le passe.
  if (!local) await page.evaluate(async () => { await fetch("/api/profil", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passer: true }) }); });

  // A. Nominal : l'écoute tient, le texte provisoire s'affiche, le texte final arrive dans le champ.
  await ouvrir();
  await parler();
  { const jr = await page.evaluate(() => (window.__journal || ["pas de faux"]).join(", ")); note("A1 une seule écoute active après l'ouverture", (await page.evaluate(() => window.__actifs())) === 1, "journal [" + jr + "] " + (await page.locator(".feuille").innerText()).slice(0,200)); }
  note("A2 l'écran dit J'écoute", /J'écoute/.test(await etat()), await etat());
  await page.evaluate(() => window.__dire("j'ai un dîner", false)); await attendre(150);
  note("A3 le texte provisoire s'affiche pendant l'écoute", (await page.locator(".feuille .phrase").innerText().catch(() => "")).includes("j'ai un dîner"));
  await page.evaluate(() => { window.__dire("j'ai un dîner samedi à 20 h", true); window.__finir(); }); await attendre(300);
  note("A4 le texte dicté arrive dans le champ", (await champ().inputValue().catch(() => "")) === "j'ai un dîner samedi à 20 h", await champ().inputValue().catch(() => "(pas de champ)"));
  note("A5a Envoyer reste inerte le temps de relire", !(await page.getByRole("button", { name: "Envoyer" }).isEnabled().catch(() => true)));
  await attendre(800);
  note("A5b puis Envoyer est actif", await page.getByRole("button", { name: "Envoyer" }).isEnabled().catch(() => false));
  // F. Le champ se vide vraiment.
  await champ().fill(""); await attendre(100);
  note("F1 effacer le texte dicté vide bien le champ", (await champ().inputValue()) === "", await champ().inputValue());
  await fermer();

  // B. J'ai fini : le texte en cours est gardé.
  await parler();
  await page.evaluate(() => window.__dire("acheter du pain", false)); await attendre(150);
  await page.getByRole("button", { name: /J'ai fini/ }).tap().catch(() => {}); await attendre(400);
  note("B1 J'ai fini garde le texte dicté", (await champ().inputValue().catch(() => "")) === "acheter du pain", await champ().inputValue().catch(() => "(pas de champ)"));
  note("B2 plus aucune écoute active", (await page.evaluate(() => window.__actifs())) === 0);
  // B3. Parler de nouveau ajoute à la suite.
  const reparler = page.getByRole("button", { name: /Parler de nouveau/ });
  if (await reparler.count()) {
    await reparler.tap(); await attendre(300);
    await page.evaluate(() => { window.__dire("et du lait", true); window.__finir(); }); await attendre(300);
    note("B3 parler de nouveau ajoute à la suite", (await champ().inputValue()) === "acheter du pain et du lait", await champ().inputValue());
  } else note("B3 parler de nouveau ajoute à la suite", false, "pas de bouton pour reparler");
  await fermer();

  // H. Double appui sur J'ai fini : rien ne part avant relecture ; Android qui répète le texte.
  await parler();
  await page.evaluate(() => { const r = [...window.__instances].reverse().find((x) => x.actif); r.morceaux = [{ t: "dîner", fin: false }, { t: "dîner samedi", fin: false }]; r._emettre(); });
  await attendre(100);
  const envois = [];
  page.on("request", (q) => { if (q.url().includes("/api/assistant")) envois.push(q.url()); });
  const principal = page.locator(".feuille .duo .btn.plein");
  await principal.tap(); await principal.tap({ force: true }).catch(() => {}); await attendre(400);
  note("H1 double appui sur J'ai fini n'envoie rien", envois.length === 0 && (await page.locator(".feuille textarea").count()) === 1, `envois ${envois.length}`);
  note("H2 Android : pas de texte doublé", (await champ().inputValue().catch(() => "")) === "dîner samedi", await champ().inputValue().catch(() => "(pas de champ)"));
  // H3. Au clavier : « Parler de nouveau » disparaît pendant l'écoute, le focus doit rester dans la feuille.
  await page.getByRole("button", { name: /Parler de nouveau/ }).focus();
  await page.keyboard.press("Enter"); await attendre(200);
  const dedans = await page.evaluate(() => !!document.activeElement?.closest(".feuille"));
  await page.keyboard.press("Enter"); await attendre(300);
  const encore = await page.evaluate(() => !!document.activeElement?.closest(".feuille"));
  note("H3 au clavier, le focus reste dans la feuille", dedans && encore, `pendant ${dedans}, après J'ai fini ${encore}`);
  await fermer();

  // I. Au clavier, champ vide : « Dicter » puis « J'ai fini » sans rien dire, le focus reste dans la feuille.
  await page.getByRole("button", { name: /ou écrire/ }).tap(); await attendre(300);
  await page.getByRole("button", { name: /^.*Dicter$/ }).focus();
  await page.keyboard.press("Enter"); await attendre(200);
  const i1 = await page.evaluate(() => !!document.activeElement?.closest(".feuille"));
  await page.evaluate(() => window.__finir()); await attendre(300);
  const i2 = await page.evaluate(() => !!document.activeElement?.closest(".feuille"));
  note("I1 champ vide : le focus reste dans la feuille", i1 && i2, `pendant ${i1}, après ${i2}`);
  await fermer();

  // J. Double appui tardif : le second appui arrive après la fin de phrase, rien ne part.
  for (const delai of [50, 150, 300, 500]) {
    await parler();
    await page.evaluate(() => window.__dire("acheter du pain", false)); await attendre(100);
    const partis = [];
    const ecoute = (q) => { if (q.url().includes("/api/assistant")) partis.push(1); };
    page.on("request", ecoute);
    const b = page.locator(".feuille .duo .btn.plein");
    await b.tap(); await attendre(delai); await b.tap({ force: true }).catch(() => {}); await attendre(200);
    page.off("request", ecoute);
    note(`J double appui à ${delai} ms n'envoie rien`, partis.length === 0, `envois ${partis.length}`);
    await fermer();
  }

  // K. Texte déjà écrit, « Dicter », rien dit, double appui : rien ne part (avec et sans erreur).
  for (const fin of ["rien", "no-speech"]) {
    await page.getByRole("button", { name: /ou écrire/ }).tap(); await attendre(300);
    await champ().fill("acheter du pain");
    await page.getByRole("button", { name: /^.*Dicter$/ }).tap(); await attendre(200);
    const partis = [];
    const ecoute = (q) => { if (q.url().includes("/api/assistant")) partis.push(1); };
    page.on("request", ecoute);
    const b = page.locator(".feuille .duo .btn.plein");
    await b.tap();
    if (fin === "no-speech") await page.evaluate(() => window.__erreur("no-speech"));
    await attendre(120); await b.tap({ force: true }).catch(() => {}); await attendre(200);
    page.off("request", ecoute);
    note(`K texte écrit, dictée vide (${fin}), double appui n'envoie rien`, partis.length === 0, `envois ${partis.length}`);
    await fermer();
  }

  // L. Envois réussis (serveur simulé) : la proposition s'ouvre, la réponse s'affiche, le message de coupe s'efface.
  await page.route("**/api/assistant", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(
    JSON.parse(r.request().postData() || "{}").texte?.startsWith("plan") ? { message: { texte: "ok" }, proposition: { id: "p42" } } : { message: { texte: "Réponse de Lumia" }, proposition: null }) }));
  await page.getByRole("button", { name: /ou écrire/ }).tap(); await attendre(300);
  await champ().fill("plan pour samedi");
  await page.getByRole("button", { name: "Envoyer" }).tap(); await attendre(400);
  // Le harnais note la redirection dans window.__pousse ; la vraie app change de page.
  const pousse = local ? await page.evaluate(() => window.__pousse) : new URL(page.url()).pathname;
  note("L1 un envoi qui propose un plan ouvre la proposition", pousse === "/app/proposition/p42", String(pousse));
  if (local) await fermer(); else await ouvrir();
  await page.getByRole("button", { name: /ou écrire/ }).tap(); await attendre(300);
  await champ().fill("a".repeat(797));
  await page.getByRole("button", { name: /^.*Dicter$/ }).tap(); await attendre(200);
  await page.evaluate(() => { window.__dire("rendez-vous chez le dentiste", true); window.__finir(); }); await attendre(900);
  const coupeVu = /tient en 800/.test(await page.locator(".feuille").innerText());
  await page.getByRole("button", { name: "Envoyer" }).tap(); await attendre(400);
  const apres = await page.locator(".feuille").innerText();
  note("L2 une réponse s'affiche, le champ se vide, le message de coupe s'efface", coupeVu && /Réponse de Lumia/.test(apres) && !/tient en 800/.test(apres) && (await champ().inputValue()) === "", `coupe vue ${coupeVu}`);
  await fermer();
  // M. Pendant l'envoi, le champ ne se modifie pas (rien de tapé ne serait perdu).
  await page.route("**/api/assistant", async (r) => { await new Promise((ok) => setTimeout(ok, 800)); await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ message: { texte: "Réponse" }, proposition: null }) }); });
  await page.getByRole("button", { name: /ou écrire/ }).tap(); await attendre(300);
  await champ().fill("quelle heure");
  await page.getByRole("button", { name: "Envoyer" }).tap(); await attendre(150);
  note("M1 champ en lecture seule pendant l'envoi", await champ().evaluate((t) => t.readOnly));
  note("M2 pendant l'envoi, le focus reste dans la feuille", await page.evaluate(() => !!document.activeElement?.closest(".feuille")));
  await attendre(1000); await fermer();
  await page.unroute("**/api/assistant");

  // N. Au clavier : Échap ferme, Tab reste dans la feuille.
  await page.getByRole("button", { name: /ou écrire/ }).tap(); await attendre(300);
  const sorties = [];
  for (let i = 0; i < 8; i++) { await page.keyboard.press("Tab"); sorties.push(await page.evaluate(() => !!document.activeElement?.closest(".feuille"))); }
  note("N1 Tab reste dans la feuille", sorties.every(Boolean), sorties.join(","));
  await champ().fill("bonjour");
  await page.evaluate(() => document.querySelector(".feuille textarea").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true })));
  await attendre(150);
  note("N3 Échap pendant une composition ne ferme pas", (await page.locator(".feuille").count()) === 1 && (await champ().inputValue()) === "bonjour");
  await page.keyboard.press("Escape"); await attendre(200);
  note("N2 Échap ferme la feuille", (await page.locator(".feuille").count()) === 0);

  // C. Aucune parole : message, puis on peut réessayer sans fermer.
  await parler();
  await page.evaluate(() => window.__erreur("no-speech")); await attendre(200);
  note("C1 message aucune parole", /Aucune parole/i.test(await page.locator(".feuille").innerText()));
  note("C2 on peut reparler après une erreur", (await page.getByRole("button", { name: /Parler de nouveau/ }).count()) === 1);
  await fermer();

  // E. Micro refusé.
  await parler();
  await page.evaluate(() => window.__erreur("not-allowed")); await attendre(200);
  note("E1 message micro refusé", /microphone|micro/i.test(await page.locator(".feuille").innerText()), (await page.locator(".feuille .info").allInnerTexts()).join(" | "));
  await fermer();

  // G. La barre compacte de la journée.
  await ouvrir("/app/jour");
  const micro = page.getByRole("button", { name: "Parler à Lumia" }).first();
  await micro.tap(); await attendre(700);
  note("G1 journée : une écoute active", (await page.evaluate(() => window.__actifs())) === 1);
  await page.evaluate(() => { window.__dire("déplacer le dentiste à 15 h", true); window.__finir(); }); await attendre(300);
  note("G2 journée : texte dans le champ", (await champ().inputValue().catch(() => "")) === "déplacer le dentiste à 15 h");
  await fermer();
  note("G3 fermer coupe l'écoute", (await page.evaluate(() => window.__actifs())) === 0);

  // D. Navigateur sans reconnaissance vocale.
  const p2 = await ctx.newPage();
  await p2.addInitScript(() => { window.__sansVoix = true; });
  await p2.goto(BASE + "/app", { waitUntil: "networkidle" });
  await p2.evaluate(() => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition; });
  await p2.getByRole("button", { name: /Parler à Lumia/ }).first().tap(); await attendre(400);
  note("D1 sans voix : message et champ texte", /ne gère pas la voix/.test(await p2.locator(".feuille").innerText()) && (await p2.locator(".feuille textarea").count()) === 1);
  await p2.close();

  note("Z1 aucune erreur JavaScript", erreursJs.length === 0, erreursJs.join(" | "));
} catch (e) {
  note("banc", false, e.message);
} finally {
  const sup = BASE.includes("localhost") ? "local, pas de compte" : await page.evaluate(async (mdp) => (await fetch("/api/moi", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mdp }) })).status, mdp).catch((e) => "err " + e.message);
  console.log("compte de recette supprimé :", sup, email);
  await navigateur.close();
  const ko = res.filter((r) => !r.ok).length;
  console.log(`\n${res.length - ko}/${res.length} OK`);
  process.exit(ko ? 1 : 0);
}
