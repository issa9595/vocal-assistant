/**
 * @file index.ts
 * @description Barrel file pour l'export centralisé des composants.
 * 
 * Permet d'importer tous les composants depuis un seul point d'entrée :
 * import { AiFabButton, AiModal } from "@/components";
 */

export { AiFabButton } from "./AiFabButton";
export { AiModal } from "./AiModal";
export { DeleteAccountDialog } from "./DeleteAccountDialog";
export { DailyCalendar } from "./DailyCalendar";
export { WeekView } from "./WeekView";
export { MonthView } from "./MonthView";
export { ViewSelector } from "./ViewSelector";

