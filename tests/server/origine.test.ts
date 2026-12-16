/** La défense contre les écritures venues d'un autre site (CSRF) : chaque cas doit casser un test s'il change. */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { ip, origineSure } from "@/server/http";

const req = (methode: string, entetes: Record<string, string>) => new NextRequest("https://lumia.issa.madayev.mds-nantes.fr/api/x", { method: methode, headers: entetes });

describe("origineSure", () => {
  it("POST sans Origin : refusé", () => expect(origineSure(req("POST", { host: "lumia.issa.madayev.mds-nantes.fr" }))).toBe(false));
  it("POST depuis un autre site : refusé", () => expect(origineSure(req("POST", { origin: "https://piege.example", host: "lumia.issa.madayev.mds-nantes.fr" }))).toBe(false));
  it("POST depuis un sous-domaine qui ressemble : refusé", () => expect(origineSure(req("POST", { origin: "https://lumia.issa.madayev.mds-nantes.fr.piege.example", host: "lumia.issa.madayev.mds-nantes.fr" }))).toBe(false));
  it("POST avec un Origin illisible : refusé", () => expect(origineSure(req("POST", { origin: "null", host: "lumia.issa.madayev.mds-nantes.fr" }))).toBe(false));
  it("DELETE depuis un autre site : refusé", () => expect(origineSure(req("DELETE", { origin: "https://piege.example", host: "lumia.issa.madayev.mds-nantes.fr" }))).toBe(false));
  it("POST depuis Lumia : accepté", () => expect(origineSure(req("POST", { origin: "https://lumia.issa.madayev.mds-nantes.fr", host: "lumia.issa.madayev.mds-nantes.fr" }))).toBe(true));
  it("derrière nginx, l'hôte transmis fait foi", () => expect(origineSure(req("POST", { origin: "https://lumia.issa.madayev.mds-nantes.fr", host: "lumia-app:3000", "x-forwarded-host": "lumia.issa.madayev.mds-nantes.fr" }))).toBe(true));
  it("GET : accepté (lecture seule)", () => expect(origineSure(req("GET", { origin: "https://piege.example", host: "lumia.issa.madayev.mds-nantes.fr" }))).toBe(true));
});

describe("ip (limites de débit)", () => {
  it("X-Real-IP, posé par Nginx Proxy Manager, fait foi", () => expect(ip(req("POST", { "x-real-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4, 203.0.113.7" }))).toBe("203.0.113.7"));
  it("CF-Connecting-IP, que le visiteur peut écrire, est ignoré", () => expect(ip(req("POST", { "cf-connecting-ip": "1.2.3.4", "x-real-ip": "203.0.113.7" }))).toBe("203.0.113.7"));
  it("sans X-Real-IP : le maillon ajouté par le proxy, pas celui du visiteur", () => expect(ip(req("POST", { "x-forwarded-for": "1.2.3.4, 203.0.113.7" }))).toBe("203.0.113.7"));
});
