import { describe, expect, it } from "vitest";
import { isAuthBypassEnabled } from "@/lib/devAuthBypass";

describe("isAuthBypassEnabled", () => {
  it("s'active en développement avec AUTH_BYPASS=true", () => {
    expect(isAuthBypassEnabled({ NODE_ENV: "development", AUTH_BYPASS: "true" })).toBe(true);
  });

  it("n'est JAMAIS honoré en production, même si la variable est posée", () => {
    expect(isAuthBypassEnabled({ NODE_ENV: "production", AUTH_BYPASS: "true" })).toBe(false);
  });

  it.each([undefined, "", "false", "1", "TRUE"])(
    "reste inactif si la variable ne vaut pas exactement « true » (%s)",
    (value) => {
      expect(isAuthBypassEnabled({ NODE_ENV: "development", AUTH_BYPASS: value })).toBe(false);
    }
  );
});
