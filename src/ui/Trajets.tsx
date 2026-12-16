"use client";
import { useEffect, useState } from "react";
import { api } from "./api";

type Transport = "voiture" | "velo" | "pied";
const NOMS: Record<Transport, string> = { voiture: "Voiture", velo: "Vélo", pied: "À pied" };

/** « Domicile et trajets » (page Compte) : le point de départ des trajets et le moyen de transport. */
export function Trajets() {
  const [etat, setEtat] = useState<{ actif: boolean; domicile: string; transport: Transport; trouve: string | null } | null>(null);
  const [trouve, setTrouve] = useState<string | null>(null);
  const [domicile, setDomicile] = useState("");
  const [transport, setTransport] = useState<Transport>("voiture");
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  useEffect(() => {
    api<{ actif: boolean; domicile: string; transport: Transport; trouve: string | null }>("/api/trajets")
      .then((r) => { setEtat(r); setDomicile(r.domicile); setTransport(r.transport); setTrouve(r.trouve); }).catch(() => setEtat(null));
  }, []);
  if (!etat) return null;

  async function enregistrer(e: React.FormEvent) {
    e.preventDefault();
    if (envoi) return;
    setEnvoi(true); setProbleme(null); setAnnonce(null);
    try {
      const r = await api<{ domicile: string; trouve: string | null }>("/api/trajets", { methode: "PUT", corps: { domicile, transport } });
      setTrouve(r.trouve);
      setAnnonce(r.trouve ? "Enregistré. Les trajets de vos moments sont recalculés." : "Domicile retiré : plus de calcul de trajet.");
    } catch (x) { setProbleme((x as Error).message); }
    finally { setEnvoi(false); }
  }
  return (
    <section className="carte" aria-labelledby="titre-trajets" style={{ marginTop: 18 }}>
      <h2 id="titre-trajets" className="t" style={{ fontSize: 18, margin: 0 }}>Domicile et trajets</h2>
      <p className="gris" style={{ fontSize: 14, marginTop: 4 }}>Donnez un lieu à vos moments : Lumia calcule le trajet depuis chez vous et vous prévient quand il faut partir. Votre position n&apos;est jamais suivie.</p>
      {!etat.actif ? <p className="info">Le calcul des trajets arrive très bientôt.</p> : (
        <form onSubmit={enregistrer}>
          <label className="champ"><span>Adresse du domicile</span><input value={domicile} onChange={(x) => { setDomicile(x.target.value); setProbleme(null); }} maxLength={200} placeholder="12 rue des Lilas, 44000 Nantes" autoComplete="street-address" /></label>
          {trouve && domicile ? (
            <p className="gris" style={{ fontSize: 13, marginTop: 6 }}>
              Compris comme : <b style={{ fontWeight: 500, color: "var(--nuit)" }}>{trouve}</b>
              {/^[^,\d]+,\s*[^,]+$/.test(trouve) ? " (seulement la ville : ajoutez le numéro et la rue pour un trajet juste)" : null}
            </p>
          ) : null}
          <fieldset className="champ choix-transport">
            <legend>Vous vous déplacez</legend>
            {(Object.keys(NOMS) as Transport[]).map((t) => (
              <label key={t} className={transport === t ? "actif" : undefined}><input type="radio" name="transport" value={t} checked={transport === t} onChange={() => setTransport(t)} />{NOMS[t]}</label>
            ))}
          </fieldset>
          <button className="btn plein" style={{ marginTop: 14, width: "100%" }} aria-disabled={envoi}>{envoi ? "Un instant…" : "Enregistrer"}</button>
        </form>
      )}
      {annonce ? <p className="info" role="status">{annonce}</p> : null}
      {probleme ? <p className="erreur" role="alert">{probleme}</p> : null}
    </section>
  );
}
