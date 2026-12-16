import { describe, expect, it } from "vitest";
import { abonnementValide } from "@/server/push";

const cles = { p256dh: "p".repeat(80), auth: "a".repeat(20) };
describe("adresse d'abonnement : seulement les services de notification connus (pas de SSRF)", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://web.push.apple.com/QGz",
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://wns2-par02p.notify.windows.com/w/?token=x",
  ])("accepte %s", (endpoint) => expect(abonnementValide({ endpoint, keys: cles })).toBe(true));
  it.each([
    "https://10.0.0.5:8443/interne",
    "https://127.0.0.1/",
    "https://fcm.googleapis.com.pirate.fr/x",
    "https://evil.com/push.apple.com/x",
    "http://fcm.googleapis.com/fcm/send/abc",
  ])("refuse %s", (endpoint) => expect(abonnementValide({ endpoint, keys: cles })).toBe(false));
});
