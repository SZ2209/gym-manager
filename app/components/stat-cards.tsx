import { Icon } from "./ui-icon";
import { stats } from "../data/dashboard";
export function StatCards() { return (
          <section aria-labelledby="pregled" className="mb-8"><h2 id="pregled" className="sr-only">Pregled poslovanja</h2><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map(stat => <article key={stat.title} className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 shadow-sm shadow-slate-100 dark:shadow-none"><div className="mb-5 flex items-center justify-between gap-2"><h3 className="text-xs font-medium text-slate-500 dark:text-slate-300">{stat.title}</h3><span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${stat.color}`}><Icon name={stat.icon} /></span></div><p className="text-3xl font-semibold tracking-tight">{stat.value}</p><p className="mt-3 text-xs text-slate-500 dark:text-slate-300">{stat.note}</p></article>)}</div></section>

); }
