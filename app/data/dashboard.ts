import type { IconName } from "@/app/components/ui-icon";
import { money } from "@/app/clanarine/billing";
import { buildWeek, type Occurrence } from "@/app/kalendar/calendar";
import { loadSessions, loadTemplates } from "@/app/kalendar/load-sessions";
import { loadHolidays } from "@/app/kalendar/holidays";
import { loadAll } from "@/app/lib/load-all";
import { loadEffectiveShifts } from "@/app/raspored-trenera/load-shifts";
import { mondayOf, timeInSeconds, type Shift, type Trainer } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";

export type DashboardStat = {
  title: string; value: string; note: string; icon: IconName; color: string; href: string;
};

type Supabase = Awaited<ReturnType<typeof createClient>>;

async function loadToday(supabase: Supabase, date: string) {
  const monday = mondayOf(date);
  const preparation = supabase.rpc("prepare_weekly_training_members", { target_monday: monday });
  const [templates, shifts, roster, prepared, holidays] = await Promise.all([
    loadTemplates(supabase),
    loadEffectiveShifts(supabase, date, date),
    supabase.rpc("schedule_trainers"),
    preparation,
    loadHolidays(supabase, date, date),
  ]);
  const stored = await loadSessions(supabase, date, date);
  const holiday = holidays.rows[0]?.name;
  const scheduleAvailable = !templates.error && !stored.error && !holidays.error;
  const sessions = scheduleAvailable && !holiday
    ? buildWeek(monday, templates.rows, stored.rows, shifts.rows).filter(({ session_date }) => session_date === date)
    : [];
  return {
    sessions, scheduleAvailable, holiday, shifts: shifts.rows, trainers: (roster.data ?? []) as Trainer[],
    shiftsAvailable: !shifts.error && !roster.error,
    bookingsAvailable: !prepared.error || prepared.error.code === "PGRST202",
  };
}

async function countAbsences(supabase: Supabase, date: string) {
  const start = `${date.slice(0, 7)}-01`;
  const [individual, group] = await Promise.all([
    supabase.from("training_sessions").select("id", { head: true, count: "exact" })
      .eq("kind", "individual").eq("is_cancelled", false).eq("attended", false).not("client_id", "is", null)
      .gte("session_date", start).lte("session_date", date),
    supabase.from("training_group_members").select("client_id, session:training_sessions!inner(id)", { head: true, count: "exact" })
      .eq("attended", false).eq("session.is_cancelled", false)
      .gte("session.session_date", start).lte("session.session_date", date),
  ]);
  return individual.error || group.error || individual.count === null || group.count === null
    ? null : individual.count + group.count;
}

async function sumDebt(supabase: Supabase, date: string) {
  const result = await loadAll<{ balance_cents: number }>((from, to) => supabase.from("membership_charge_balances")
    .select("balance_cents").gt("balance_cents", 0).lte("due_on", date).order("id").range(from, to));
  return result.error ? null : {
    count: result.rows.length,
    cents: result.rows.reduce((total, { balance_cents }) => total + balance_cents, 0),
  };
}

const localClock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: "Europe/Zagreb",
});

export function sessionState(session: Occurrence, now: number) {
  if (session.is_cancelled) return "Otkazano";
  const starts = timeInSeconds(session.start_time);
  if (now < starts) return "Predstoji";
  if (now < starts + session.duration_minutes * 60) return "U tijeku";
  return "Prošlo";
}

export function trainerLabel(session: Occurrence, names: Map<string, string>) {
  const ids = session.trainer_id ? [session.trainer_id] : session.eligibleTrainerIds;
  return ids.map((id) => names.get(id) ?? "Trener").join(", ") || "Bez dodijeljenog trenera";
}

export async function loadDashboard(date: string, showFinances: boolean) {
  const supabase = await createClient();
  const now = timeInSeconds(localClock.format(new Date()));
  const [schedule, active, regular, absences, debt] = await Promise.all([
    loadToday(supabase, date),
    supabase.from("clients").select("id", { head: true, count: "exact" }).eq("is_active", true),
    supabase.from("clients").select("id", { head: true, count: "exact" }).eq("is_active", true).eq("is_regular", true),
    countAbsences(supabase, date),
    showFinances ? sumDebt(supabase, date) : null,
  ]);
  const planned = schedule.sessions.filter(({ is_cancelled }) => !is_cancelled);
  const upcoming = planned.filter((session) => sessionState(session, now) === "Predstoji");
  const stats: DashboardStat[] = [
    { title: "Današnji termini", value: schedule.scheduleAvailable ? String(planned.length) : "—", icon: "calendar", href: "/kalendar",
      note: schedule.scheduleAvailable ? `${upcoming.length} predstoji · ${schedule.sessions.length - planned.length} otkazano` : "Raspored nije dostupan",
      color: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-200" },
    { title: "Aktivni klijenti", value: active.count === null ? "—" : String(active.count), icon: "users", href: "/klijenti",
      note: active.error ? "Podaci nisu dostupni" : regular.error ? "U evidenciji klijenata" : `${regular.count ?? 0} stalnih članova`,
      color: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" },
    { title: "Nedolasci", value: absences === null ? "—" : String(absences), icon: "absent", href: "/nedolasci",
      note: absences === null ? "Evidencija nije dostupna" : "Od početka mjeseca",
      color: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200" },
  ];
  if (showFinances) stats.push({
    title: "Dospjela dugovanja", value: debt ? money(debt.cents) : "—", icon: "card", href: "/clanarine",
    note: debt ? `${debt.count} nepodmirenih obračuna` : "Obračuni nisu dostupni",
    color: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  });
  return { ...schedule, now, stats, next: upcoming[0], shifts: [...schedule.shifts].sort((a: Shift, b: Shift) => a.start_time.localeCompare(b.start_time)) };
}
