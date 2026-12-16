import { NextResponse, type NextRequest } from "next/server";

/**
 * Transmet à l'espace privé le chemin demandé : sans session, la connexion y ramène ensuite (un favori
 * vers une journée ou une proposition ne retombe plus sur l'accueil). Aucune décision d'accès ici.
 */
export function proxy(req: NextRequest) {
  const h = new Headers(req.headers);
  h.set("x-lumia-chemin", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers: h } });
}

export const config = { matcher: ["/app/:path*"] };
