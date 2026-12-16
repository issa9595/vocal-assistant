import { describe, expect, it } from "vitest";
import { citationDite, etablir, lireHeure, lireJour, normaliser, questionManque } from "@/lib/quand";
import { depuisMural } from "@/lib/temps";

const lundi = depuisMural("2026-11-09T10:00")!; // lundi 9 novembre 2026, 10 h à Paris
const dit = (...m: string[]) => m;

describe("lireJour (le serveur seul, sans valeur du modèle)", () => {
  it.each([
    ["jeudi", "2026-11-12"], ["jeudi à 17h", "2026-11-12"], ["vendredi prochain", "2026-11-13"],
    ["lundi", "2026-11-16"], ["demain", "2026-11-10"], ["après-demain", "2026-11-11"],
    ["aujourd'hui", "2026-11-09"], ["ce soir", "2026-11-09"], ["le 21/11", "2026-11-21"],
    ["le 3 décembre", "2026-12-03"], ["dans 3 jours", "2026-11-12"], ["Mardi", "2026-11-10"],
    ["jeudi 19", "2026-11-19"], ["jeudi de la semaine prochaine", "2026-11-19"], ["le 30", "2026-11-30"],
    ["le 1er décembre", "2026-12-01"],
  ])("%s → %s", (c, attendu) => expect(lireJour(c, lundi)).toBe(attendu));

  it.each(["dans trois semaines", "la semaine prochaine", "le mois prochain", "bientôt", "ce week-end", "", "chez le dentiste", "jeudi dernier", "le 2/11", "jeudi 13 novembre"])(
    "trop vague, passé ou incohérent : %s", (c) => expect(lireJour(c, lundi)).toBeNull());
});

describe("lireHeure", () => {
  it.each([
    ["17h", "17:00"], ["17 h 30", "17:30"], ["14h30", "14:30"], ["17:45", "17:45"], ["midi", "12:00"],
    ["minuit", "00:00"], ["8h et demie", "08:30"], ["9 h et quart", "09:15"], ["10h moins le quart", "09:45"],
    ["18 heures", "18:00"], ["huit heures du soir", "20:00"], ["à 3h de l'après-midi", "15:00"], ["jeudi à 17h", "17:00"],
    ["dix-sept heures trente", "17:30"], ["midi trente", "12:30"], ["neuf heures quinze", "09:15"],
    ["quinze heures quarante-cinq", "15:45"], ["minuit trente", "00:30"], ["demain soir à 8h", "20:00"],
  ])("%s → %s", (c, attendu) => expect(lireHeure(c)).toBe(attendu));

  it.each(["jeudi", "", "25h", "ce matin", "dans 2 heures"])("pas d'heure : %s", (c) => expect(lireHeure(c)).toBeNull());
});

describe("citationDite", () => {
  const dits = ["J'ai le dentiste Jeudi à 17h"];
  it("mot pour mot, sans casse", () => expect(citationDite("jeudi à 17h", dits)).toBe(true));
  it("reformulé avec les mêmes mots qui se suivent", () => expect(citationDite("jeudi 17h", dits)).toBe(true));
  it("inventé", () => expect(citationDite("lundi", dits)).toBe(false));
  it("vide", () => expect(citationDite("", dits)).toBe(false));
  it("pas un bout de mot", () => expect(citationDite("di", ["lundi"])).toBe(false));
  it("pas recomposé à partir de mots épars", () => expect(citationDite("le 3 décembre", ["J'ai 3 enfants", "en décembre je pars"])).toBe(false));
  it("pas à cheval sur deux messages", () => expect(citationDite("vendredi 18h", ["vendredi", "18h"])).toBe(false));
  it("alphabets non latins", () => expect(citationDite("Анна", ["Моя сестра Анна"])).toBe(true));
});

describe("etablir : la valeur du modèle, vérifiée contre ce qui a été dit", () => {
  it("dentiste sans date : rien, même si le modèle invente lundi 9 h", () =>
    expect(etablir({ jour: "2026-11-16", jour_cite: "lundi", heure: "09:00", heure_cite: "9h" }, dit("J'ai un rendez-vous chez le dentiste"), lundi)).toEqual({ jour: null, heure: null }));
  it("demain soir à 8h : le modèle dit 20 h, c'est gardé", () =>
    expect(etablir({ jour: "2026-11-10", jour_cite: "demain", heure: "20:00", heure_cite: "à 8h" }, dit("Dîner chez Paul demain soir à 8h"), lundi)).toEqual({ jour: "2026-11-10", heure: "20:00" }));
  it("jeudi 19 : gardé", () =>
    expect(etablir({ jour: "2026-11-19", jour_cite: "jeudi 19", heure: "15:00", heure_cite: "15h" }, dit("Banque jeudi 19 à 15h"), lundi)).toEqual({ jour: "2026-11-19", heure: "15:00" }));
  it("jeudi de la semaine prochaine : gardé", () =>
    expect(etablir({ jour: "2026-11-19", jour_cite: "jeudi de la semaine prochaine", heure: "15:00", heure_cite: "15h" }, dit("Coiffeur jeudi de la semaine prochaine à 15h"), lundi).jour).toBe("2026-11-19"));
  it("dix-sept heures trente : gardé", () =>
    expect(etablir({ jour: "2026-11-10", jour_cite: "demain", heure: "17:30", heure_cite: "dix-sept heures trente" }, dit("Kiné demain à dix-sept heures trente"), lundi).heure).toBe("17:30"));
  it("« 30 » cité seul : gardé", () =>
    expect(etablir({ jour: "2026-11-30", jour_cite: "30", heure: "15:00", heure_cite: "15h" }, dit("Notaire le 30 à 15h"), lundi).jour).toBe("2026-11-30"));
  it("le 30 : gardé", () =>
    expect(etablir({ jour: "2026-11-30", jour_cite: "le 30", heure: "15:00", heure_cite: "15h" }, dit("Notaire le 30 à 15h"), lundi).jour).toBe("2026-11-30"));
  it("vendredi prochain : le 13 comme le 20 sont admis", () => {
    expect(etablir({ jour: "2026-11-20", jour_cite: "vendredi prochain", heure: "09:00", heure_cite: "9h" }, dit("banque vendredi prochain à 9h"), lundi).jour).toBe("2026-11-20");
    expect(etablir({ jour: "2026-11-13", jour_cite: "vendredi prochain", heure: "09:00", heure_cite: "9h" }, dit("banque vendredi prochain à 9h"), lundi).jour).toBe("2026-11-13");
    expect(etablir({ jour: "2026-11-27", jour_cite: "vendredi prochain", heure: "09:00", heure_cite: "9h" }, dit("banque vendredi prochain à 9h"), lundi).jour).toBeNull();
  });
  it("jour qui ne colle pas au jour nommé : refusé", () =>
    expect(etablir({ jour: "2026-11-13", jour_cite: "jeudi", heure: "17:00", heure_cite: "17h" }, dit("dentiste jeudi à 17h"), lundi)).toEqual({ jour: null, heure: "17:00" }));
  it("heure qui ne colle pas : refusée", () =>
    expect(etablir({ jour: "2026-11-12", jour_cite: "jeudi", heure: "18:00", heure_cite: "17h" }, dit("dentiste jeudi à 17h"), lundi).heure).toBeNull());
  it("minutes dites qui ne collent pas : refusées", () =>
    expect(etablir({ jour_cite: "jeudi", heure: "17:00", heure_cite: "17h30" }, dit("jeudi à 17h30"), lundi).heure).toBeNull());
  it("sans valeur du modèle, le serveur lit", () =>
    expect(etablir({ jour_cite: "mardi 14h30" }, dit("mardi 14h30"), lundi)).toEqual({ jour: "2026-11-10", heure: "14:30" }));
  it("réponse en plusieurs messages", () =>
    expect(etablir({ jour_cite: "vendredi", heure_cite: "18h" }, dit("Kiné à prévoir", "vendredi", "18h"), lundi)).toEqual({ jour: "2026-11-13", heure: "18:00" }));
  it("dans 2 heures : pas une heure", () =>
    expect(etablir({ jour: "2026-11-09", jour_cite: "aujourd'hui", heure: "12:00", heure_cite: "dans 2 heures" }, dit("aujourd'hui dans 2 heures"), lundi).heure).toBeNull());
  it("valeur du modèle d'un autre type : refusée", () =>
    expect(etablir({ jour: 20261112 as unknown as string, jour_cite: "jeudi" }, dit("jeudi 17h"), lundi).jour).toBeNull());
  it.each(["17h", "17:00", "17:00:00", "2026-11-12T17:00", "5pm"])("heure du modèle écrite « %s » : 17:00 (citation qui fait foi)", (h) =>
    expect(etablir({ jour: "2026-11-12", jour_cite: "jeudi", heure: h, heure_cite: "17h" }, dit("J'ai le dentiste jeudi à 17h"), lundi)).toEqual({ jour: "2026-11-12", heure: "17:00" }));
  it("jour du modèle écrit avec l'heure : la date suffit", () =>
    expect(etablir({ jour: "2026-11-12T17:00", jour_cite: "jeudi", heure: "17:00", heure_cite: "17h" }, dit("jeudi 17h"), lundi).jour).toBe("2026-11-12"));
  it("heure du modèle lisible mais fausse : refusée même avec une citation juste", () =>
    expect(etablir({ jour: "2026-11-12", jour_cite: "jeudi", heure: "18h", heure_cite: "17h" }, dit("jeudi 17h"), lundi).heure).toBeNull());
});

describe("normaliser", () => {
  it("garde les alphabets et distingue les emoji retirés du texte", () => {
    expect(normaliser("Proche : Анна")).not.toBe(normaliser("Proche : 王芳"));
    expect(normaliser("Éléonore")).toBe("eleonore");
  });
});

describe("questionManque", () => {
  it("demande ce qui manque, et seulement ça", () => {
    expect(questionManque("le dentiste", { jour: true, heure: true })).toMatch(/quel jour et à quelle heure/);
    expect(questionManque("le dentiste", { jour: false, heure: true })).toMatch(/: à quelle heure \?$/);
  });
});
