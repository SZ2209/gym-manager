"use client";

import { useEffect, useState } from "react";
import { trainingLabels } from "@/app/kalendar/calendar";
import { shortDate, weekday } from "@/app/raspored-trenera/schedule";
import { loadRegularGroupOptions } from "./weekly-sessions";

export function RegularGroupPicker({ clientId, gender, limit }: { clientId: string | null; gender: string; limit: number }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadRegularGroupOptions>>>();
  const [choices, setChoices] = useState<Record<number, string>>({});
  useEffect(() => {
    let active = true;
    loadRegularGroupOptions(clientId).then((data) => {
      if (active) setResult(data);
    }).catch(() => {
      if (active) setResult({ error: "Stalne grupe nije moguće učitati." });
    });
    return () => { active = false; };
  }, [clientId]);

  const groups = result?.groups?.filter(({ template, joined }) =>
    joined || template.kind === "mixed-group" || (gender === "male" && template.kind === "male-group")
      || (gender === "female" && template.kind === "female-group"));
  const joinedCount = groups?.filter(({ joined }) => joined).length ?? 0;
  const selectedCount = joinedCount + Object.values(choices).filter(Boolean).length;
  const byDay = new Map<number, NonNullable<typeof groups>>();
  for (const group of groups ?? []) {
    const key = group.template.weekday;
    byDay.set(key, [...(byDay.get(key) ?? []), group]);
  }

  return (
    <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <legend className="px-1 text-sm font-semibold">Stalne grupe</legend>
      {result?.groups && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">
        {selectedCount} od {limit} termina tjedno
      </p>}
      {!result ? <p role="status" className="text-sm">Učitavanje grupa…</p>
        : result.error ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{result.error}</p>
          : groups?.length ? (
            <div className="space-y-2">
              {[...byDay].map(([day, slots]) => {
                const existing = slots.filter(({ joined }) => joined);
                return (
                  <label key={day} className="block space-y-1 text-sm">
                    <span className="block font-medium capitalize">{weekday(slots[0].date)}</span>
                    {existing.length ? (
                      <span className="block text-slate-600 dark:text-slate-300">
                        {existing.map(({ template }) => `${template.start_time.slice(0, 5)} · ${trainingLabels[template.kind]}`).join(", ")} · već upisan/a
                      </span>
                    ) : (
                      <select name="regular_group" value={choices[day] ?? ""}
                        disabled={!choices[day] && selectedCount >= limit}
                        onChange={(event) => {
                          const value = event.target.value;
                          setChoices((previous) => ({ ...previous, [day]: value }));
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-950">
                        <option value="">Bez termina</option>
                        {slots.map(({ template, date }) => (
                          <option key={template.id} value={template.id}>
                            {template.start_time.slice(0, 5)} · {trainingLabels[template.kind]} · od {shortDate(date)}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                );
              })}
            </div>
          ) : <p className="text-sm text-slate-600 dark:text-slate-300">Nema dostupnih grupa za odabir.</p>}
      {groups?.some(({ joined }) => joined) && <p className="text-xs text-slate-600 dark:text-slate-300">
        Postojeće upise možeš prekinuti u kalendaru.
      </p>}
    </fieldset>
  );
}
