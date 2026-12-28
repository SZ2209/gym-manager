"use client";

import { useState } from "react";
import { addDays, shortDate, timeInSeconds, weekday, type Shift, type Trainer } from "@/app/raspored-trenera/schedule";
import { attendanceLabel, endTime, templateApplies, trainingLabels, type Kind, type SelectableMember, type Occurrence, type Template, type WeeklyMember } from "./calendar";
import { CalendarEditor, type EditTarget } from "./calendar-editor";
import { AttendanceIcon } from "./attendance-icon";
import type { Holiday } from "./holidays";

const tones: Record<Kind, string> = {
  "male-group": "border-sky-600 bg-sky-300 text-sky-950 dark:border-sky-400 dark:bg-sky-800 dark:text-sky-50",
  "female-group": "border-pink-600 bg-pink-300 text-pink-950 dark:border-pink-400 dark:bg-pink-800 dark:text-pink-50",
  "mixed-group": "border-emerald-600 bg-emerald-300 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-800 dark:text-emerald-50",
  individual: "border-blue-200 bg-blue-50 text-blue-950 dark:border-blue-900 dark:bg-blue-900 dark:text-blue-100",
};

const warning = "text-amber-800 dark:text-amber-300";
const surface = "rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900";
const primary = "rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50";
const secondary = "rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-blue-950";

function trainerBlocks(sessions: Occurrence[], shifts: Shift[]) {
  const blocks: { key: string; trainerIds: string[]; hours: string; sessions: Occurrence[] }[] = [];
  for (const session of sessions) {
    const trainerIds = session.trainer_id ? [session.trainer_id] : [...session.eligibleTrainerIds].sort();
    const start = timeInSeconds(session.start_time);
    const end = start + session.duration_minutes * 60;
    const ranges = shifts.filter((shift) => trainerIds.includes(shift.trainer_id)
      && timeInSeconds(shift.start_time) < end && timeInSeconds(shift.end_time) > start);
    const hours = [...new Set(ranges.map(({ start_time, end_time }) =>
      `${start_time.slice(0, 5)}–${end_time.slice(0, 5)}`))].sort().join(" · ");
    const key = `${trainerIds.join(",")}|${hours}`;
    const last = blocks.at(-1);
    if (last?.key === key) last.sessions.push(session);
    else blocks.push({ key, trainerIds, hours, sessions: [session] });
  }
  return blocks;
}

export function CalendarWeek({ monday, currentDate, templates, sessions, trainers, shifts, members, membersUnavailable, memberGenderUnavailable, canManage, weeklyMembers, weeklyAvailable, holidays = [] }: {
  monday: string;
  currentDate: string;
  templates: Template[];
  sessions: Occurrence[];
  trainers: Trainer[];
  shifts: Shift[];
  members: SelectableMember[];
  membersUnavailable: boolean;
  memberGenderUnavailable: boolean;
  canManage: boolean;
  weeklyMembers: WeeklyMember[];
  weeklyAvailable: boolean;
  holidays?: Holiday[];
}) {
  const [editor, setEditor] = useState<EditTarget | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const currentEditor = editor?.kind === "session" && editor.session
    ? { ...editor, session: sessions.find(({ key }) => key === editor.session?.key) ?? editor.session }
    : editor;
  const viewedTemplate = currentEditor?.kind === "session"
    ? templates.find(({ id }) => id === currentEditor.session?.template_id)
    : undefined;
  const seriesId = viewedTemplate?.series_id ?? viewedTemplate?.id;
  const recurringTemplateId = seriesId
    ? templates.find(({ id, series_id, valid_until }) => (series_id ?? id) === seriesId && valid_until === "infinity")?.id
    : undefined;
  const viewedDate = currentEditor?.kind === "session" ? currentEditor.session?.session_date : undefined;
  const weeklyTemplateId = weeklyAvailable && viewedDate && viewedDate >= currentDate && recurringTemplateId
    ? templates.find((template) => (template.series_id ?? template.id) === seriesId
      && addDays(monday, template.weekday - 1) === viewedDate && templateApplies(template, viewedDate))?.id
    : undefined;
  const activeWeeklyMembers = viewedDate
    ? weeklyMembers.filter(({ series_id, starts_on, ends_on }) =>
      series_id === seriesId && starts_on <= viewedDate && (!ends_on || ends_on > viewedDate))
    : [];
  const [notice, setNotice] = useState("");
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const visibleDays = selectedDay ? [selectedDay] : days;
  const holidaysByDate = new Map(holidays.map(({ holiday_date, name }) => [holiday_date, name]));
  const newSessionDate = selectedDay ?? days.find((day) => day >= currentDate && !holidaysByDate.has(day))
    ?? days.find((day) => !holidaysByDate.has(day)) ?? monday;
  const trainerNames = new Map(trainers.map(({ id, full_name }) => [id, full_name]));

  function open(target: EditTarget) {
    setNotice("");
    setEditor(target);
  }

  return (
    <>
      {selectedDay && (
        <button type="button" className={secondary} onClick={() => setSelectedDay(null)}>← Cijeli tjedan</button>
      )}
      {canManage && (
        <div className="flex flex-wrap gap-2">
          {(!selectedDay || !holidaysByDate.has(selectedDay)) && <button type="button" className={primary}
            onClick={() => open({ kind: "session", date: newSessionDate })}>Dodaj individualni termin</button>}
          {!selectedDay && <button type="button" className={secondary} onClick={() => open({ kind: "template" })}>Dodaj stalni termin</button>}
        </div>
      )}
      <p role="status" className={notice ? "rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "sr-only"}>{notice}</p>

      <div className={selectedDay ? undefined : "grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7"}>
        {visibleDays.map((day) => {
          const holiday = holidaysByDate.get(day);
          const entries = holiday ? [] : sessions.filter((session) => session.session_date === day);
          const blocks = trainerBlocks(entries, shifts.filter((shift) => shift.shift_date === day));
          const isToday = day === currentDate;
          return (
            <section key={day} aria-labelledby={`calendar-day-${day}`} className={`${surface} min-w-0 overflow-hidden`}>
              <header className={`border-b border-slate-200 dark:border-slate-700 ${isToday ? "bg-blue-50 dark:bg-blue-900" : ""}`}>
                <h3 id={`calendar-day-${day}`} className="font-semibold capitalize" aria-current={isToday ? "date" : undefined}>
                  {selectedDay ? (
                    <span className="block px-4 py-3 text-lg">{weekday(day)} <time dateTime={day}>{shortDate(day)}</time></span>
                  ) : (
                    <button type="button" onClick={() => setSelectedDay(day)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm capitalize hover:bg-blue-100 focus-visible:-outline-offset-4 dark:hover:bg-blue-900">
                      <span>{weekday(day)}</span>
                      <span className="flex items-center gap-1">
                        <time dateTime={day} className="text-xs tabular-nums text-slate-600 dark:text-slate-300">{shortDate(day)}</time>
                        <span aria-hidden="true">›</span>
                      </span>
                    </button>
                  )}
                </h3>
              </header>
              {entries.length ? (
                <div className="divide-y-2 divide-slate-200 dark:divide-slate-700">
                  {blocks.map((block) => (
                    <section key={block.sessions[0].key}>
                      <h4 className={`border-l-4 px-3 py-2 text-sm font-semibold ${block.trainerIds.length
                        ? "border-blue-500 bg-blue-100 text-blue-950 dark:bg-blue-900 dark:text-blue-100"
                        : "border-slate-400 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"}`}>
                        {block.trainerIds.length ? block.trainerIds.map((id) => trainerNames.get(id) ?? "Trener").join(", ") : "Bez dodijeljenog trenera"}
                        {block.hours && <span className="block text-xs font-medium tabular-nums">{block.hours}</span>}
                      </h4>
                      <ul className={selectedDay ? "grid gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2 p-2"}>
                        {block.sessions.map((session) => {
                          const assigned = session.trainer_id;
                          const noCoverage = session.eligibleTrainerIds.length === 0;
                          return (
                            <li key={session.key} className={`relative isolate space-y-1.5 rounded-lg border ${selectedDay ? "p-3 text-sm" : "p-2.5 text-xs"} ${session.is_cancelled ? "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300" : tones[session.kind]}`}>
                              <button type="button" className="block w-full cursor-pointer rounded text-left font-semibold after:absolute after:inset-0 after:z-10 after:rounded-lg after:content-[''] hover:after:bg-black/5 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-blue-600 dark:hover:after:bg-white/10 dark:focus-visible:after:ring-blue-300"
                                aria-label={`Detalji termina: ${trainingLabels[session.kind]}, ${shortDate(day)} u ${session.start_time.slice(0, 5)}`}
                                onClick={() => open({ kind: "session", session, date: day })}>
                                <span className="block tabular-nums">{session.start_time.slice(0, 5)} – {endTime(session.start_time, session.duration_minutes)}</span>
                                <span className="block">{trainingLabels[session.kind]}</span>
                              </button>
                              {session.kind === "individual" && (
                                <p>
                                  {session.member ? `1. ${session.member.first_name} ${session.member.last_name}` : session.client_id ? "1. Član nije dostupan" : "Član nije odabran"}
                                  {session.client_id && session.attended !== undefined && (
                                    <span className="ml-1 inline-flex align-middle" title={attendanceLabel(session.attended)}>
                                      <AttendanceIcon attended={session.attended} />
                                      <span className="sr-only"> {attendanceLabel(session.attended)}</span>
                                    </span>
                                  )}
                                </p>
                              )}
                              {session.is_cancelled ? <p className="font-semibold">Otkazano</p> : (
                                <>
                                  {noCoverage && <p className={warning}>Nijedan trener ne pokriva cijeli termin.</p>}
                                  {assigned && !noCoverage && !session.eligibleTrainerIds.includes(assigned) && (
                                    <p className={warning}>Dodijeljeni trener nema smjenu tijekom cijelog termina.</p>
                                  )}
                                </>
                              )}
                              <p className={session.bookedCount > session.capacity ? `font-semibold ${warning}` : "tabular-nums"}>
                                Popunjenost {session.bookedCount}/{session.capacity}
                                {session.bookedCount > session.capacity && " · Kapacitet prekoračen"}
                              </p>
                              {session.group_members.length > 0 && (
                                <details>
                                  <summary className="relative z-20 w-fit cursor-pointer">Članovi ({session.group_members.length})</summary>
                                  <ol className="mt-1 list-decimal space-y-1 pl-5 marker:tabular-nums">
                                    {session.group_members.map(({ client_id, member, attended }) => (
                                      <li key={client_id}>
                                        {member ? `${member.first_name} ${member.last_name}` : "Član nije dostupan"}
                                        {attended !== undefined && (
                                          <span className="ml-1 inline-flex align-middle" title={attendanceLabel(attended)}>
                                            <AttendanceIcon attended={attended} />
                                            <span className="sr-only"> {attendanceLabel(attended)}</span>
                                          </span>
                                        )}
                                      </li>
                                    ))}
                                  </ol>
                                </details>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
              ) : (
                <p className="p-3 text-xs text-slate-500 dark:text-slate-400">{holiday ? `${holiday} · nema treninga` : "Nema termina"}</p>
              )}
            </section>
          );
        })}
      </div>

      {canManage && !selectedDay && (
        <details className={surface}>
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Stalni tjedni termini</summary>
          {templates.some(({ valid_until }) => valid_until === "infinity") ? (
            <ul className="divide-y divide-slate-200 border-t border-slate-200 px-4 dark:divide-slate-700 dark:border-slate-700">
              {templates.filter(({ valid_until }) => valid_until === "infinity").sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time)).map((template) => (
                <li key={template.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold">{trainingLabels[template.kind]}</p>
                    <p className="capitalize text-slate-600 dark:text-slate-300">
                      {weekday(days[template.weekday - 1])} · {template.start_time.slice(0, 5)} – {endTime(template.start_time, template.duration_minutes)} · {template.capacity} mjesta
                    </p>
                  </div>
                  <button type="button" className={secondary} onClick={() => open({ kind: "template", template })}>Uredi stalni termin</button>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 pb-4 text-sm text-slate-600 dark:text-slate-300">Nema aktivnih stalnih termina.</p>}
        </details>
      )}

      {currentEditor && (
        <CalendarEditor target={currentEditor} monday={monday} currentDate={currentDate} canManage={canManage}
          recurringTemplateId={recurringTemplateId} weeklyTemplateId={weeklyTemplateId}
          weeklyMembers={activeWeeklyMembers} trainers={trainers} shifts={shifts} members={members} membersUnavailable={membersUnavailable}
          memberGenderUnavailable={memberGenderUnavailable} onClose={() => setEditor(null)} onSaved={setNotice} />
      )}
    </>
  );
}
