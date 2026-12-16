/** Envoi d'un e-mail transactionnel (mot de passe oublié) par Resend, depuis noreply@okavio.com. */
export async function envoyerCourriel(a: string, sujet: string, texte: string): Promise<boolean> {
  const cle = process.env.RESEND_API_KEY;
  if (!cle) { console.warn("[courriel] RESEND_API_KEY absente, e-mail non envoyé"); return false; }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.COURRIEL_FROM || "Lumia <noreply@okavio.com>", to: [a], subject: sujet, text: texte }),
  });
  if (!r.ok) console.error("[courriel] refus Resend", r.status);
  return r.ok;
}
