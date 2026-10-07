/**
 * @file chat.ts
 * @description Types de la conversation avec l'assistant.
 */

/**
 * Rôle d'un message dans la conversation
 * - "user" : Message envoyé par l'utilisateur (transcription vocale)
 * - "assistant" : Réponse générée par l'IA
 */
export type MessageRole = "user" | "assistant";

/**
 * Structure d'un message dans l'historique de conversation
 *
 * @property id - Identifiant unique du message (pour la clé React)
 * @property role - Rôle de l'émetteur (utilisateur ou assistant)
 * @property content - Contenu textuel du message
 * @property createdAt - Horodatage de création du message
 */
export interface Message {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: Date;
}
