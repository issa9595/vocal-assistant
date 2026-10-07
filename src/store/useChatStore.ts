/**
 * @file useChatStore.ts
 * @description Store Zustand de la conversation avec l'assistant.
 *
 * Supabase est la source de vérité : la conversation courante est chargée à
 * la première ouverture de l'assistant, puis chaque message est envoyé à
 * l'API. Rien n'est persisté dans le navigateur.
 */

import { create } from "zustand";
import type { Message } from "@/types/chat";

/** Message tel que renvoyé par l'API (createdAt sérialisé en string JSON) */
interface ApiMessage {
  id: string;
  role: Message["role"];
  content: string;
  createdAt: string;
}

interface ChatStore {
  messages: Message[];
  conversationId: string | null;
  isHydrated: boolean; // Indique si la conversation a été chargée depuis Supabase

  addMessage: (message: Omit<Message, "id" | "createdAt">) => string;
  setConversationId: (id: string | null) => void;
  hydrateFromSupabase: () => Promise<void>;
  /** Oublie la conversation en mémoire (déconnexion) */
  reset: () => void;
}

const generateMessageId = () => `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export const useChatStore = create<ChatStore>()((set, get) => ({
  messages: [],
  conversationId: null,
  isHydrated: false,

  addMessage: (messageInput) => {
    const id = generateMessageId();
    const newMessage: Message = {
      ...messageInput,
      id,
      createdAt: new Date(),
    };

    set((state) => ({
      messages: [...state.messages, newMessage],
    }));

    // Enregistrer dans Supabase si une conversation existe
    const conversationId = get().conversationId;
    if (conversationId) {
      fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: newMessage.role,
          content: newMessage.content,
        }),
      })
        .then(async (response) => {
          if (!response.ok) {
            console.error("Erreur lors de l'enregistrement du message:", response.status);
            return;
          }
          const data = await response.json();
          // Remplacer l'ID local par celui de Supabase
          if (data.message?.id) {
            set((state) => ({
              messages: state.messages.map((msg) =>
                msg.id === id ? { ...msg, id: data.message.id } : msg
              ),
            }));
          }
        })
        .catch((error) => {
          console.error("Erreur lors de l'enregistrement du message:", error);
        });
    }

    return id;
  },

  setConversationId: (id) => {
    set({ conversationId: id });
  },

  /**
   * Charge la conversation courante et ses messages depuis Supabase
   */
  hydrateFromSupabase: async () => {
    if (get().isHydrated) {
      return; // Déjà chargée
    }

    try {
      const response = await fetch("/api/conversations/current");
      if (!response.ok) {
        console.error("Erreur lors du chargement des messages depuis Supabase");
        set({ isHydrated: true });
        return;
      }

      const data = await response.json();
      const messages: Message[] = (data.messages || [])
        .map((msg: ApiMessage) => ({
          id: msg.id,
          role: msg.role,
          content: msg.content,
          createdAt: new Date(msg.createdAt),
        }))
        .filter((msg: Message) => !isNaN(msg.createdAt.getTime()));

      set({
        messages,
        conversationId: data.conversation?.id || null,
        isHydrated: true,
      });
    } catch (error) {
      console.error("Erreur lors de l'hydratation depuis Supabase:", error);
      set({ isHydrated: true });
    }
  },

  reset: () => set({ messages: [], conversationId: null, isHydrated: false }),
}));
