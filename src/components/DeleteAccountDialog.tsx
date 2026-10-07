"use client";

/**
 * @file DeleteAccountDialog.tsx
 * @description Suppression de compte (AUTH-04, RGPD art. 17) : bouton déclencheur
 * + boîte de dialogue de confirmation.
 *
 * L'action étant irréversible, la confirmation exige de retaper son adresse email
 * (cf. matchesConfirmation) plutôt qu'un simple clic sur « Confirmer ».
 *
 * Note d'implémentation : les classes .glass-grain et .glass-highlight posent
 * `position: relative` et écrasent les utilitaires de position de Tailwind.
 * L'overlay `fixed` n'en porte donc aucune ; seul le panneau interne est en glass.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { clearLocalUserData } from "@/lib/clearLocalUserData";
import { matchesConfirmation } from "@/lib/accountDeletion";

export function DeleteAccountDialog() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // L'adresse sert de phrase de confirmation : on la charge à l'ouverture.
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    createClient()
      .auth.getUser()
      .then(({ data }) => {
        if (!cancelled) setEmail(data.user?.email ?? "");
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  function close() {
    setIsOpen(false);
    setConfirmation("");
    setError(null);
  }

  // Échap ferme la boîte, sauf pendant la suppression (on ne masque pas une
  // opération en cours).
  useEffect(() => {
    if (!isOpen) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || isDeleting) return;
      setIsOpen(false);
      setConfirmation("");
      setError(null);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isDeleting]);

  async function handleDelete() {
    setIsDeleting(true);
    setError(null);

    try {
      const response = await fetch("/api/account", { method: "DELETE" });

      if (!response.ok) {
        setError(
          response.status === 429
            ? "Trop de tentatives. Réessayez dans une heure."
            : "La suppression a échoué. Votre compte est intact, réessayez."
        );
        setIsDeleting(false);
        return;
      }

      // Le compte est supprimé : aucune de ses données ne doit rester dans ce navigateur.
      clearLocalUserData();

      router.push("/accueil");
      router.refresh();
    } catch {
      setError("Connexion impossible. Votre compte est intact, réessayez.");
      setIsDeleting(false);
    }
  }

  const canDelete = matchesConfirmation(confirmation, email) && !isDeleting;

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        title="Supprimer mon compte"
        aria-label="Supprimer mon compte"
        className="
          w-9 h-9
          flex items-center justify-center
          rounded-full
          cursor-pointer
          text-[var(--text-muted-accessible)]
          hover:text-[var(--color-error)]
          hover:bg-[var(--color-error-surface)]
          transition-all duration-200
        "
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <line x1="10" y1="11" x2="10" y2="17" />
          <line x1="14" y1="11" x2="14" y2="17" />
        </svg>
      </button>

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
        >
          <button
            aria-label="Fermer"
            onClick={close}
            disabled={isDeleting}
            className="absolute inset-0 bg-[rgba(61,61,61,0.35)] cursor-default"
          />

          <div className="
            glass-panel
            relative
            w-full max-w-md
            rounded-2xl
            p-6 md:p-8
            flex flex-col gap-5
          ">
            <div className="flex flex-col gap-2">
              <h2
                id="delete-account-title"
                className="text-xl font-semibold text-[var(--color-brand-black)]"
              >
                Supprimer votre compte
              </h2>
              <p className="text-sm text-[var(--text-secondary-accessible)]">
                Cette action est définitive. Seront effacés immédiatement :
              </p>
              <ul className="text-sm text-[var(--text-secondary-accessible)] flex flex-col gap-1 pl-4 list-disc">
                <li>tous vos évènements de calendrier</li>
                <li>toutes vos conversations et messages avec Lumia</li>
                <li>votre compte et vos identifiants de connexion</li>
              </ul>
              <p className="text-sm text-[var(--text-secondary-accessible)]">
                Rien ne sera conservé et rien ne pourra être restauré.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="delete-account-confirmation"
                className="text-sm text-[var(--color-brand-black)]"
              >
                Pour confirmer, saisissez{" "}
                <span className="font-semibold break-all">{email}</span>
              </label>
              <input
                id="delete-account-confirmation"
                type="email"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                disabled={isDeleting}
                autoComplete="off"
                className="
                  w-full
                  rounded-xl
                  px-4 py-2.5
                  bg-[rgba(255,255,255,0.5)]
                  border border-[var(--border-subtle)]
                  text-[var(--color-brand-black)]
                  outline-none
                  focus:border-[var(--focus-ring)]
                  focus:ring-2 focus:ring-[var(--focus-ring)]
                "
              />
            </div>

            {error && (
              <p
                role="alert"
                className="
                  text-sm text-[var(--color-error)]
                  bg-[var(--color-error-surface)]
                  rounded-xl px-4 py-2.5
                "
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-3">
              <button
                onClick={close}
                disabled={isDeleting}
                className="
                  px-4 py-2.5
                  rounded-xl
                  text-sm
                  cursor-pointer
                  text-[var(--text-secondary-accessible)]
                  hover:bg-[rgba(255,255,255,0.5)]
                  transition-colors duration-200
                  disabled:opacity-50 disabled:cursor-not-allowed
                "
              >
                Annuler
              </button>
              <button
                onClick={handleDelete}
                disabled={!canDelete}
                className="
                  px-4 py-2.5
                  rounded-xl
                  text-sm font-semibold
                  cursor-pointer
                  text-white
                  bg-[var(--color-error)]
                  hover:opacity-90
                  transition-opacity duration-200
                  disabled:opacity-40 disabled:cursor-not-allowed
                "
              >
                {isDeleting ? "Suppression…" : "Supprimer définitivement"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
