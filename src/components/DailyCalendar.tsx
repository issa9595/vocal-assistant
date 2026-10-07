/**
 * @file DailyCalendar.tsx
 * @description Composant de vue journalière (daily view) pour le calendrier
 * 
 * Affiche une seule journée avec des créneaux horaires (00:00 à 23:00)
 * et positionne les événements verticalement selon leur heure de début/fin.
 * Mobile-first design avec navigation jour précédent/suivant.
 */

"use client";

import { useMemo } from "react";
import { useCalendarStore } from "@/store/useCalendarStore";
import { EventCard } from "@/components/calendar/EventCard";
import { DayEventsSummary } from "@/components/calendar/DayEventsSummary";
import type { CalendarEvent } from "@/types/calendar";

/**
 * Créneaux horaires de la journée (00:00 à 23:00)
 */
const HOURS = Array.from({ length: 24 }, (_, i) => i);

/**
 * Formate une heure en format HH:MM
 */
const formatHour = (hour: number): string => {
  return `${hour.toString().padStart(2, "0")}:00`;
};

/**
 * Calcule la position verticale d'un événement dans la timeline
 * @param start Heure de début de l'événement
 * @param dayStart Début de la journée (00:00)
 * @returns Position en pourcentage (0-100)
 */
const calculateEventPosition = (start: Date, dayStart: Date): number => {
  const startTime = start.getTime();
  const dayStartTime = dayStart.getTime();
  const dayEndTime = dayStartTime + 24 * 60 * 60 * 1000;
  
  if (startTime < dayStartTime) return 0;
  if (startTime >= dayEndTime) return 100;
  
  const elapsed = startTime - dayStartTime;
  const total = dayEndTime - dayStartTime;
  return (elapsed / total) * 100;
};

/**
 * Calcule la hauteur d'un événement en pourcentage
 * @param start Heure de début
 * @param end Heure de fin
 * @param dayStart Début de la journée
 * @returns Hauteur en pourcentage (0-100)
 */
const calculateEventHeight = (start: Date, end: Date, dayStart: Date): number => {
  const startTime = start.getTime();
  const endTime = end.getTime();
  const dayStartTime = dayStart.getTime();
  const dayEndTime = dayStartTime + 24 * 60 * 60 * 1000;
  
  // Limiter aux bornes de la journée
  const effectiveStart = Math.max(startTime, dayStartTime);
  const effectiveEnd = Math.min(endTime, dayEndTime);
  
  if (effectiveStart >= effectiveEnd) return 0;
  
  const duration = effectiveEnd - effectiveStart;
  const total = dayEndTime - dayStartTime;
  return (duration / total) * 100;
};

/**
 * Formate une date pour l'affichage (ex: "Lundi 11 décembre 2025")
 */
const formatDateHeader = (date: Date): string => {
  return date.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

/**
 * Composant DailyCalendar
 * Affiche une vue journalière avec créneaux horaires et événements
 */
export function DailyCalendar() {
  const {
    events,
    referenceDate,
    setReferenceDate,
    goToToday,
  } = useCalendarStore();

  // Calculer le début de la journée affichée (00:00)
  const dayStart = useMemo(() => {
    const date = new Date(referenceDate);
    date.setHours(0, 0, 0, 0);
    return date;
  }, [referenceDate]);

  // Calculer la fin de la journée affichée (23:59:59)
  const dayEnd = useMemo(() => {
    const date = new Date(dayStart);
    date.setHours(23, 59, 59, 999);
    return date;
  }, [dayStart]);

  // Filtrer les événements de la journée
  const dayEvents = useMemo(() => {
    return events.filter((event) => {
      const eventStart = event.start;
      const eventEnd = event.end;
      
      // Un événement est dans la journée s'il chevauche la journée
      return eventStart < dayEnd && eventEnd > dayStart;
    }).sort((a, b) => a.start.getTime() - b.start.getTime());
  }, [events, dayStart, dayEnd]);

  /**
   * Navigation vers le jour précédent
   */
  const goToPreviousDay = () => {
    const prevDay = new Date(dayStart);
    prevDay.setDate(prevDay.getDate() - 1);
    setReferenceDate(prevDay);
  };

  /**
   * Navigation vers le jour suivant
   */
  const goToNextDay = () => {
    const nextDay = new Date(dayStart);
    nextDay.setDate(nextDay.getDate() + 1);
    setReferenceDate(nextDay);
  };

  /**
   * Vérifie si la date affichée est aujourd'hui
   */
  const isToday = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return dayStart.getTime() === today.getTime();
  }, [dayStart]);

  return (
    <div className="
      flex flex-col md:flex-row
      h-full
      rounded-xl overflow-hidden
      glass glass-grain
      text-[var(--color-brand-black)]
      md:min-h-[70vh]
    ">
      {/* ========== HEADER DE NAVIGATION ========== */}
      <header
        aria-label="Navigation du jour"
        className="
          sticky top-0 z-10
          rounded-t-xl md:rounded-t-none md:rounded-l-xl
          glass-panel glass-grain glass-highlight
          border-b md:border-b-0 md:border-r
          border-[rgba(255,255,255,0.3)]
          px-3 md:px-4
          py-3 md:py-4
          md:w-48 lg:w-56
          md:flex-shrink-0
        "
      >
        {/* 
          Navigation responsive :
          MOBILE : date en haut, boutons côte à côte en bas
          DESKTOP (md+) : date en haut, boutons côte à côte en bas
        */}
        <div className="
          flex flex-col
          items-center md:items-start
          gap-3 md:gap-3
          mb-2 md:mb-4
        ">
          {/* Date actuelle - en haut */}
          <div className="w-full text-center md:text-left">
            <h2 className="
              text-base md:text-lg
              font-bold 
              text-[var(--color-brand-black)] 
              tracking-tight
              leading-tight
            ">
              {formatDateHeader(dayStart)}
            </h2>
            {isToday && (
              <p className="text-[10px] md:text-[10px] text-[var(--text-muted-accessible)] mt-0.5 font-medium">Aujourd'hui</p>
            )}
          </div>

          {/* Boutons de navigation - côte à côte en bas */}
          <div className="
            flex flex-row
            items-center
            justify-center md:justify-start
            gap-2 md:gap-2
            w-full
          ">
            {/* Bouton jour précédent */}
            <button
              onClick={goToPreviousDay}
              className="
                w-8 h-8 md:w-9 md:h-9
                rounded-full glass
                flex items-center justify-center
                hover:scale-110 hover:shadow-md
                text-[var(--color-brand-black)]
                transition-all duration-200
                cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]
                flex-shrink-0
              "
              aria-label="Jour précédent"
            >
              <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>

            {/* Bouton jour suivant */}
            <button
              onClick={goToNextDay}
              className="
                w-8 h-8 md:w-9 md:h-9
                rounded-full glass
                flex items-center justify-center
                hover:scale-110 hover:shadow-md
                text-[var(--color-brand-black)]
                transition-all duration-200
                cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]
                flex-shrink-0
              "
              aria-label="Jour suivant"
            >
              <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Bouton "Aujourd'hui" */}
        {!isToday && (
          <div className="flex justify-center mt-2">
            <button
              onClick={goToToday}
              style={{ borderTopColor: "rgba(244, 180, 200, 0.40)" }}
              className="
                inline-flex items-center gap-1.5
                text-[10px] font-semibold
                text-[var(--color-brand-black)]
                glass-pink
                px-3 py-1.5 rounded-full
                hover:scale-105
                transition-all duration-200
                cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]
              "
              aria-label="Revenir à aujourd'hui"
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
              Aujourd'hui
            </button>
          </div>
        )}
      </header>

      {/* ========== TIMELINE DES ÉVÉNEMENTS ========== */}
      <main
        aria-label="Planning journalier"
        className="
          flex-1
          overflow-y-auto
          md:flex md:flex-col
        "
      >
        {/* 
          Layout responsive :
          MOBILE : timeline seule, pleine largeur
          DESKTOP (md+) : timeline à gauche, résumé des événements à droite (optionnel)
        */}
        <div className="
          flex flex-col md:flex-row
          h-full
        ">
          {/* Colonne principale : Timeline */}
          <div className="
            flex-1 
            relative 
            px-4 md:px-6 lg:px-8
            py-2 md:py-4
            min-h-0
          ">
            {/* Container principal avec timeline absolue */}
            <div className="relative" style={{ minHeight: `${24 * 60}px` }}>
              {/* Lignes horaires (pour le visuel) */}
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  aria-label={formatHour(hour)}
                  className="
                    flex items-start
                    border-b border-[#3D3D3D1A]
                    absolute left-0 right-0
                  "
                  style={{
                    top: `${(hour / 24) * 100}%`,
                    height: `${(1 / 24) * 100}%`,
                    minHeight: "60px",
                  }}
                >
                  {/* Label de l'heure */}
                  <div aria-hidden="true" className="
                    w-16 md:w-20 lg:w-24
                    flex-shrink-0
                    pt-2
                  ">
                    <span className="text-xs md:text-sm text-[var(--text-muted-accessible)] font-medium">
                      {formatHour(hour)}
                    </span>
                  </div>

                  {/* Zone des événements (vide, les événements sont positionnés absolument) */}
                  <div className="flex-1 relative pt-2 min-h-[60px]" aria-hidden="true" />
                </div>
              ))}

              {/* Événements positionnés absolument dans la timeline */}
              <div className="
                absolute inset-0 
                left-16 md:left-20 lg:left-24
                right-0
              ">
              {dayEvents.map((event) => {
                const position = calculateEventPosition(event.start, dayStart);
                const height = calculateEventHeight(event.start, event.end, dayStart);
                
                return (
                  <EventCard
                    key={event.id}
                    event={event}
                    position={position}
                    height={height}
                  />
                );
              })}
              </div>
            </div>
          </div>

          {/* Colonne secondaire : Résumé des événements (desktop uniquement) */}
          <DayEventsSummary events={dayEvents} />
        </div>
      </main>
    </div>
  );
}


