import { Icon } from "./components/ui-icon";
import { StatCards } from "./components/stat-cards";
import { ScheduleTable } from "./components/schedule-table";
import { DashboardAside } from "./components/dashboard-aside";
import { currentUser } from "./data/users";
import { demoDate } from "./data/dashboard";
export default function Home() { return (
        <main id="sadrzaj" className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 lg:py-10 xl:px-10">
          <div className="mb-8 flex flex-wrap items-start justify-between gap-4"><div><p className="mb-2 text-xs font-semibold text-violet-600 dark:text-violet-300">VAŠ DAN, NA JEDNOM MJESTU</p><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Dobar dan, {currentUser.name} <span aria-hidden="true">👋</span></h1><p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-300">Spremni za još jedan dobar trening? Evo pregleda vaše teretane.</p></div><div className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300"><Icon name="calendar" /><time dateTime={demoDate.iso}>{demoDate.full}</time></div></div>
          <StatCards />
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <ScheduleTable />
            <DashboardAside />
          </div>
          <footer className="mt-8 flex flex-wrap justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400"><p>© 2026 Gym Manager</p><p>Ogledno sučelje · Svi podaci su privremeni</p></footer>
        </main>

); }
