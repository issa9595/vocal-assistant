/**
 * @file speech.ts
 * @description Types de la reconnaissance vocale.
 */

/**
 * États possibles de la reconnaissance vocale
 * - "idle" : En attente, pas d'écoute
 * - "listening" : Écoute en cours
 * - "stopping" : fin demandée, le navigateur rend la fin de la phrase
 */
export type SpeechRecognitionStatus = "idle" | "listening" | "stopping";
