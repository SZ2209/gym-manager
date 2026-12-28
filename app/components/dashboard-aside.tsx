import Link from "next/link";
import { trainerLabel } from "../data/dashboard";
import { trainingLabels, type Occurrence } from "../kalendar/calendar";
import type { Shift } from "../raspored-trenera/schedule";

export function DashboardAside({ next, shifts, names, shiftsAvailable, scheduleAvailable }: {
  next?: Occurrence; shifts: Shift[]; names: Map<string, string>; shiftsAvailable: boolean; scheduleAvailable: boolean;
}) {
  return (
    <aside className="space-y-4" aria-label="Današnji treneri i idući termin">
      <section className="rounded-2xl bg-blue-200 p-5 text-blue-950 dark:bg-blue-300" aria-labelledby="sljedeci-termin">
        <h2 id="sljedeci-termin" className="font-semibold">Sljedeći termin</h2>
        {next ? <>
          <p className="mt-3 text-3xl font-semibold tabular-nums">{next.start_time.slice(0, 5)}</p>
          <p className="mt-1 text-sm text-blue-950">{trainingLabels[next.kind]}</p>
          {(shiftsAvailable || next.trainer_id) && <p className="mt-1 text-sm text-blue-950">{trainerLabel(next, names)}</p>}
        </> : <p className="mt-2 text-sm text-blue-950">{scheduleAvailable ? "Danas nema nadolazećih termina." : "Raspored nije dostupan."}</p>}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900" aria-labelledby="danasnje-smjene">
        <h2 id="danasnje-smjene" className="font-semibold">Današnje smjene</h2>
        {!shiftsAvailable ? <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Smjene nisu dostupne.</p>
          : shifts.length ? (
            <ul className="mt-2 divide-y divide-slate-200 text-sm dark:divide-slate-700">
              {shifts.map((shift) => (
                <li key={shift.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-medium">{names.get(shift.trainer_id) ?? "Trener"}</span>
                  <span className="tabular-nums text-slate-600 dark:text-slate-300">{shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Danas nema smjena.</p>}
        <Link href="/raspored-trenera" className="mt-3 inline-block text-sm font-semibold text-blue-700 underline underline-offset-2 dark:text-blue-300">
          Otvori raspored trenera
        </Link>
      </section>
    </aside>
  );
}
