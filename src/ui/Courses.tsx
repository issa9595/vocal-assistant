"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "./api";
import { ICONES, ONGLETS } from "./Icones";
import { euros, moisLong } from "@/lib/budget";

export interface Article { id: string; texte: string; coche: boolean; cree: string }

/** L'aperçu du budget sur l'accueil : le mois en cours face au budget. Rien tant qu'aucune dépense ni budget. */
export function ApercuBudget() {
  const [d, setD] = useState<{ total: number; budget: number | null; mois: string } | null>(null);
  useEffect(() => { api<{ total: number; budget: number | null; mois: string }>("/api/budget").then(setD).catch(() => setD(null)); }, []);
  if (!d || (!d.total && !d.budget)) return null;
  const depasse = !!d.budget && d.total > d.budget;
  return (
    <>
      <h2 className="titre-sec">Budget</h2>
      <div className="lst">
        <Link className="lst-l" href="/app/budget">
          <span className="tuile">{ONGLETS.budget}</span>
          <span className="tx"><b>{euros(d.total)}{d.budget ? ` sur ${euros(d.budget)}` : " dépensés"}</b><small className={depasse ? "a" : undefined}>{d.budget ? (depasse ? `Dépassé de ${euros(d.total - d.budget)}` : `Il reste ${euros(d.budget - d.total)} en ${moisLong(d.mois).split(" ")[0]}`) : `En ${moisLong(d.mois).split(" ")[0]}`}</small></span>
          <span className="chev" aria-hidden="true">›</span>
        </Link>
      </div>
    </>
  );
}

/** L'aperçu de l'accueil : combien d'articles à acheter, et les premiers. Rien tant que la liste est vide. */
export function ApercuCourses() {
  const [articles, setArticles] = useState<Article[] | null>(null);
  useEffect(() => { api<{ articles: Article[] }>("/api/courses").then((r) => setArticles(r.articles)).catch(() => setArticles([])); }, []);
  const a = articles?.filter((x) => !x.coche) ?? [];
  if (!a.length) return null;
  const apercu = a.slice(0, 3).map((x) => x.texte).join(", ") + (a.length > 3 ? "…" : "");
  return (
    <>
      <h2 className="titre-sec">Courses</h2>
      <div className="lst">
        <Link className="lst-l" href="/app/courses">
          <span className="tuile">{ICONES.panier}</span>
          <span className="tx"><b>{a.length} article{a.length > 1 ? "s" : ""} à acheter</b><small>{apercu}</small></span>
          <span className="chev" aria-hidden="true">›</span>
        </Link>
      </div>
    </>
  );
}
