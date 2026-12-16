import type { MetadataRoute } from "next";
import { URL_PUBLIQUE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/connexion", "/ia", "/confidentialite", "/mentions-legales"].map((p) => ({ url: URL_PUBLIQUE + p, changeFrequency: "monthly" }));
}
