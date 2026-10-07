/**
 * @file clearLocalUserData.ts
 * @description Purge les données utilisateur présentes dans le navigateur.
 *
 * À appeler à la déconnexion et à la suppression de compte : sans cela, la
 * personne suivante sur le même navigateur verrait l'agenda et le chat du
 * compte précédent.
 */

import { useCalendarStore } from "@/store/useCalendarStore";
import { useChatStore } from "@/store/useChatStore";

/** Clé de l'ancien cache du chat, du temps où il était persisté en localStorage. */
const LEGACY_CHAT_KEY = "voice-planner-chat";

/**
 * Supprime le cache du chat laissé par les anciennes versions de l'app.
 * Le chat n'est plus persisté : cette clé ne serait sinon jamais nettoyée
 * chez quelqu'un qui ne se déconnecte pas.
 */
export function purgeLegacyCache(): void {
  try {
    localStorage.removeItem(LEGACY_CHAT_KEY);
  } catch {
    // localStorage indisponible (navigation privée stricte) : rien à purger.
  }
}

export function clearLocalUserData(): void {
  useCalendarStore.getState().reset();
  useChatStore.getState().reset();

  // Les anciennes versions stockaient l'agenda et le chat en localStorage.
  useCalendarStore.persist.clearStorage();
  purgeLegacyCache();
}
