export const schedulePath = "/raspored-trenera";

export type Trainer = { id: string; full_name: string };
export type Shift = {
  id: string;
  trainer_id: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  recurring_slot?: "morning" | "afternoon" | null;
};

export type FridayTrainer = "domagoj" | "luka";
export type ShiftRotation = {
  first_friday: string;
  friday_rotation_start?: string | null;
  friday_first_morning?: FridayTrainer;
};

export type ScheduleResult = { ok: boolean; message: string };

const dateFormat = new Intl.DateTimeFormat("hr-HR", { day: "numeric", month: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("hr-HR", { weekday: "long", timeZone: "UTC" });
const todayFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zagreb", dateStyle: "short" });

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

export function addDays(date: string, days: number) {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

export function mondayOf(date: string) {
  return addDays(date, -((new Date(date).getUTCDay() + 6) % 7));
}

export function today() {
  return todayFormat.format(new Date());
}

export function shortDate(date: string) {
  return dateFormat.format(new Date(date));
}

export function weekday(date: string) {
  return weekdayFormat.format(new Date(date));
}

export function weekHref(date: string) {
  return `${schedulePath}?tjedan=${date}`;
}

export function timeInSeconds(time: string) {
  const [hours, minutes, seconds = 0] = time.split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

export function formatHours(shifts: Shift[]) {
  const seconds = shifts.reduce((total, shift) => total + timeInSeconds(shift.end_time) - timeInSeconds(shift.start_time), 0);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}
