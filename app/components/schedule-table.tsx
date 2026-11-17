import { sessions, demoDate } from "../data/dashboard";
import { users } from "../data/users";
import { Icon } from "./ui-icon";

export function ScheduleTable() {
  return <section className="overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900" aria-labelledby="termini">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 p-6"><div><h2 id="termini" className="font-semibold">Današnji raspored</h2><p className="mt-1.5 text-xs text-slate-500 dark:text-slate-300">Još {sessions.length} termina do kraja dana</p></div><span className="rounded-lg bg-violet-50 dark:bg-violet-950 px-3 py-1.5 text-xs font-medium text-violet-700 dark:text-violet-300">{demoDate.short}</span></div>
    <div className="overflow-x-auto" role="region" aria-label="Raspored treninga, pomičan vodoravno" tabIndex={0}><table className="w-full min-w-[680px] text-left text-sm"><caption className="sr-only">Nadolazeći termini – {demoDate.full}</caption><thead className="bg-slate-50/80 dark:bg-slate-800/80 text-[11px] text-slate-500 dark:text-slate-300"><tr>{["Vrijeme", "Klijent / trening", "Trener", "Popunjenost"].map(label => <th key={label} scope="col" className="px-5 py-3 font-medium">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{sessions.map(session => {
      const group = session.kind !== "individual";
      const count = session.participants.filter(person => person.attendance !== "cancelled").length;
      const overCapacity = group && count > session.capacity;
      const name = session.kind === "individual" ? session.clientName : session.kind === "male-group" ? "Muški grupni trening" : "Ženski grupni trening";
      return <tr key={session.id}>
        <td className="px-5 py-5"><p className="text-xs font-semibold">{session.time}</p><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{session.end}</p></td>
        <td className="px-5 py-5"><div className="flex items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-950 text-xs font-semibold text-violet-700 dark:text-violet-300">{group ? count : "IN"}</span><div><p className="text-xs font-semibold">{name}</p><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-300">{session.kind === "individual" ? "Individualni trening · po dogovoru" : `Fiksni termin · uto, čet u ${session.schedule.time}`}</p></div></div></td>
        <td className="px-5 py-5 text-xs text-slate-500 dark:text-slate-300">{users.find(user => user.id === session.coachId)?.name}</td>
        <td className="px-5 py-5"><span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-medium ${overCapacity ? "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300" : "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"}`}><span className="size-1.5 rounded-full bg-current" />{group ? `${count} / ${session.capacity} osoba` : "1 osoba"}</span>{overCapacity && <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300"><Icon name="absent" className="size-3.5" />Prekoračen kapacitet</p>}</td>
      </tr>;
    })}</tbody></table></div>
    <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 px-6 py-4 text-xs leading-5 text-slate-500 dark:text-slate-300"><p className="flex items-center gap-2"><Icon name="clock" className="size-4 shrink-0" />Ogledni raspored · članove u termine ručno dodaje trener.</p><p>Nakon završetka termina dolasci se pretpostavljaju. Trener označava nedolaske i otkazivanja.</p></div>
  </section>;
}
