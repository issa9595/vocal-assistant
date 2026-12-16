/** La défense contre les écritures venues d'un autre site (CSRF) : chaque cas doit casser un test s'il change. */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { origineSure } from "@/server/http";

const req = (methode: string, entetes: Record<string, string>) => new NextRequest("https://lumia.okavio.com/api/x", { method: methode, headers: entetes });

describe("origineSure", () => {
  it("POST sans Origin : refusé", () => expect(origineSure(req("POST", { host: "lumia.okavio.com" }))).toBe(false));
  it("POST depuis un autre site : refusé", () => expect(origineSure(req("POST", { origin: "https://piege.example", host: "lumia.okavio.com" }))).toBe(false));
  it("POST depuis un sous-domaine qui ressemble : refusé", () => expect(origineSure(req("POST", { origin: "https://lumia.okavio.com.piege.example", host: "lumia.okavio.com" }))).toBe(false));
  it("POST avec un Origin illisible : refusé", () => expect(origineSure(req("POST", { origin: "null", host: "lumia.okavio.com" }))).toBe(false));
  it("DELETE depuis un autre site : refusé", () => expect(origineSure(req("DELETE", { origin: "https://piege.example", host: "lumia.okavio.com" }))).toBe(false));
  it("POST depuis Lumia : accepté", () => expect(origineSure(req("POST", { origin: "https://lumia.okavio.com", host: "lumia.okavio.com" }))).toBe(true));
  it("derrière nginx, l'hôte transmis fait foi", () => expect(origineSure(req("POST", { origin: "https://lumia.okavio.com", host: "lumia-app:3000", "x-forwarded-host": "lumia.okavio.com" }))).toBe(true));
  it("GET : accepté (lecture seule)", () => expect(origineSure(req("GET", { origin: "https://piege.example", host: "lumia.okavio.com" }))).toBe(true));
});
