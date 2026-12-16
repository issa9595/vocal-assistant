"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "./api";

/** Formulaire d'accès : envoi JSON, erreur affichée, redirection au succès. */
export function Formulaire({ action, vers, bouton, children, succes }: { action: string; vers?: string; bouton: string; children: ReactNode; succes?: string }) {
  const [probleme, setProbleme] = useState<string | null>(null);
  const [fini, setFini] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const corps: Record<string, unknown> = Object.fromEntries(f.entries());
    if (f.has("accord")) corps.accord = true;
    setEnvoi(true); setProbleme(null);
    try { await api(action, { corps }); if (vers) window.location.href = vers; else setFini(true); }
    catch (x) { setProbleme((x as Error).message); }
    finally { setEnvoi(false); }
  }
  if (fini && succes) return <p className="info">{succes}</p>;
  return (
    <form onSubmit={envoyer} noValidate>
      {children}
      {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
      <button className="btn plein gros" style={{ marginTop: 20 }} disabled={envoi}>{envoi ? "Un instant…" : bouton}</button>
    </form>
  );
}
