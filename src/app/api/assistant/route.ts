/**
 * @file route.ts
 * @description API Route pour l'assistant IA connecté à Gemini 2.5 Flash.
 *
 * Cette route reçoit les messages de l'utilisateur et utilise Gemini
 * avec function calling pour :
 * 1. Comprendre l'intention de l'utilisateur
 * 2. Générer une réponse en langage naturel
 * 3. Déclencher des actions sur l'agenda si nécessaire
 *
 * Le function calling permet à Gemini d'appeler des "fonctions" définies
 * (add_event, update_event, etc.) que nous interprétons côté client.
 */

import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import type { AssistantAction, AssistantResponse } from "@/types/assistant";
import { getCurrentDateTimeEuropeParis } from "@/lib/dateHelpers";
import { jsonError, readJsonBody, withAuth } from "@/lib/api/withAuth";
import { parseAssistantPayload } from "@/lib/assistant/payload";
import { buildSystemPrompt } from "@/lib/assistant/prompt";
import { extractAction, functionDeclarations } from "@/lib/assistant/tools";
import { getFallbackResponse } from "@/lib/assistant/fallback";
import {
  classifyGeminiError,
  defaultMessageForAction,
  handledErrorResponse,
} from "@/lib/assistant/responses";

/**
 * Configuration de l'API Gemini
 * La clé API doit être définie dans les variables d'environnement
 */
const API_KEY = process.env.GEMINI_API_KEY;

const genAI = API_KEY ? new GoogleGenAI({ apiKey: API_KEY }) : null;

/**
 * Route POST pour traiter les messages de l'utilisateur.
 *
 * Réservée aux utilisateurs connectés et limitée en débit : elle consomme
 * la clé Gemini (coûteuse).
 */
export const POST = withAuth(
  { label: "assistant", rateLimit: { key: "assistant", limit: 10, windowMs: 60_000 } },
  async ({ request }) => {
    // Validation stricte du body (types, tailles, bornes)
    const parsed = parseAssistantPayload(await readJsonBody(request));
    if (!parsed.ok) {
      return jsonError(parsed.error, 400);
    }
    const { userMessage, conversationHistory, currentEvents, viewMode, referenceDate } =
      parsed.payload;

    // Si l'API Gemini n'est pas configurée, utilise le fallback
    if (!genAI) {
      console.warn("⚠️ GEMINI_API_KEY non configurée, utilisation du mode fallback");
      return NextResponse.json(getFallbackResponse(userMessage));
    }

    try {
      const systemPrompt = buildSystemPrompt({
        events: currentEvents,
        viewMode,
        referenceDate,
        // Date/heure de référence : TOUJOURS calculée côté serveur
        // (le client ne doit pas pouvoir falsifier "maintenant").
        now: getCurrentDateTimeEuropeParis(),
      });

      const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [
        { role: "user", parts: [{ text: systemPrompt }] },
        {
          role: "model",
          parts: [{ text: "Compris ! Je suis prêt à aider l'utilisateur avec son calendrier." }],
        },
        ...conversationHistory.map((msg) => ({
          role: (msg.role === "user" ? "user" : "model") as "user" | "model",
          parts: [{ text: msg.content }],
        })),
        { role: "user", parts: [{ text: userMessage }] },
      ];

      const response = await genAI.models.generateContent({
        model: "gemini-2.5-flash",
        contents,
        config: {
          tools: [{ functionDeclarations }],
        },
      });

      let action: AssistantAction = { type: "none" };
      let message = response.text || "";

      const functionCall = response.functionCalls?.[0];
      if (functionCall) {
        action = extractAction({
          name: functionCall.name || "",
          args: (functionCall.args || {}) as Record<string, unknown>,
        });

        // Si le modèle n'a pas généré de texte, on en génère un
        if (message.trim() === "") {
          message = defaultMessageForAction(action);
        }
      }

      // Gemini répond parfois sans texte ni appel de fonction (appel mal formé,
      // filtre de sécurité…) : on le trace et on évite une bulle vide.
      if (message.trim() === "") {
        const candidate = response.candidates?.[0];
        console.warn(
          "[assistant] Réponse Gemini vide :",
          JSON.stringify({
            finishReason: candidate?.finishReason,
            finishMessage: candidate?.finishMessage,
            promptFeedback: response.promptFeedback,
          })
        );
        message = "Je n'ai pas réussi à traiter votre demande. Pouvez-vous la reformuler ?";
      }

      const assistantResponse: AssistantResponse = { message, action };
      return NextResponse.json(assistantResponse);
    } catch (error: unknown) {
      console.error("Erreur API assistant:", error);

      // Quota dépassé ou service surchargé : erreur expliquée à l'utilisateur
      const code = classifyGeminiError(error);
      if (code) {
        const { status, body } = handledErrorResponse(code);
        return NextResponse.json(body, { status });
      }

      // Autres erreurs : réponse gracieuse, en 200 pour ne pas casser le front
      const fallback: AssistantResponse = {
        message: "Désolé, j'ai rencontré une erreur. Pouvez-vous reformuler votre demande ?",
        action: { type: "none" },
      };
      return NextResponse.json(fallback);
    }
  }
);
