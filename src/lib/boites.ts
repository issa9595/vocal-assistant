/** Les fournisseurs de mail connus : serveur IMAP et page où créer un mot de passe d'application. */
export interface Fournisseur { id: string; nom: string; hote: string; aide?: string; domaines: string[] }
export const FOURNISSEURS: Fournisseur[] = [
  { id: "gmail", nom: "Gmail", hote: "imap.gmail.com", aide: "https://myaccount.google.com/apppasswords", domaines: ["gmail.com", "googlemail.com"] },
  { id: "icloud", nom: "iCloud", hote: "imap.mail.me.com", aide: "https://account.apple.com/account/manage", domaines: ["icloud.com", "me.com", "mac.com"] },
  { id: "outlook", nom: "Outlook, Hotmail", hote: "outlook.office365.com", aide: "https://account.live.com/proofs/AppPassword", domaines: ["outlook.com", "outlook.fr", "hotmail.com", "hotmail.fr", "live.com", "live.fr", "msn.com"] },
  { id: "yahoo", nom: "Yahoo", hote: "imap.mail.yahoo.com", aide: "https://login.yahoo.com/account/security", domaines: ["yahoo.com", "yahoo.fr"] },
  { id: "orange", nom: "Orange", hote: "imap.orange.fr", domaines: ["orange.fr", "wanadoo.fr"] },
  { id: "free", nom: "Free", hote: "imap.free.fr", domaines: ["free.fr"] },
  { id: "sfr", nom: "SFR", hote: "imap.sfr.fr", domaines: ["sfr.fr", "neuf.fr"] },
  { id: "laposte", nom: "La Poste", hote: "imap.laposte.net", domaines: ["laposte.net"] },
  { id: "gmx", nom: "GMX", hote: "imap.gmx.com", domaines: ["gmx.com", "gmx.fr"] },
];
/** Le fournisseur d'une adresse (« lea@gmail.com » → Gmail), ou null s'il faut saisir le serveur. */
export const fournisseurDe = (adresse: string) => FOURNISSEURS.find((f) => f.domaines.includes(adresse.split("@")[1]?.toLowerCase() ?? "")) ?? null;
/** Un nom de serveur, jamais une adresse IP ni un nom local. */
export const hoteValide = (h: string) => /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(h) && !/^\d+(\.\d+)+$/.test(h) && !/\.(local|internal|lan|home)$/i.test(h);
