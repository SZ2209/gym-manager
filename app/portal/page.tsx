import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { StudioLogo } from "@/app/components/studio-logo";
import { ThemeSwitcher } from "@/app/components/theme-switcher";
import { billingDate, billingMonth, isPlan, money, planLabels } from "@/app/clanarine/billing";
import { endTime, trainingLabels, type Kind } from "@/app/kalendar/calendar";
import { loadHolidays, type Holiday } from "@/app/kalendar/holidays";
import { signOut } from "@/app/login/actions";
import { addDays, isDate, mondayOf, shortDate, weekday } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";
import { getPortalAccess } from "./access";
import { PortalBookingForm } from "./forms";

export const metadata: Metadata = { title: "Fit Studio DV | Portal za klijente" };
type Props = { searchParams: Promise<{ tjedan?: string }> };
type Slot = {
  session_id: string | null; template_id: string | null; slot_date: string; kind: Kind; start_time: string;
  duration_minutes: number; capacity: number; booked: number; mine: boolean; eligible: boolean; weekly_limit: number | null;
  trainer_names?: string[];
};
type PortalData = {
  profile: { name: string; enrolledOn: string | null; plan: string | null };
  sessions: Slot[];
  payments: { id: string; month: string; date: string; amount: number }[];
  charges: { month: string; amount: number; paid: number; balance: number }[];
};

const card = "rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 sm:p-5";
const weekButton = "inline-flex min-h-11 items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-base font-semibold text-white hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 dark:bg-sky-300 dark:text-sky-950 dark:hover:bg-sky-200 dark:focus-visible:outline-sky-300";
const dayColors = [
  "border-sky-400 bg-sky-100 text-sky-950 dark:border-sky-500 dark:bg-sky-950 dark:text-sky-100",
  "border-blue-400 bg-blue-100 text-blue-950 dark:border-blue-500 dark:bg-blue-900 dark:text-blue-100",
  "border-emerald-400 bg-emerald-100 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950 dark:text-emerald-100",
  "border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-500 dark:bg-amber-950 dark:text-amber-100",
  "border-pink-400 bg-pink-100 text-pink-950 dark:border-pink-500 dark:bg-pink-950 dark:text-pink-100",
  "border-teal-400 bg-teal-100 text-teal-950 dark:border-teal-500 dark:bg-teal-950 dark:text-teal-100",
  "border-slate-400 bg-slate-100 text-slate-950 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-100",
];
const studioDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zagreb", year: "numeric", month: "2-digit", day: "2-digit" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zagreb", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

export default function PortalPage(props: Props) {
  return <Suspense fallback={<p role="status" className="p-5 text-sm">Učitavanje portala…</p>}><PortalContent {...props} /></Suspense>;
}

async function PortalContent({ searchParams }: Props) {
  const client = await createClient();
  const access = await getPortalAccess(client);
  if (!access) redirect("/login");
  const { tjedan } = await searchParams;
  const currentTime = new Date();
  const currentDate = studioDate.format(currentTime);
  const currentMonday = mondayOf(currentDate);
  const requested = isDate(tjedan) ? mondayOf(tjedan) : "";
  const monday = isDate(requested) && isDate(addDays(requested, 6)) ? requested : currentMonday;
  const now = `${currentDate}T${clock.format(currentTime)}`;
  const earliestCancellation = new Date(currentTime.getTime() + 24 * 60 * 60 * 1000);
  const cancellationCutoff = `${studioDate.format(earliestCancellation)}T${clock.format(earliestCancellation)}`;
  const [response, holidays, attendance] = access.mustChangePassword ? [null, { rows: [], error: null }, null] : await Promise.all([
    client.rpc("member_portal_week", { target_week: monday }),
    loadHolidays(client, monday, addDays(monday, 6)),
    client.rpc("member_portal_monthly_training_count"),
  ]);
  const data = response?.error ? null : response?.data as PortalData | undefined;

  return (
    <>
      <header className="border-b border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <div className="relative mx-auto flex min-h-20 max-w-5xl items-center justify-end px-5 py-3">
          <StudioLogo className="absolute left-1/2 w-14 -translate-x-1/2" />
          <div className="flex items-center gap-3">
            <ThemeSwitcher />
            <form action={signOut}><button className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">Odjava</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-5 px-5 py-6 md:py-8">
        {access.mustChangePassword ? <p role="status" className={card}>Za prijavu s dodijeljenom lozinkom administrator treba primijeniti migraciju 026.</p>
          : !data ? <p role="alert" className={card}>Portal nije moguće učitati. Osvježi stranicu.</p>
            : <>
              <section className={card}>
                <h1 className="text-2xl font-bold">{data.profile.name}</h1>
                <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
                  <div><dt className="text-slate-600 dark:text-slate-300">Članarina</dt>
                    <dd className="font-semibold">{isPlan(data.profile.plan) ? planLabels[data.profile.plan] : "Bez članarine"}</dd></div>
                  <div><dt className="text-slate-600 dark:text-slate-300">Datum upisa</dt>
                    <dd className="font-semibold">{data.profile.enrolledOn ? billingDate(data.profile.enrolledOn) : "Nije evidentiran"}</dd></div>
                  <div>
                    <dt className="text-slate-600 dark:text-slate-300">Odrađeno treninga ovaj mjesec</dt>
                    <dd className="text-2xl font-bold tabular-nums">
                      {typeof attendance?.data === "number" ? attendance.data : <span className="text-sm font-semibold">Podatak nije dostupan</span>}
                    </dd>
                  </div>
                </dl>
              </section>
              <section className={card} aria-labelledby="portal-clanarine">
                <h2 id="portal-clanarine" className="text-lg font-semibold">Članarine i uplate</h2>
                {data.charges.length ? <ul className="mt-2 divide-y divide-slate-200 text-sm dark:divide-slate-700">
                  {data.charges.map((charge) => <li key={charge.month} className="flex flex-wrap justify-between gap-2 py-3">
                    <span className="font-medium capitalize">{billingMonth(charge.month)}</span>
                    <span>Uplaćeno {money(charge.paid)} od {money(charge.amount)} · {charge.balance ? `Preostalo ${money(charge.balance)}` : "Podmireno"}</span>
                  </li>)}
                </ul> : <p className="mt-2 text-sm">Još nema potvrđenih obračuna.</p>}
                <details className="mt-3 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
                  <summary className="cursor-pointer font-semibold">Povijest uplata</summary>
                  {data.payments.length ? <ul className="mt-2 space-y-2">
                    {data.payments.map((payment) => <li key={payment.id}>
                      {billingDate(payment.date)} · {money(payment.amount)} · za {billingMonth(payment.month)}
                    </li>)}
                  </ul> : <p className="mt-2">Još nema evidentiranih uplata.</p>}
                </details>
              </section>
              <section className={card} aria-labelledby="portal-termini">
                <h2 id="portal-termini" className="text-xl font-bold">Moji termini</h2>
                <div className="my-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-sky-300 bg-sky-100 px-4 py-3 text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100">
                  <div>
                    <p className="text-sm font-semibold">{monday === currentMonday ? "Ovaj tjedan" : "Odabrani tjedan"}</p>
                    <p className="mt-1 text-lg font-bold tabular-nums sm:text-2xl">
                      <time dateTime={monday}>{billingDate(monday)}</time> – <time dateTime={addDays(monday, 6)}>{billingDate(addDays(monday, 6))}</time>
                    </p>
                  </div>
                  <nav aria-label="Tjedni termina" className="flex flex-wrap items-center gap-2">
                    {isDate(addDays(monday, -7)) && (
                      <Link className={weekButton} href={`/portal?tjedan=${addDays(monday, -7)}`} aria-label="Prethodni tjedan">
                        <span aria-hidden="true">←</span> Prethodni
                      </Link>
                    )}
                    {monday !== currentMonday && <Link href="/portal" className="inline-flex min-h-11 items-center px-2 text-base font-semibold text-sky-800 underline dark:text-sky-200">Ovaj tjedan</Link>}
                    {isDate(addDays(monday, 13)) && (
                      <Link className={weekButton} href={`/portal?tjedan=${addDays(monday, 7)}`} aria-label="Sljedeći tjedan">
                        Sljedeći <span aria-hidden="true">→</span>
                      </Link>
                    )}
                  </nav>
                </div>
                <PortalSchedule sessions={data.sessions} monday={monday} now={now} cancellationCutoff={cancellationCutoff} holidays={holidays.rows} />
              </section>
            </>}
      </main>
    </>
  );
}

function PortalSchedule({ sessions, monday, now, cancellationCutoff, holidays }: { sessions: Slot[]; monday: string; now: string; cancellationCutoff: string; holidays: Holiday[] }) {
  const holidaysByDate = new Map(holidays.map(({ holiday_date, name }) => [holiday_date, name]));
  const visible = sessions.filter((slot) => !holidaysByDate.has(slot.slot_date) && (slot.mine || `${slot.slot_date}T${slot.start_time}` > now));
  const used = sessions.filter((slot) => slot.mine && slot.kind !== "individual").length;
  return (
    <div className="grid items-start gap-3 md:grid-cols-2">
      {dayColors.map((color, index) => {
        const day = addDays(monday, index);
        const entries = visible.filter(({ slot_date }) => slot_date === day);
        return <section key={day} aria-labelledby={`portal-day-${day}`}
          className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
          <header className={`flex flex-wrap items-center justify-between gap-2 border-l-4 px-4 py-3 ${color}`}>
            <h3 id={`portal-day-${day}`} className="text-xl font-bold capitalize sm:text-2xl">{weekday(day)}</h3>
            <time dateTime={day} className="text-sm font-semibold tabular-nums">{shortDate(day)}</time>
          </header>
          {entries.length ? <ul className="divide-y divide-slate-200 px-4 dark:divide-slate-700">
            {entries.map((slot) => {
              const startsAt = `${slot.slot_date}T${slot.start_time}`;
              const full = slot.booked >= slot.capacity;
              const limitReached = slot.weekly_limit !== null && used >= slot.weekly_limit;
              return <li key={slot.session_id ?? slot.template_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <p className="font-semibold">{trainingLabels[slot.kind]}</p>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <p className="whitespace-nowrap text-xl font-bold tabular-nums sm:text-2xl">
                      {slot.start_time.slice(0, 5)}–{endTime(slot.start_time, slot.duration_minutes)}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{slot.booked}/{slot.capacity} mjesta</p>
                  </div>
                  {slot.trainer_names && (
                    <p className="mt-1 text-sm font-medium">
                      {slot.trainer_names.length ? `Trener: ${slot.trainer_names.join(", ")}` : "Trener nije dodijeljen"}
                    </p>
                  )}
                </div>
                {slot.mine ? <div className="space-y-1">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-300">Rezervirano</p>
                  {startsAt >= cancellationCutoff
                    ? <PortalBookingForm key="cancel" cancel date={slot.slot_date} session={slot.session_id} template={slot.template_id} />
                    : startsAt > now && <p className="text-slate-600 dark:text-slate-300">Rok za otkazivanje je istekao.</p>}
                </div>
                  : full ? <span>Popunjeno</span>
                    : limitReached ? <span>Iskorišten tjedni limit</span>
                      : <PortalBookingForm key="book" date={slot.slot_date} session={slot.session_id} template={slot.template_id} />}
              </li>;
            })}
          </ul> : <p className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
            {holidaysByDate.has(day) ? `${holidaysByDate.get(day)} · nema treninga` : "Nema termina za prikaz."}
          </p>}
        </section>;
      })}
    </div>
  );
}
