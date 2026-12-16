import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import "@/app/globals.css";
import { Ecoute } from "@/ui/Ecoute";

/** Les deux entrées de l'accueil (« Parler à Lumia », « ou écrire ») qui ouvrent la feuille d'écoute. */
function Entrees() {
  const [mode, setMode] = useState<null | "voix" | "texte">(null);
  return (
    <div className="ecran">
      <button className="btn plein gros" onClick={() => setMode("voix")}>Parler à Lumia</button>
      <button className="ou" onClick={() => setMode("texte")}>ou écrire</button>
      {mode ? <Ecoute mode={mode} fermer={() => setMode(null)} /> : null}
    </div>
  );
}
createRoot(document.getElementById("r")!).render(<StrictMode><Entrees /></StrictMode>);
