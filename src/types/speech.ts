/**
 * @file speech.ts
 * @description Types de la reconnaissance vocale.
 */

/**
 * États possibles de la reconnaissance vocale
 * - "idle" : En attente, pas d'écoute
 * - "listening" : Écoute en cours
 * - "processing" : Traitement de la transcription
 * - "error" : Erreur survenue
 */
export type SpeechRecognitionStatus = "idle" | "listening" | "processing" | "error";
