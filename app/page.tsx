import { Suspense } from "react";
import { AppShell } from "./components/app-shell";
import { DashboardAside } from "./components/dashboard-aside";
import { ScheduleTable } from "./components/schedule-table";
import { StatCards } from "./components/stat-cards";
import { Icon } from "./components/ui-icon";
import { loadDashboard } from "./data/dashboard";
import { requireTrainer } from "./lib/auth";
import { today } from "./raspored-trenera/schedule";

const dateFormat = new Intl.DateTimeFormat("hr-HR", { dateStyle: "full", timeZone: "UTC" });

export default function Home() {
  return <Suspense fallback={<p role="status" className="p-8 text-sm">Učitavanje nadzorne ploče…</p>}><Dashboard /></Suspense>;
}

async function Dashboard() {
  const user = await requireTrainer();
  const date = today();
  return (
    <AppShell user={user}>
      <main id="sadrzaj" className="mx-auto max-w-[1500px] space-y-6 px-5 py-8 sm:px-8 lg:py-10 xl:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Nadzorna ploča</h1>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            <Icon name="calendar" />
            <time dateTime={date} className="capitalize">{dateFormat.format(new Date(date))}</time>
          </div>
        </div>
        <Suspense fallback={<p role="status" className="text-sm">Učitavanje današnjeg pregleda…</p>}>
          <DashboardOverview date={date} showFinances={user.role === "administrator"} />
        </Suspense>
      </main>
    </AppShell>
  );
}

async function DashboardOverview({ date, showFinances }: { date: string; showFinances: boolean }) {
  const dashboard = await loadDashboard(date, showFinances);
  const names = new Map(dashboard.trainers.map(({ id, full_name }) => [id, full_name]));
  return (
    <>
      <StatCards stats={dashboard.stats} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <ScheduleTable sessions={dashboard.sessions} names={names} now={dashboard.now} available={dashboard.scheduleAvailable}
          bookingsAvailable={dashboard.bookingsAvailable} shiftsAvailable={dashboard.shiftsAvailable} holiday={dashboard.holiday} />
        <DashboardAside next={dashboard.next} shifts={dashboard.shifts} names={names}
          shiftsAvailable={dashboard.shiftsAvailable} scheduleAvailable={dashboard.scheduleAvailable} />
      </div>
    </>
  );
}
