import Link from "next/link";
import { sessionState, trainerLabel } from "../data/dashboard";
import { endTime, trainingLabels, type Occurrence } from "../kalendar/calendar";

export function ScheduleTable({ sessions, names, now, available, bookingsAvailable, shiftsAvailable, holiday }: {
  sessions: Occurrence[]; names: Map<string, string>; now: number; available: boolean; bookingsAvailable: boolean; shiftsAvailable: boolean;
  holiday?: string;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900" aria-labelledby="danasnji-termini">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5 dark:border-slate-700">
        <h2 id="danasnji-termini" className="font-semibold">Današnji raspored treninga</h2>
        <Link href="/kalendar" prefetch={false} className="text-sm font-semibold text-blue-700 underline underline-offset-2 dark:text-blue-300">Otvori kalendar</Link>
      </header>
      {!available ? <p role="status" className="p-5 text-sm text-slate-600 dark:text-slate-300">Termine trenutačno nije moguće učitati.</p>
        : !sessions.length ? <p className="p-5 text-sm text-slate-600 dark:text-slate-300">
          {holiday ? `${holiday} · nema treninga` : "Danas nema termina."}
        </p>
          : <div className="overflow-x-auto" role="region" aria-label="Tablica današnjih treninga" tabIndex={0}>
            <table className="w-full min-w-[37rem] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>{["Vrijeme", "Trening", "Trener", "Popunjenost", "Status"].map((label) => (
                  <th key={label} scope="col" className="px-4 py-3 font-semibold">{label}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sessions.map((session) => {
                  const state = sessionState(session, now);
                  return (
                    <tr key={session.key}>
                      <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">
                        {session.start_time.slice(0, 5)}–{endTime(session.start_time, session.duration_minutes)}
                      </td>
                      <td className="px-4 py-3">
                        {trainingLabels[session.kind]}
                        {session.kind === "individual" && session.member && (
                          <span className="block text-xs text-slate-600 dark:text-slate-300">{session.member.first_name} {session.member.last_name}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">{!shiftsAvailable && !session.trainer_id ? "Smjene nisu dostupne" : trainerLabel(session, names)}</td>
                      <td className={`px-4 py-3 tabular-nums ${session.bookedCount > session.capacity ? "font-semibold text-amber-800 dark:text-amber-300" : ""}`}>
                        {bookingsAvailable ? `${session.bookedCount}/${session.capacity}` : "—"}
                      </td>
                      <td className={`whitespace-nowrap px-4 py-3 text-xs font-medium ${state === "U tijeku"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : state === "Otkazano" ? "text-rose-700 dark:text-rose-300" : "text-slate-600 dark:text-slate-300"}`}>{state}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>}
    </section>
  );
}
