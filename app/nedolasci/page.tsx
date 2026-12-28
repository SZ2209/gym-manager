import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/app/components/app-shell";
import { memberFields, type Member, type StoredSession } from "@/app/kalendar/calendar";
import { requireTrainer } from "@/app/lib/auth";
import { loadAll } from "@/app/lib/load-all";
import { addDays, isDate, today } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";
import { AbsencesList } from "./absences-list";

export const metadata: Metadata = { title: "Gym Manager | Nedolasci" };

type Training = Pick<StoredSession, "id" | "session_date" | "start_time" | "kind">;
type Absence = Training & { client_id: string; member: Member | null };
type GroupAbsence = Pick<Absence, "client_id" | "member"> & { session: Training };
type Props = { searchParams: Promise<{ mjesec?: string | string[] }> };

const trainingFields = "id, session_date, start_time, kind";
const monthFormat = new Intl.DateTimeFormat("hr-HR", { month: "long", year: "numeric", timeZone: "UTC" });
const monthLink = "rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800";

function loadError(code?: string) {
  if (!code) return undefined;
  if (["42703", "42P01", "PGRST200", "PGRST205"].includes(code)) {
    return "Evidencija dolazaka još nije dostupna u Supabaseu. Provjerite migracije 009 i 010.";
  }
  return "Nedolaske nije moguće učitati. Osvježite stranicu.";
}

async function AbsencesContent({ start, end }: { start: string; end: string }) {
  const supabase = await createClient();
  const [individual, group] = await Promise.all([
    loadAll<Absence>((from, to) => supabase.from("training_sessions")
      .select(`${trainingFields}, client_id, member:clients!training_sessions_client_id_fkey(${memberFields})`)
      .eq("kind", "individual").eq("is_cancelled", false).eq("attended", false).not("client_id", "is", null)
      .gte("session_date", start).lte("session_date", end)
      .order("id").range(from, to).overrideTypes<Absence[], { merge: false }>()),
    loadAll<GroupAbsence>((from, to) => supabase.from("training_group_members")
      .select(`client_id, member:clients(${memberFields}), session:training_sessions!inner(${trainingFields})`)
      .eq("attended", false).eq("session.is_cancelled", false)
      .gte("session.session_date", start).lte("session.session_date", end)
      .order("session_id").order("client_id").range(from, to).overrideTypes<GroupAbsence[], { merge: false }>()),
  ]);
  const rows = [...individual.rows, ...group.rows.map(({ client_id, member, session }) => ({ ...session, client_id, member }))];
  rows.sort((a, b) => b.session_date.localeCompare(a.session_date) || b.start_time.localeCompare(a.start_time)
    || a.id.localeCompare(b.id) || a.client_id.localeCompare(b.client_id));

  return <AbsencesList rows={rows} errors={[loadError(group.error?.code), loadError(individual.error?.code)].filter(Boolean)} />;
}

async function AbsencesPageContent({ searchParams }: Props) {
  const [user, { mjesec }] = await Promise.all([requireTrainer(), searchParams]);
  const currentMonth = today().slice(0, 7);
  const requestedStart = typeof mjesec === "string" ? `${mjesec}-01` : "";
  const start = isDate(requestedStart) && requestedStart <= `${currentMonth}-01` ? requestedStart : `${currentMonth}-01`;
  const month = start.slice(0, 7);
  const previous = addDays(start, -1).slice(0, 7);
  const next = `${addDays(start, 32).slice(0, 7)}-01`;
  const end = addDays(next, -1);
  return (
    <AppShell user={user}>
      <main id="sadrzaj" className="mx-auto max-w-[1500px] space-y-6 px-5 py-8 sm:px-8 lg:py-10 xl:px-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Nedolasci</h1>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold capitalize">{monthFormat.format(new Date(start))}</h2>
          <nav aria-label="Pregled po mjesecima" className="flex flex-wrap gap-2">
            {isDate(`${previous}-01`) && <Link className={monthLink} href={`/nedolasci?mjesec=${previous}`}>← Prethodni mjesec</Link>}
            {month !== currentMonth && <Link className={monthLink} href="/nedolasci">Tekući mjesec</Link>}
            {next.slice(0, 7) < currentMonth && (
              <Link className={monthLink} href={`/nedolasci?mjesec=${next.slice(0, 7)}`}>Sljedeći mjesec →</Link>
            )}
          </nav>
        </div>
        <Suspense fallback={<p role="status" className="text-sm">Učitavanje nedolazaka…</p>}>
          <AbsencesContent start={start} end={end} />
        </Suspense>
      </main>
    </AppShell>
  );
}

export default function AbsencesPage(props: Props) {
  return (
    <Suspense fallback={<p role="status" className="mx-auto max-w-[1500px] p-5 text-sm">Učitavanje nedolazaka…</p>}>
      <AbsencesPageContent {...props} />
    </Suspense>
  );
}
