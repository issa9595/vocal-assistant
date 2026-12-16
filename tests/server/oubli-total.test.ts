/** « Oublie tout » efface toute la mémoire sans retour : le serveur ne l'accepte que s'il a été dit. */
import { describe, expect, it } from "vitest";
import { oubliTotalDemande, QUESTION_OUBLI_TOTAL } from "@/server/gemini";

const sans = [] as { auteur: "moi" | "lumia"; texte: string }[];

describe("oubliTotalDemande", () => {
  it("« Oublie tout ce que tu sais sur moi » : accepté", () => expect(oubliTotalDemande("Oublie tout ce que tu sais sur moi", sans)).toBe(true));
  it("« Efface toute ta mémoire » : accepté", () => expect(oubliTotalDemande("Efface toute ta mémoire, tout", sans)).toBe(true));
  it("« Oublie tout ça, je me suis trompée de jour » : refusé", () => expect(oubliTotalDemande("Ah non, oublie tout ça, je me suis trompée de jour", sans)).toBe(false));
  it("« Laisse tomber, oublie tout » : refusé (pas un mot de mémoire)", () => expect(oubliTotalDemande("Laisse tomber, oublie tout", sans)).toBe(false));
  it("« Oui » juste après la question : accepté", () =>
    expect(oubliTotalDemande("Oui", [{ auteur: "moi", texte: "oublie tout" }, { auteur: "lumia", texte: QUESTION_OUBLI_TOTAL }])).toBe(true));
  it("« Oui » après une autre question : refusé", () =>
    expect(oubliTotalDemande("Oui", [{ auteur: "lumia", texte: "Voulez-vous ajouter ce rendez-vous ?" }])).toBe(false));
});
