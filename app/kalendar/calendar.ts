import { addDays, timeInSeconds, type Shift } from "@/app/raspored-trenera/schedule";
import type { ClientGender } from "@/app/klijenti/types";

export const calendarPath = "/kalendar";
export const defaultCapacity = 6;
export const trainingDurationMinutes = 60;
export const timePattern = "(?:[01][0-9]|2[0-3]):[0-5][0-9]";
export const trainingKinds = ["male-group", "female-group", "mixed-group", "individual"] as const;
export const trainingLabels = {
  "male-group": "Muški grupni trening",
  "female-group": "Ženski grupni trening",
  "mixed-group": "Mješoviti grupni trening",
  individual: "Individualni trening",
};

export type Kind = keyof typeof trainingLabels;
type Timing = { start_time: string; duration_minutes: number; capacity: number };

export type Template = Timing & { id: string; weekday: number; kind: Kind; valid_from: string; valid_until: string; series_id: string | null; archived_from: string | null };
export type Member = { id: string; first_name: string; last_name: string };

export type SelectableMember = Member & { gender: ClientGender | null };

export type StoredSession = Timing & {
  id: string;
  template_id: string | null;
  session_date: string;
  kind: Kind;
  trainer_id: string | null;
  client_id: string | null;
  is_cancelled: boolean;
};

export type WeeklyMember = { series_id: string; client_id: string; starts_on: string; ends_on: string | null };

export type GroupMember = { client_id: string; member: Member | null; attended?: boolean };

export function attendanceLabel(attended: boolean) {
  return attended ? "Došao/la" : "Nije došao/la";
}
export type CalendarSession = StoredSession & {
  member: Member | null; group_members: GroupMember[]; attended?: boolean; attendance_confirmed_at?: string | null;
};

export type Occurrence = Omit<CalendarSession, "id"> & {
  id: string | null;
  key: string;
  eligibleTrainerIds: string[];
  bookedCount: number;
};
export type SessionTarget = Pick<Occurrence, "id" | "template_id" | "session_date">;
export type Result = { ok: boolean; message: string; bookingCount?: number; weeklyCount?: number };

export const templateFields = "id, weekday, kind, start_time, duration_minutes, capacity, valid_from, valid_until, series_id, archived_from";
export const sessionFields = "id, template_id, session_date, kind, start_time, duration_minutes, capacity, trainer_id, client_id, is_cancelled";
export const memberFields = "id, first_name, last_name";

export function endTime(start: string, duration: number) {
  const minutes = timeInSeconds(start) / 60 + duration;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function eligibleTrainers(shifts: Shift[], date: string, start: string, duration: number) {
  const first = timeInSeconds(start);
  const last = first + duration * 60;
  const coverage = new Map<string, number>();

  for (const shift of shifts.filter((item) => item.shift_date === date)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))) {
    const coveredUntil = coverage.get(shift.trainer_id) ?? first;
    const shiftEnd = timeInSeconds(shift.end_time);
    if (timeInSeconds(shift.start_time) <= coveredUntil && shiftEnd > coveredUntil) {
      coverage.set(shift.trainer_id, shiftEnd);
    }
  }

  return [...coverage].filter(([, coveredUntil]) => coveredUntil >= last).map(([id]) => id);
}

export function templateApplies(template: Template, date: string) {
  return (template.valid_from === "-infinity" || template.valid_from <= date)
    && (template.valid_until === "infinity" || date < template.valid_until);
}

export function buildWeek(monday: string, templates: Template[], sessions: CalendarSession[], shifts: Shift[]): Occurrence[] {
  const keyFor = (templateId: string, date: string) => `${templateId}:${date}`;
  const templateById = new Map(templates.map((template) => [template.id, template]));
  const visibleSessions = sessions.filter(({ template_id, session_date }) => {
    const cutoff = template_id ? templateById.get(template_id)?.archived_from : undefined;
    return !cutoff || session_date < cutoff;
  });
  const exceptions = new Set(visibleSessions.flatMap(({ template_id, session_date }) => {
    if (!template_id) return [];
    return [keyFor(templateById.get(template_id)?.series_id ?? template_id, session_date)];
  }));
  const result: (Omit<Occurrence, "eligibleTrainerIds" | "bookedCount">)[] = visibleSessions.map((session) => ({
    ...session,
    key: session.template_id ? keyFor(session.template_id, session.session_date) : session.id,
  }));

  for (const template of templates) {
    const date = addDays(monday, template.weekday - 1);
    const key = keyFor(template.id, date);
    if (!templateApplies(template, date) || exceptions.has(keyFor(template.series_id ?? template.id, date))) continue;
    result.push({
      id: null, key, template_id: template.id, session_date: date, kind: template.kind,
      start_time: template.start_time, duration_minutes: template.duration_minutes,
      capacity: template.capacity, trainer_id: null, client_id: null, member: null, group_members: [], is_cancelled: false,
    });
  }

  return result
    .sort((a, b) => a.session_date.localeCompare(b.session_date) || a.start_time.localeCompare(b.start_time) || a.key.localeCompare(b.key))
    .map((session) => ({
      ...session,
      eligibleTrainerIds: eligibleTrainers(shifts, session.session_date, session.start_time, session.duration_minutes),
      bookedCount: session.kind === "individual" ? Number(Boolean(session.client_id)) : session.group_members.length,
    }));
}
