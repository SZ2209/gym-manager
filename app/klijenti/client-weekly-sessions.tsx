"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { setWeeklyMember } from "@/app/kalendar/actions";
import { calendarPath, endTime, trainingLabels } from "@/app/kalendar/calendar";
import { mondayOf, shortDate, weekday } from "@/app/raspored-trenera/schedule";
import { loadClientWeeklySessions } from "./weekly-sessions";

export function ClientWeeklySessions({ clientId, canAdd }: { clientId: string; canAdd: boolean }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadClientWeeklySessions>>>();
  const [selectedId, setSelectedId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    loadClientWeeklySessions(clientId, canAdd).then((data) => {
      if (active) setResult(data);
    }).catch(() => {
      if (active) setResult({ error: "Stalne termine nije moguće učitati." });
    });
    return () => { active = false; };
  }, [clientId, canAdd]);

  if (!result) return <p role="status" className="text-sm">Učitavanje stalnih termina…</p>;
  if (result.error) return <p role="alert" className="text-sm text-red-700 dark:text-red-300">{result.error}</p>;
  const selected = result.options?.find(({ template }) => template.id === selectedId);

  function addSelected() {
    if (!selected || pending) return;
    setNotice("");
    setError("");
    startTransition(async () => {
      try {
        const response = await setWeeklyMember(selected.template.id, selected.date, clientId, true);
        if (!response.ok) {
          setError(response.message);
          return;
        }
        setSelectedId("");
        setNotice(response.message);
        const updated = await loadClientWeeklySessions(clientId, canAdd);
        if (updated.error) setError(updated.error);
        else setResult(updated);
      } catch {
        setError("Promjenu nije moguće dovršiti. Osvježite pregled stalnih termina.");
      }
    });
  }

  return (
    <div className="space-y-4">
      {result.sessions?.length ? (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
          {result.sessions.map(({ template, date, startsOn }) => (
            <li key={`${template.id}:${startsOn}`} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
              <div>
                <p className="font-semibold">{trainingLabels[template.kind]}</p>
                <p className="capitalize text-slate-600 dark:text-slate-300">
                  {weekday(date)} · {template.start_time.slice(0, 5)} – {endTime(template.start_time, template.duration_minutes)}
                </p>
              </div>
              <Link prefetch={false} href={`${calendarPath}?tjedan=${mondayOf(date)}`}
                className="font-medium text-blue-700 underline underline-offset-2 dark:text-blue-300">Otvori tjedan</Link>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600 dark:text-slate-300">Klijent nema stalnih termina.</p>}

      {canAdd && (result.optionsError ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{result.optionsError}</p>
        : result.options?.length ? (
          <form className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-700"
            onSubmit={(event) => { event.preventDefault(); addSelected(); }}>
            <label className="block space-y-1 text-sm font-medium">
              <span>Odaberi stalni termin</span>
              <select required disabled={pending} value={selectedId} onChange={(event) => setSelectedId(event.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
                <option value="">Odaberi termin</option>
                {result.options.map(({ template, date }) => (
                  <option key={template.id} value={template.id}>
                    {weekday(date)} · {template.start_time.slice(0, 5)} · {trainingLabels[template.kind]}
                  </option>
                ))}
              </select>
            </label>
            {selected && <p className="text-sm text-slate-600 dark:text-slate-300">Prvi upis {shortDate(selected.date)}</p>}
            <button type="submit" disabled={pending || !selected}
              className="rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50 disabled:opacity-60">
              {pending ? "Upisivanje…" : "Dodaj stalni termin"}
            </button>
          </form>
        ) : <p className="text-sm text-slate-600 dark:text-slate-300">Nema drugih stalnih termina za upis.</p>)}
      {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
