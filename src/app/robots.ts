import type { MetadataRoute } from "next";
import { URL_PUBLIQUE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: ["/", "/mentions-legales", "/confidentialite", "/ia"], disallow: ["/app", "/api", "/admin", "/reinitialiser"] }], sitemap: `${URL_PUBLIQUE}/sitemap.xml` };
}
