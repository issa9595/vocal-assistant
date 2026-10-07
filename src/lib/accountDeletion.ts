/**
 * @file accountDeletion.ts
 * @description Logique de confirmation de la suppression de compte (AUTH-04).
 *
 * La suppression étant irréversible, l'UI n'accepte pas un simple « êtes-vous
 * sûr » : l'utilisateur doit retaper son adresse email. Ce module isole la
 * comparaison pour qu'elle soit testable sans monter le composant.
 */

/**
 * Indique si la saisie de confirmation correspond à l'adresse attendue.
 *
 * Tolérant sur la forme (espaces, casse) car il s'agit d'un geste de
 * confirmation délibérée, pas d'une authentification : exiger la casse exacte
 * ferait échouer des saisies légitimes sans rien ajouter à la sécurité.
 *
 * @param input Ce que l'utilisateur a tapé
 * @param expectedEmail L'adresse du compte connecté
 */
export function matchesConfirmation(input: string, expectedEmail: string): boolean {
  const expected = expectedEmail.trim().toLowerCase();
  if (expected.length === 0) return false;

  return input.trim().toLowerCase() === expected;
}
