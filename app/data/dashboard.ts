import type { TrainingSession, Participant } from "../types/gym";
import type { IconName } from "../components/ui-icon";
export const DEFAULT_GROUP_CAPACITY = 6;
export const demoDate = { iso: "2026-11-17", full: "Utorak, 17. studenoga 2026.", short: "17. studenoga" };
const participants = (count: number): Participant[] => Array.from({ length: count }, (_, index) => ({ clientId: `klijent-${index + 1}`, attendance: "pending" }));
export const sessions: TrainingSession[] = [
  { id: "1", time: "16:00", end: "17:00", kind: "male-group", coachId: "domagoj", capacity: DEFAULT_GROUP_CAPACITY, schedule: { weekdays: [2, 4], time: "16:00" }, participants: participants(6), state: "upcoming" },
  { id: "2", time: "17:00", end: "18:00", kind: "female-group", coachId: "filip", capacity: DEFAULT_GROUP_CAPACITY, schedule: { weekdays: [2, 4], time: "17:00" }, participants: participants(7), state: "upcoming" },
  { id: "3", time: "18:00", end: "19:00", kind: "male-group", coachId: "luka", capacity: DEFAULT_GROUP_CAPACITY, schedule: { weekdays: [2, 4], time: "18:00" }, participants: participants(4), state: "upcoming" },
  { id: "4", time: "19:00", end: "20:00", kind: "individual", clientName: "Ivana Novak", coachId: "domagoj", participants: participants(1), state: "upcoming" },
];
export const dashboardSummary = { completed: 8, total: 12, activeClients: 148, newClients: 8, absences: 3, unpaidMemberships: 6, unpaidAmount: "360,00 €" };
export const stats: { title: string; value: string; note: string; icon: IconName; color: string }[] = [
  { title: "Današnji termini", value: String(dashboardSummary.total), note: `${dashboardSummary.completed} završenih · ${sessions.length} nadolazeća`, icon: "calendar", color: "bg-violet-50 dark:bg-violet-950 text-violet-600 dark:text-violet-300" },
  { title: "Aktivni klijenti", value: String(dashboardSummary.activeClients), note: `+${dashboardSummary.newClients} novih ovog mjeseca`, icon: "users", color: "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300" },
  { title: "Nedolasci", value: String(dashboardSummary.absences), note: "U posljednjih 7 dana", icon: "absent", color: "bg-orange-50 dark:bg-orange-950 text-orange-600 dark:text-orange-300" },
  { title: "Nenaplaćene članarine", value: String(dashboardSummary.unpaidMemberships), note: `Ukupno za naplatu: ${dashboardSummary.unpaidAmount}`, icon: "card", color: "bg-rose-50 dark:bg-rose-950 text-rose-600 dark:text-rose-300" },
];
