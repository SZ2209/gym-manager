import Link from "next/link";
import type { DashboardStat } from "../data/dashboard";
import { Icon } from "./ui-icon";

export function StatCards({ stats }: { stats: DashboardStat[] }) {
  return (
    <section aria-label="Pregled poslovanja" className={`grid gap-4 sm:grid-cols-2 ${stats.length > 3 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
      {stats.map((stat) => (
        <Link key={stat.href} href={stat.href} prefetch={false}
          className="rounded-2xl border border-slate-200 bg-white p-5 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-600">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-slate-600 dark:text-slate-300">{stat.title}</h2>
            <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${stat.color}`}><Icon name={stat.icon} /></span>
          </div>
          <p className="text-3xl font-semibold tracking-tight tabular-nums">{stat.value}</p>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{stat.note}</p>
        </Link>
      ))}
    </section>
  );
}
