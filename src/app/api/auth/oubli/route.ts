import type { NextRequest } from "next/server";
import { erreur, ip, journal, limite, lireJson, ok, origineSure } from "@/server/http";
import { empreinte, jetonAleatoire } from "@/server/auth";
import { envoyerCourriel } from "@/server/courriel";
import { q } from "@/server/db";
import { URL_PUBLIQUE } from "@/lib/site";

export async function POST(req: NextRequest) {
  if (!origineSure(req)) return erreur("Origine refusée.", 403);
  const c = await lireJson<{ email?: string }>(req);
  const email = (typeof c?.email === "string" ? c.email : "").trim().toLowerCase();
  // Refuser un champ vide ne dit rien de qui a un compte ; sinon la page annoncerait un e-mail fantôme.
  // Avant la limite de débit : cinq clics à vide ne bloquent pas la personne pendant une heure.
  if (!email) return erreur("Indiquez votre adresse e-mail.");
  const trop = limite(`oubli:${ip(req)}`, 5, 60 * 60_000); if (trop) return trop;
  const r = await q<{ id: string; prenom: string }>("SELECT id, prenom FROM utilisateurs WHERE lower(email) = $1", [email]);
  if (r[0]) {
    const jeton = jetonAleatoire();
    await q("INSERT INTO reinitialisations (jeton_hash, utilisateur, expire) VALUES ($1,$2, now() + interval '1 hour')", [empreinte(jeton), r[0].id]);
    const lien = `${URL_PUBLIQUE}/reinitialiser?jeton=${jeton}`;
    void envoyerCourriel(email, "Lumia : choisir un nouveau mot de passe",
      `Bonjour ${r[0].prenom},\n\nPour choisir un nouveau mot de passe, ouvrez ce lien dans l'heure :\n${lien}\n\nSi vous n'avez rien demandé, ignorez ce message : votre mot de passe ne change pas.\n\nLumia`).catch((e) => console.error("[courriel]", journal(e)));
  }
  // Même réponse que l'adresse existe ou non : on ne révèle pas qui a un compte.
  return ok({ ok: true });
}
