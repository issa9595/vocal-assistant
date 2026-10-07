/**
 * @file dateHelpers.ts
 * @description Utilitaires de dates : bornes de périodes, validation, formatage
 *              et heure courante en Europe/Paris.
 */

export const addHours = (date: Date, hours: number): Date => {
  const d = new Date(date);
  d.setHours(d.getHours() + hours);
  return d;
};

export const startOfDay = (date: Date): Date => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const endOfDay = (date: Date): Date => {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
};

export const startOfWeek = (date: Date): Date => {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  d.setDate(d.getDate() + diff);
  return d;
};

export const endOfWeek = (date: Date): Date => {
  const d = startOfWeek(date);
  d.setDate(d.getDate() + 6);
  d.setHours(23, 59, 59, 999);
  return d;
};

export const startOfMonth = (date: Date): Date => {
  const d = new Date(date.getFullYear(), date.getMonth(), 1);
  d.setHours(0, 0, 0, 0);
  return d;
};

export const endOfMonth = (date: Date): Date => {
  const d = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  d.setHours(23, 59, 59, 999);
  return d;
};

export const isWithin = (date: Date, start: Date, end: Date): boolean =>
  date >= start && date <= end;

/**
 * Formate une heure pour l'affichage (ex: "14:30")
 */
export const formatTime = (date: Date): string =>
  date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Vrai si la valeur est un objet Date valide */
export const isValidDate = (date: unknown): date is Date =>
  date instanceof Date && !isNaN(date.getTime());

/** Chaîne de date ISO valide et de taille raisonnable (évite les valeurs absurdes). */
export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  return !isNaN(Date.parse(value));
}

/**
 * Calcule la date/heure actuelle en Europe/Paris et la retourne en ISO string
 * 
 * @returns ISO string de la date/heure actuelle en Europe/Paris (format: YYYY-MM-DDTHH:mm:ss+01:00 ou +02:00)
 */
export function getCurrentDateTimeEuropeParis(): string {
  const now = new Date();
  
  // Utiliser toLocaleString pour obtenir la date/heure en Europe/Paris
  const parisDateString = now.toLocaleString("en-US", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  
  // Parser la date formatée (format MM/DD/YYYY, HH:MM:SS)
  const [datePart, timePart] = parisDateString.split(", ");
  const [monthStr, dayStr, yearStr] = datePart.split("/");
  const [hourStr, minuteStr, secondStr] = timePart.split(":");
  
  // Obtenir l'offset de timezone pour Europe/Paris
  // Créer une date en UTC et en Europe/Paris pour calculer l'offset
  const utcDate = new Date(now.toLocaleString("en-US", { timeZone: "UTC" }));
  const parisDateObj = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  const offsetMs = parisDateObj.getTime() - utcDate.getTime();
  const offsetHours = Math.round(offsetMs / (1000 * 60 * 60));
  const offsetSign = offsetHours >= 0 ? "+" : "-";
  const offsetStr = `${offsetSign}${Math.abs(offsetHours).toString().padStart(2, "0")}:00`;
  
  // Construire la date ISO avec l'offset correct
  const isoString = `${yearStr}-${monthStr.padStart(2, "0")}-${dayStr.padStart(2, "0")}T${hourStr.padStart(2, "0")}:${minuteStr.padStart(2, "0")}:${secondStr.padStart(2, "0")}${offsetStr}`;
  
  return isoString;
}

