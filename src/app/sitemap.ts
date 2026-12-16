import type { MetadataRoute } from "next";

const base = "https://lumia.okavio.com";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/connexion", "/ia", "/confidentialite", "/mentions-legales"].map((p) => ({ url: base + p, changeFrequency: "monthly" }));
}
