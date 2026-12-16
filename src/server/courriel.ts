/**
 * Envoi d'un e-mail transactionnel (mot de passe oublié) par Resend. L'expéditeur (COURRIEL_FROM) doit être
 * sur un domaine vérifié dans le compte Resend : sans lui, rien ne part (pas d'adresse par défaut qui
 * appartiendrait à un autre compte).
 */
export async function envoyerCourriel(a: string, sujet: string, texte: string): Promise<boolean> {
  const cle = process.env.RESEND_API_KEY, de = process.env.COURRIEL_FROM;
  if (!cle || !de) { console.warn("[courriel] RESEND_API_KEY ou COURRIEL_FROM absente, e-mail non envoyé"); return false; }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: de, to: [a], subject: sujet, text: texte }),
  });
  if (!r.ok) console.error("[courriel] refus Resend", r.status);
  return r.ok;
}
