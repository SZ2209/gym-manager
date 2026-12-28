"use client";

import Link from "next/link";
import { useState } from "react";
import { calendarPath, trainingLabels, type Kind, type Member } from "@/app/kalendar/calendar";
import { mondayOf } from "@/app/raspored-trenera/schedule";

type AbsenceRow = {
  id: string;
  client_id: string;
  member: Member | null;
  session_date: string;
  start_time: string;
  kind: Kind;
};

const dateFormat = new Intl.DateTimeFormat("hr-HR", { dateStyle: "medium", timeZone: "UTC" });
const field = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";

function normalize(text: string) {
  return text.toLocaleLowerCase("hr").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

export function AbsencesList({ rows, errors }: { rows: AbsenceRow[]; errors: (string | undefined)[] }) {
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const terms = normalize(search).trim().split(/\s+/).filter(Boolean);
  const visible = rows.filter(({ kind, member }) => {
    if (type !== "all" && (kind === "individual") !== (type === "individual")) return false;
    const name = member ? normalize(`${member.first_name} ${member.last_name}`) : "";
    return terms.every((term) => name.includes(term));
  });

  return (
    <section aria-label="Pregled nedolazaka" className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-end gap-4 border-b border-slate-200 p-4 dark:border-slate-700 sm:p-6">
        <label className="w-full max-w-xs space-y-2 text-sm font-medium">
          <span>Pretraži člana</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
            placeholder="Ime ili prezime" className={field} />
        </label>
        <label className="space-y-2 text-sm font-medium">
          <span>Vrsta treninga</span>
          <select value={type} onChange={(event) => setType(event.target.value)} className={`block ${field}`}>
            <option value="all">Svi treninzi</option>
            <option value="group">Grupni</option>
            <option value="individual">Individualni</option>
          </select>
        </label>
        {(!errors.length || rows.length > 0) && (
          <p role="status" className="ml-auto pb-2 text-sm font-semibold tabular-nums">{visible.length} prikazano</p>
        )}
      </div>
      {[...new Set(errors)].map((error) => (
        <p key={error} role="alert" className="border-b border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">{error}</p>
      ))}
      {visible.length ? (
        <div role="region" aria-label="Tablica nedolazaka" tabIndex={0} className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                {["Član", "Datum", "Početak", "Trening", "Kalendar"].map((label) => (
                  <th key={label} scope="col" className="px-4 py-3 font-semibold sm:px-6">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visible.map(({ id, client_id, member, session_date, start_time, kind }) => (
                <tr key={`${id}:${client_id}`}>
                  <td className="px-4 py-3 font-medium sm:px-6">{member ? `${member.first_name} ${member.last_name}` : "Član nije dostupan"}</td>
                  <td className="whitespace-nowrap px-4 py-3 sm:px-6"><time dateTime={session_date}>{dateFormat.format(new Date(session_date))}</time></td>
                  <td className="px-4 py-3 tabular-nums sm:px-6">{start_time.slice(0, 5)}</td>
                  <td className="px-4 py-3 sm:px-6">{trainingLabels[kind]}</td>
                  <td className="whitespace-nowrap px-4 py-3 sm:px-6">
                    <Link className="font-medium text-blue-700 underline underline-offset-2 dark:text-blue-300"
                      href={`${calendarPath}?tjedan=${mondayOf(session_date)}`}>Otvori tjedan</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (!errors.length || rows.length > 0) && (
        <p className="p-6 text-sm text-slate-600 dark:text-slate-300">
          {rows.length ? "Nema nedolazaka za odabrane filtre." : "Nema evidentiranih nedolazaka."}
        </p>
      )}
    </section>
  );
}
