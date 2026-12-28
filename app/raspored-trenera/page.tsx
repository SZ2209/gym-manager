import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { AppShell } from "@/app/components/app-shell";
import { requireTrainer } from "@/app/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { loadEffectiveShifts } from "./load-shifts";
import { WeekSchedule } from "./week-schedule";
import { addDays, isDate, mondayOf, schedulePath, shortDate, today, weekHref, type ShiftRotation, type Trainer } from "./schedule";

export const metadata: Metadata = { title: "Gym Manager | Raspored trenera" };

type Props = { searchParams: Promise<{ tjedan?: string | string[] }> };
const linkClass = "rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-blue-50 dark:border-slate-700 dark:hover:bg-blue-950";

async function ScheduleContent({ searchParams }: Props) {
  const [user, params] = await Promise.all([requireTrainer(), searchParams]);
  const currentDate = today();
  const requestedMonday = isDate(params.tjedan) ? mondayOf(params.tjedan) : "";
  const monday = isDate(requestedMonday) && isDate(addDays(requestedMonday, 6))
    ? requestedMonday : mondayOf(currentDate);
  const sunday = addDays(monday, 6);
  const startYear = monday.slice(0, 4);
  const endYear = sunday.slice(0, 4);
  const previous = addDays(monday, -7);
  const next = addDays(monday, 7);
  const supabase = await createClient();
  const [roster, schedule, rotation] = await Promise.all([
    supabase.rpc("schedule_trainers"),
    loadEffectiveShifts(supabase, monday, sunday),
    supabase.from("trainer_shift_rotation").select("*").maybeSingle(),
  ]);
  const error = roster.error ?? schedule.error;

  return (
    <AppShell user={user}>
      <main id="sadrzaj" className="mx-auto max-w-[1500px] space-y-6 px-5 py-8 sm:px-8 lg:py-10 xl:px-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Raspored trenera</h1>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold tabular-nums">{shortDate(monday)}{startYear !== endYear ? ` ${startYear}.` : ""} – {shortDate(sunday)} {endYear}.</h2>
          <nav aria-label="Navigacija po tjednima" className="flex flex-wrap gap-2">
            {isDate(previous) && <Link className={linkClass} href={weekHref(previous)}>← Prethodni</Link>}
            <Link className={linkClass} href={schedulePath}>Ovaj tjedan</Link>
            {isDate(next) && isDate(addDays(next, 6)) && <Link className={linkClass} href={weekHref(next)}>Sljedeći →</Link>}
          </nav>
        </div>
        {error ? (
          <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
            {["PGRST205", "PGRST202", "42P01"].includes(error.code)
              ? "Modul rasporeda još nije postavljen u Supabaseu."
              : "Raspored nije moguće učitati. Osvježite stranicu i pokušajte ponovno."}
          </p>
        ) : (
          <WeekSchedule key={monday} monday={monday} currentDate={currentDate} trainers={roster.data as Trainer[]}
            shifts={schedule.rows} rotation={rotation.data as ShiftRotation | null} canManage={user.role === "administrator"} />
        )}
      </main>
    </AppShell>
  );
}

export default function SchedulePage(props: Props) {
  return (
    <Suspense fallback={<p role="status" className="p-8 text-sm">Učitavanje rasporeda trenera…</p>}>
      <ScheduleContent {...props} />
    </Suspense>
  );
}
