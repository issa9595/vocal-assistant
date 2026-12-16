import type { Metadata, Viewport } from "next";
import { Fredoka, Lexend } from "next/font/google";
import "./globals.css";
import { URL_PUBLIQUE } from "@/lib/site";

const titre = Fredoka({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-titre", display: "swap" });
const texte = Lexend({ subsets: ["latin"], weight: ["300", "400", "500"], variable: "--font-texte", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(URL_PUBLIQUE),
  title: { default: "Lumia, votre assistant de vie", template: "%s · Lumia" },
  description: "Dites une échéance à voix haute, Lumia trouve les étapes cachées et les place dans vos créneaux libres. Vous validez, rien ne s'écrit sans vous.",
  manifest: "/manifest.webmanifest",
  openGraph: { title: "Lumia, votre assistant de vie", description: "Dites ce qui vous attend, Lumia prépare le plan.", images: ["/icone-512.png"], locale: "fr_FR", type: "website" },
};

export const viewport: Viewport = { themeColor: "#f9f8ff", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Racine({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${titre.variable} ${texte.variable}`}>
      <body>{children}</body>
    </html>
  );
}
