import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { AppShell } from "@/app/components/app-shell";
import { requireTrainer } from "@/app/lib/auth";
import { loadAll } from "@/app/lib/load-all";
import { createClient } from "@/utils/supabase/server";
import { loadEffectiveShifts } from "@/app/raspored-trenera/load-shifts";
import { addDays, isDate, mondayOf, shortDate, today, type Trainer } from "@/app/raspored-trenera/schedule";
import { buildWeek, calendarPath, memberFields, type Member, type SelectableMember, type WeeklyMember } from "./calendar";
import { loadSessions, loadTemplates } from "./load-sessions";
import { loadHolidays } from "./holidays";
import { CalendarWeek } from "./calendar-week";

export const metadata: Metadata = { title: "Gym Manager | Kalendar" };

type Props = { searchParams: Promise<{ tjedan?: string | string[] }> };
const navigationButton = "rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-blue-950";

async function loadMembers(supabase: Awaited<ReturnType<typeof createClient>>) {
  const query = (fields: string, from: number, to: number) => supabase.from("clients").select(fields).eq("is_active", true)
    .order("last_name").order("first_name").order("id").range(from, to);
  const members = await loadAll<SelectableMember>((from, to) =>
    query(`${memberFields}, gender`, from, to).overrideTypes<SelectableMember[], { merge: false }>());
  if (members.error?.code !== "42703") return { ...members, memberGenderUnavailable: false };

  const fallback = await loadAll<Member>((from, to) =>
    query(memberFields, from, to).overrideTypes<Member[], { merge: false }>());
  return { ...fallback, rows: fallback.rows.map((member) => ({ ...member, gender: null })), memberGenderUnavailable: true };
}


async function CalendarContent({ searchParams }: Props) {
  const [user, { tjedan }] = await Promise.all([requireTrainer(), searchParams]);
  const currentDate = today();
  const requestedMonday = isDate(tjedan) ? mondayOf(tjedan) : "";
  const monday = isDate(requestedMonday) && isDate(addDays(requestedMonday, 6))
    ? requestedMonday : mondayOf(currentDate);
  const sunday = addDays(monday, 6);
  const previous = addDays(monday, -7);
  const next = addDays(monday, 7);
  const startYear = monday.slice(0, 4);
  const endYear = sunday.slice(0, 4);
  const supabase = await createClient();
  const canManage = user.role === "administrator";
  const preparation = await supabase.rpc("prepare_weekly_training_members", { target_monday: monday });
  const weeklyAvailable = !preparation.error;
  const [templates, sessions, shifts, roster, members, weekly, holidays] = await Promise.all([
    loadTemplates(supabase),
    loadSessions(supabase, monday, sunday),
    loadEffectiveShifts(supabase, monday, sunday),
    supabase.rpc("schedule_trainers"),
    loadMembers(supabase),
    weeklyAvailable ? loadAll<WeeklyMember>((from, to) => supabase.from("training_weekly_members")
      .select("series_id, client_id, starts_on, ends_on").lte("starts_on", sunday)
      .or(`ends_on.is.null,ends_on.gt.${monday}`).order("id").range(from, to))
      : { rows: [], error: null },
    loadHolidays(supabase, monday, sunday),
  ]);
  const calendarError = templates.error ?? sessions.error ?? holidays.error;
  const trainerError = shifts.error ?? roster.error;
  const error = calendarError ?? trainerError;

  return (
    <AppShell user={user}>
      <main id="sadrzaj" className="mx-auto max-w-[1500px] space-y-6 px-5 py-8 sm:px-8 lg:py-10 xl:px-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Kalendar</h1>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold tabular-nums">
            {shortDate(monday)}{startYear !== endYear ? ` ${startYear}.` : ""} – {shortDate(sunday)} {endYear}.
          </h2>
          <nav aria-label="Navigacija po tjednima" className="flex flex-wrap gap-2">
            {isDate(previous) && <Link prefetch={false} className={navigationButton} href={`${calendarPath}?tjedan=${previous}`}>← Prethodni</Link>}
            <Link prefetch={false} className={navigationButton} href={calendarPath}>Ovaj tjedan</Link>
            {isDate(next) && isDate(addDays(next, 6)) && <Link prefetch={false} className={navigationButton} href={`${calendarPath}?tjedan=${next}`}>Sljedeći →</Link>}
          </nav>
        </div>
        {(weekly.error || (preparation.error && preparation.error.code !== "PGRST202")) && (
          <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Tjedne upise nije moguće učitati. Osvježite kalendar prije promjene rezervacija.
          </p>
        )}
        {error ? (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
            {["PGRST205", "PGRST202", "PGRST200", "42703", "42P01"].includes(error.code)
              ? calendarError ? "Migracija kalendara još nije primijenjena u Supabaseu." : "Raspored trenera još nije dostupan u Supabaseu."
              : "Kalendar nije moguće učitati. Osvježite stranicu i pokušajte ponovno."}
          </p>
        ) : (
          <CalendarWeek key={monday} monday={monday} currentDate={currentDate}
            templates={templates.rows} sessions={buildWeek(monday, templates.rows, sessions.rows, shifts.rows)}
            trainers={roster.data as Trainer[]} shifts={shifts.rows}
            members={members.rows} membersUnavailable={Boolean(members.error)}
            memberGenderUnavailable={members.memberGenderUnavailable} canManage={canManage}
            weeklyMembers={weekly.rows} weeklyAvailable={weeklyAvailable && !weekly.error} holidays={holidays.rows} />
        )}
      </main>
    </AppShell>
  );
}

export default function CalendarPage(props: Props) {
  return (
    <Suspense fallback={<p role="status" className="p-8 text-sm">Učitavanje kalendara…</p>}>
      <CalendarContent {...props} />
    </Suspense>
  );
}
