import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: ["/", "/mentions-legales", "/confidentialite", "/ia"], disallow: ["/app", "/api", "/admin", "/reinitialiser"] }], sitemap: "https://lumia.okavio.com/sitemap.xml" };
}
