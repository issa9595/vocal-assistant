import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { fournisseurDe, hoteValide } from "@/lib/boites";

process.env.LUMIA_CLE_CONNEXIONS = randomBytes(32).toString("base64");

describe("coffre des mots de passe d'application", async () => {
  const { chiffrer, dechiffrer } = await import("@/server/coffre");
  it("chiffre et rend le même texte ; deux chiffrements diffèrent", () => {
    const a = chiffrer("abcd efgh ijkl mnop"), b = chiffrer("abcd efgh ijkl mnop");
    expect(a).not.toBe(b);
    expect(a).not.toContain("abcd");
    expect(dechiffrer(a)).toBe("abcd efgh ijkl mnop");
  });
  it("une enveloppe modifiée est refusée", () => {
    const [v, iv, tag, corps] = chiffrer("secret").split(".");
    const abime = Buffer.from(corps, "base64"); abime[0] ^= 1;
    expect(() => dechiffrer([v, iv, tag, abime.toString("base64")].join("."))).toThrow();
  });
});

describe("serveurs de mail : jamais une adresse interne (SSRF)", async () => {
  const { ipInterne, extrait } = await import("@/server/mails");
  it.each(["10.0.0.5", "127.0.0.1", "192.168.1.1", "172.20.0.3", "169.254.169.254", "100.64.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "2002:a00:1::1"])("%s est interne", (ip) => expect(ipInterne(ip)).toBe(true));
  it.each(["142.250.27.108", "17.42.251.41", "2a00:1450:400c:c06::6d"])("%s est publique", (ip) => expect(ipInterne(ip)).toBe(false));
  it("un nom de serveur, jamais une IP ni un nom local", () => {
    expect(hoteValide("imap.gmail.com")).toBe(true);
    for (const h of ["10.0.0.5", "localhost", "imap.local", "lumia-db", "x"]) expect(hoteValide(h)).toBe(false);
  });
  it("reconnaît le fournisseur d'une adresse", () => {
    expect(fournisseurDe("lea@gmail.com")?.hote).toBe("imap.gmail.com");
    expect(fournisseurDe("lea@Hotmail.FR")?.id).toBe("outlook");
    expect(fournisseurDe("lea@entreprise.fr")).toBeNull();
  });
  it("l'extrait enlève les citations et la signature, et se borne", () => {
    const t = "Bonjour,\nRDV jeudi 10h.\n> ancien message\n> encore\n-- \nJean Dupont\n06 00 00 00 00";
    expect(extrait(t)).toBe("Bonjour,\nRDV jeudi 10h.");
    expect(extrait("a".repeat(5000)).length).toBe(1500);
  });
});
