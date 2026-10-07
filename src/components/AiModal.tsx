/**
 * @file AiModal.tsx
 * @description Modale plein écran pour l'assistant vocal IA connecté à Gemini.
 * 
 * Cette modale contient:
 * - Un header avec titre et bouton de fermeture
 * - Un historique de conversation (chat bubbles)
 * - Une barre de contrôle vocale avec bouton micro
 * 
 * La modale est connectée à:
 * - L'API Gemini pour les réponses intelligentes
 * - Le store Zustand pour les actions sur l'agenda
 */

"use client";

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition";
import { useCalendarStore } from "@/store/useCalendarStore";
import { useChatStore } from "@/store/useChatStore";
import { callAssistantAPI } from "@/services/assistantApi";
import { executeAssistantAction } from "@/lib/assistant/executeAction";
import { isValidDate } from "@/lib/dateHelpers";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { StatusIndicator } from "@/components/chat/StatusIndicator";
import { SuggestionChip } from "@/components/chat/SuggestionChip";
import { MicrophoneButton } from "@/components/chat/MicrophoneButton";
import LumiaMarkLogo from "@/components/LumiaMarkLogo";
import type { GeminiRequestPayload } from "@/types/assistant";

/**
 * Props du composant AiModal
 */
interface AiModalProps {
  /** Contrôle l'affichage de la modale */
  isOpen: boolean;
  /** Callback pour fermer la modale */
  onClose: () => void;
}

/**
 * Composant AiModal
 * 
 * Modale plein écran (mobile) contenant l'interface de conversation vocale.
 * Connectée à Gemini 2.5 Flash pour les réponses intelligentes et
 * au store Zustand pour les actions sur l'agenda.
 */
export function AiModal({ isOpen, onClose }: AiModalProps) {
  // ========== ÉTATS ==========
  
  // État de chargement pendant l'envoi à l'assistant
  const [isLoading, setIsLoading] = useState(false);
  
  // État de chargement initial (hydratation depuis Supabase)
  const [isLoadingInitial, setIsLoadingInitial] = useState(true);

  // Référence pour le scroll automatique
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Référence sur la modale pour le focus trap
  const modalRef = useRef<HTMLDivElement>(null);

  // Référence sur l'élément focalisé avant l'ouverture (pour la restauration)
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // ========== STORE ZUSTAND ==========
  const {
    events,
    createEvents,
    updateEvent,
    deleteEvent,
    viewMode,
    referenceDate,
  } = useCalendarStore();

  const {
    messages,
    conversationId: currentConversationId,
    addMessage,
    setConversationId,
    hydrateFromSupabase,
  } = useChatStore();

  /**
   * Callback appelé quand la reconnaissance vocale produit un résultat
   * Envoie le message à l'API Gemini et exécute les actions retournées
   */
  const handleSpeechResult = useCallback(async (transcript: string) => {
    // S'assurer qu'on a une conversation
    let conversationId = currentConversationId;
    if (!conversationId) {
      // Créer une nouvelle conversation si nécessaire
      try {
        const response = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: null }),
        });
        if (response.ok) {
          const data = await response.json();
          conversationId = data.conversation.id;
          setConversationId(conversationId);
        }
      } catch (error) {
        console.error("Erreur lors de la création de la conversation:", error);
      }
    }

    // Ajout du message utilisateur via le store (qui synchronise automatiquement avec Supabase)
    // Le store vérifie conversationId et synchronise si présent
    addMessage({
      role: "user",
      content: transcript,
    });
    setIsLoading(true);

    try {
      const payload: GeminiRequestPayload = {
        userMessage: transcript,
        conversationHistory: messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        currentEvents: events
          .filter((evt) => isValidDate(evt.start) && isValidDate(evt.end))
          .map((evt) => ({
            id: evt.id,
            title: evt.title,
            start: evt.start.toISOString(),
            end: evt.end.toISOString(),
          })),
        viewMode,
        referenceDate: isValidDate(referenceDate) ? referenceDate.toISOString() : new Date().toISOString(),
      };

      const response = await callAssistantAPI(payload);

      // Erreur gérée (quota, service surchargé) : on affiche son message, sans action
      const result = response.error
        ? { ok: true as const }
        : await executeAssistantAction(response.action, {
            events,
            createEvents,
            updateEvent,
            deleteEvent,
          });

      // Si l'action n'a pas abouti, on le dit au lieu de la confirmation du modèle
      addMessage({
        role: "assistant",
        content: result.ok ? response.message : result.message,
      });
    } catch (error) {
      console.error("Erreur lors de l'appel à l'assistant:", error);

      addMessage({
        role: "assistant",
        content:
          error instanceof Error && error.message
            ? error.message
            : "Désolé, une erreur s'est produite. Veuillez réessayer.",
      });
    } finally {
      setIsLoading(false);
    }
  }, [messages, events, viewMode, referenceDate, createEvents, updateEvent, deleteEvent, currentConversationId, addMessage, setConversationId]);

  // ========== CHARGEMENT INITIAL DEPUIS SUPABASE ==========
  
  /**
   * Charge la conversation actuelle et ses messages depuis Supabase
   * PATTERN ALIGNÉ : Même logique que pour le calendrier (hydrateFromSupabase)
   */
  useEffect(() => {
    if (!isOpen) return; // Ne charger que quand la modale est ouverte
    
    const loadConversation = async () => {
      setIsLoadingInitial(true);
      try {
        // Utiliser la méthode d'hydratation du store (comme pour le calendrier)
        await hydrateFromSupabase();
      } catch (error) {
        console.error("Erreur lors du chargement de la conversation:", error);
      } finally {
        setIsLoadingInitial(false);
      }
    };
    
    loadConversation();
  }, [isOpen, hydrateFromSupabase]);

  // ========== HOOK RECONNAISSANCE VOCALE ==========
  
  const {
    status,
    isSupported,
    toggleListening,
    errorMessage,
  } = useSpeechRecognition(handleSpeechResult);

  // ========== EFFETS ==========

  /**
   * Scroll automatique vers le bas quand de nouveaux messages arrivent
   */
  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isLoading]);

  /**
   * Focus trap + Escape pour fermer la modale
   * Sauvegarde le focus précédent et le restaure à la fermeture
   */
  useEffect(() => {
    if (!isOpen) {
      previousFocusRef.current?.focus();
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement;

    // Focus sur le premier élément interactif de la modale
    const focusable = modalRef.current?.querySelector<HTMLElement>(
      'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])'
    );
    focusable?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;

      const modal = modalRef.current;
      if (!modal) return;
      const elements = Array.from(
        modal.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, [tabindex]:not([tabindex="-1"])'
        )
      );
      if (elements.length === 0) return;
      const first = elements[0];
      const last = elements[elements.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus(); }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  /**
   * Empêche le scroll du body quand la modale est ouverte
   */
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Ne rien rendre si la modale est fermée
  if (!isOpen) return null;

  return (
    <div
      ref={modalRef}
      className="
        app-shell
        fixed inset-0 z-50
        aurora-bg
        flex flex-col
      "
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      aria-describedby="modal-description"
    >
      {/* ========== HEADER DE LA MODALE ========== */}
      <header className="
        flex items-center justify-between
        px-4 py-4
        border-b border-[rgba(255,255,255,0.3)]
        glass-panel glass-grain glass-highlight
      ">
        <div aria-label="Lumia" id="modal-title">
          <LumiaMarkLogo height={36} />
        </div>
        <span id="modal-description" className="sr-only">Assistant vocal Lumia</span>

        {/* Bouton de fermeture */}
        <button
          onClick={onClose}
          className="
            w-10 h-10 rounded-full
            flex items-center justify-center
            cursor-pointer
            text-[var(--text-secondary-accessible)]
            hover:text-[var(--color-brand-black)]
            hover:bg-[rgba(255,255,255,0.45)]
            transition-all duration-200
            focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]
          "
          aria-label="Fermer l'assistant"
        >
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      </header>

      {/* ========== ZONE DE CONVERSATION ========== */}
      <main className="flex-1 overflow-y-auto p-4" aria-label="Conversation" aria-busy={isLoadingInitial || isLoading}>
        {/* Indicateur de chargement initial */}
        {isLoadingInitial && (
          <div className="flex flex-col items-center justify-center h-full" role="status" aria-label="Chargement de l'historique">
            <div className="w-8 h-8 border-2 border-[var(--color-brand-pink)] border-t-transparent rounded-full animate-spin mb-2" aria-hidden="true" />
            <p className="text-sm text-[var(--text-secondary-accessible)]">Chargement de l'historique...</p>
          </div>
        )}
        
        {/* Message d'accueil si pas encore de messages (et pas en chargement) */}
        {!isLoadingInitial && messages.length === 0 && (
          <div className="
            flex flex-col items-center justify-center
            h-full text-center px-6
          ">
            <div className="
              w-20 h-20 rounded-full
              bg-[linear-gradient(135deg,#f4b4c830_0%,#fcecd330_100%)]
              flex items-center justify-center
              mb-4
            ">
              <svg
                className="w-10 h-10 text-(--color-brand-pink)"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"
                />
              </svg>
            </div>
            <h3 className="text-lg font-medium text-(--color-brand-black) mb-2">
              Bonjour ! Je suis votre assistant.
            </h3>
            <p className="text-sm text-[var(--text-secondary-accessible)] max-w-xs mb-4">
              Appuyez sur le bouton micro et parlez pour commencer.
            </p>
            
            {/* Suggestions d'actions */}
            <p className="sr-only" id="suggestions-label">Exemples de commandes vocales</p>
            <div className="flex flex-wrap gap-2 justify-center mt-2" aria-labelledby="suggestions-label">
              <SuggestionChip text="Ajoute une réunion à 14h" />
              <SuggestionChip text="Qu'est-ce que j'ai aujourd'hui ?" />
              <SuggestionChip text="Marque la réunion comme terminée" />
            </div>
          </div>
        )}

        {/* Liste des messages */}
        <div role="log" aria-live="polite" aria-label="Messages de la conversation" className="flex flex-col gap-3">
          {messages.map((message) => (
            <MessageBubble key={message.id} message={message} />
          ))}

          {/* Indicateur de chargement de la réponse */}
          {isLoading && (
            <div className="flex items-start gap-2 max-w-[85%]" role="status" aria-label="L'assistant réfléchit…">
              <div className="
                px-4 py-3 rounded-2xl rounded-bl-md
                glass glass-highlight text-(--color-brand-black)
              ">
                <div className="flex gap-1" aria-hidden="true">
                  <span className="w-2 h-2 bg-(--color-brand-pink) rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                  <span className="w-2 h-2 bg-(--color-brand-pink) rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                  <span className="w-2 h-2 bg-(--color-brand-pink) rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                </div>
              </div>
            </div>
          )}

          {/* Élément invisible pour le scroll automatique */}
          <div ref={messagesEndRef} aria-hidden="true" />
        </div>
      </main>

      {/* ========== BARRE DE CONTRÔLE VOCALE ========== */}
      <footer className="
        px-4 py-6
        border-t border-[rgba(255,255,255,0.3)]
        glass-panel glass-grain
      ">
        {/* Affichage de l'erreur si présente */}
        {errorMessage && (
          <p role="alert" className="text-sm text-[var(--color-error)] text-center mb-3">
            {errorMessage}
          </p>
        )}

        {/* Indicateur de statut */}
        <StatusIndicator status={status} isSupported={isSupported} />

        {/* Bouton micro */}
        <div className="flex justify-center mt-4">
          <MicrophoneButton
            status={status}
            isSupported={isSupported}
            onClick={toggleListening}
          />
        </div>

        {/* Aide contextuelle */}
        <p className="text-xs text-[var(--text-muted-accessible)] text-center mt-4">
          {isSupported
            ? "Appuyez pour parler • Appuyez à nouveau pour arrêter"
            : "Votre navigateur ne supporte pas la reconnaissance vocale"
          }
        </p>
      </footer>
    </div>
  );
}


