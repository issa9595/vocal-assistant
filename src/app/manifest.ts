import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lumia, votre assistant de vie", short_name: "Lumia", lang: "fr", start_url: "/app", display: "standalone",
    background_color: "#f9f8ff", theme_color: "#f9f8ff",
    icons: [{ src: "/icone-192.png", sizes: "192x192", type: "image/png" }, { src: "/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" }],
  };
}
