"use client";

import { EuropeanDateInput } from "@/app/components/european-date-input";
import { useEffect, useRef, useState, useTransition } from "react";
import { copyPreviousWeek, removeShift, saveShift, saveShiftRotation } from "./actions";
import { addDays, formatHours, mondayOf, shortDate, weekday, type FridayTrainer, type ScheduleResult, type Shift, type ShiftRotation, type Trainer } from "./schedule";

type Dialog = { kind: "edit"; shift?: Shift; date?: string; trainerId?: string } | { kind: "copy" } | { kind: "rotation" } | { kind: "remove"; shift: Shift };

const panel = "rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900";
const primary = "rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50 disabled:opacity-50";
const secondary = "rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800";
const timePattern = "(?:[01][0-9]|2[0-3]):[0-5][0-9]";
const field = "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";

function shiftTime(shift: Shift) {
  return `${shift.start_time.slice(0, 5)} – ${shift.end_time.slice(0, 5)}`;
}

export function WeekSchedule({ monday, currentDate, trainers, shifts, rotation, canManage }: {
  monday: string;
  currentDate: string;
  trainers: Trainer[];
  shifts: Shift[];
  rotation: ShiftRotation | null;
  canManage: boolean;
}) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState("");
  const addButton = useRef<HTMLButtonElement>(null);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));

  function open(next: Dialog) {
    setNotice("");
    setDialog(next);
  }

  return (
    <>
      {canManage && (
        <div className="flex flex-wrap gap-2">
          <button ref={addButton} type="button" className={primary} disabled={!trainers.length}
            onClick={() => open({ kind: "edit", date: days.includes(currentDate) ? currentDate : monday })}>Dodaj smjenu</button>
          <button type="button" className={secondary} onClick={() => open({ kind: "rotation" })}>Rotacija petkom</button>
          <button type="button" className={secondary} onClick={() => open({ kind: "copy" })}>Kopiraj prethodni tjedan</button>
        </div>
      )}

      <p role="status" className={notice ? "rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "sr-only"}>{notice}</p>

      {trainers.length === 0 && <p className={`${panel} p-5 text-sm`}>Nema dostupnih trenera za prikaz.</p>}

      <div className="space-y-4">
        {trainers.map((trainer) => {
          const trainerShifts = shifts.filter((shift) => shift.trainer_id === trainer.id);
          return (
            <section key={trainer.id} aria-labelledby={`trainer-${trainer.id}`} className={`${panel} overflow-hidden`}>
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4">
                <h3 id={`trainer-${trainer.id}`} className="font-semibold">{trainer.full_name}</h3>
                <p className="rounded-lg bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                  Ukupno {formatHours(trainerShifts)}
                </p>
              </div>
              <ul className="grid xl:grid-cols-7">
                {days.map((day) => {
                  const dayShifts = trainerShifts.filter((shift) => shift.shift_date === day)
                    .sort((first, second) => first.start_time.localeCompare(second.start_time));
                  const isToday = day === currentDate;
                  return (
                    <li key={day} className={`grid grid-cols-[minmax(6.5rem,1fr)_2fr] gap-2 border-t border-slate-200 p-3 dark:border-slate-700 xl:block xl:border-l xl:first:border-l-0 ${isToday ? "bg-blue-50/70 dark:bg-blue-900/40" : ""}`}>
                      <div className="flex flex-wrap items-center justify-between gap-1 xl:mb-3">
                        <h4 aria-current={isToday ? "date" : undefined} className="text-sm font-medium capitalize">
                          {weekday(day)} <time className="block text-xs text-slate-500 dark:text-slate-400" dateTime={day}>{shortDate(day)}</time>
                        </h4>
                        {canManage && (
                          <button type="button" aria-label={`Dodaj smjenu: ${trainer.full_name}, ${shortDate(day)}`}
                            onClick={() => open({ kind: "edit", date: day, trainerId: trainer.id })}
                            className="grid size-8 place-items-center rounded-lg text-xl font-medium text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900">+</button>
                        )}
                      </div>
                      {dayShifts.length ? (
                        <ul className="space-y-2">
                          {dayShifts.map((shift) => (
                            <li key={shift.id}>
                              {canManage ? (
                                <button type="button" onClick={() => open({ kind: "edit", shift })}
                                  aria-label={`Uredi smjenu: ${trainer.full_name}, ${shortDate(day)}, ${shiftTime(shift)}`}
                                  className="flex w-full flex-wrap items-center justify-between gap-x-2 rounded-lg bg-blue-100 px-2 py-2 text-left text-xs font-semibold text-blue-950 hover:bg-blue-200 dark:bg-blue-900 dark:text-blue-100 dark:hover:bg-blue-900">
                                  <span className="whitespace-nowrap tabular-nums">{shiftTime(shift)}</span>
                                  <span className="underline underline-offset-2">Uredi</span>
                                </button>
                              ) : (
                                <p className="rounded-lg bg-blue-100 px-2 py-2 text-xs font-semibold whitespace-nowrap tabular-nums text-blue-900 dark:bg-blue-900 dark:text-blue-200">{shiftTime(shift)}</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="self-center rounded-lg bg-slate-100 px-2 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">Slobodan dan</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {canManage && dialog && (
        <ShiftDialog key={dialog.kind} detail={dialog} trainers={trainers} monday={monday} currentDate={currentDate} rotation={rotation}
          onClose={() => setDialog(null)}
          onRemove={(shift) => setDialog({ kind: "remove", shift })}
          onSaved={(message) => {
            setNotice(message);
            requestAnimationFrame(() => {
              if (document.activeElement === document.body) addButton.current?.focus();
            });
          }} />
      )}
    </>
  );
}

function ShiftDialog({ detail, trainers, monday, currentDate, rotation, onClose, onRemove, onSaved }: {
  detail: Dialog;
  trainers: Trainer[];
  monday: string;
  currentDate: string;
  rotation: ShiftRotation | null;
  onClose: () => void;
  onRemove: (shift: Shift) => void;
  onSaved: (message: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [morning, setMorning] = useState<FridayTrainer>(rotation?.friday_first_morning ?? "domagoj");
  const afternoon = morning === "domagoj" ? "luka" : "domagoj";
  const [pending, startTransition] = useTransition();
  const shift = "shift" in detail ? detail.shift : undefined;
  const title = detail.kind === "rotation" ? "Rotacija petkom" : detail.kind === "copy" ? "Kopiraj prethodni tjedan" : detail.kind === "remove" ? "Ukloni smjenu" : shift ? "Uredi smjenu" : "Dodaj smjenu";
  const trainer = trainers.find((item) => item.id === shift?.trainer_id);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  function submit(form: HTMLFormElement) {
    if (pending) return;
    setError("");
    const data = new FormData(form);
    startTransition(async () => {
      try {
        let result: ScheduleResult;
        if (detail.kind === "copy") result = await copyPreviousWeek(monday);
        else if (detail.kind === "rotation") result = await saveShiftRotation(data);
        else if (detail.kind === "remove") result = await removeShift(detail.shift.id, detail.shift);
        else result = await saveShift(detail.shift?.id ?? null, data, detail.shift);
        if (result.ok) {
          ref.current?.close();
          onSaved(result.message);
        } else {
          setError(result.message);
        }
      } catch {
        setError("Radnja nije uspjela. Pokušajte ponovno.");
      }
    });
  }

  return (
    <dialog ref={ref} aria-labelledby="shift-dialog-title" onClose={onClose}
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      className={`${panel} m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto p-5 text-foreground shadow-2xl backdrop:bg-slate-950/55 sm:p-6`}>
      <h2 id="shift-dialog-title" className="mb-4 text-xl font-semibold">{title}</h2>
      <form onSubmit={(event) => { event.preventDefault(); submit(event.currentTarget); }}>
        <fieldset disabled={pending} className="space-y-4 disabled:opacity-60">
          {detail.kind === "rotation" && (
            <>
              <div className="space-y-1 text-sm font-medium">
                <label className="block" htmlFor="rotation-first-friday">Početni petak</label>
                <EuropeanDateInput id="rotation-first-friday" calendarLabel="Odaberi početni petak"
                  className={field} name="first_friday" required
                  defaultValue={rotation?.friday_rotation_start ?? rotation?.first_friday ?? addDays(mondayOf(currentDate), 4)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Jutro (07:00–13:00)</span>
                  <select className={field} name="friday_first_morning" value={morning}
                    onChange={(event) => setMorning(event.target.value === "luka" ? "luka" : "domagoj")}>
                    <option value="domagoj">Domagoj</option>
                    <option value="luka">Luka</option>
                  </select>
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Popodne (15:30–21:30)</span>
                  <select className={field} value={afternoon}
                    onChange={(event) => setMorning(event.target.value === "luka" ? "domagoj" : "luka")}>
                    <option value="domagoj">Domagoj</option>
                    <option value="luka">Luka</option>
                  </select>
                </label>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">Smjene se zamijene svaki sljedeći petak.</p>
            </>
          )}
          {detail.kind === "edit" && (
            <>
              {shift?.recurring_slot && <p className="text-sm text-slate-600 dark:text-slate-300">Promjena vrijedi samo za ovu smjenu.</p>}
              <label className="block space-y-1 text-sm font-medium">
                <span>Trener</span>
                <select className={field} name="trainer_id" required defaultValue={shift?.trainer_id ?? detail.trainerId ?? ""}>
                  <option value="" disabled>Odaberite trenera</option>
                  {trainers.map(({ id, full_name }) => <option key={id} value={id}>{full_name}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>Datum</span>
                <EuropeanDateInput className={field} name="shift_date" required min={monday} max={addDays(monday, 6)} defaultValue={shift?.shift_date ?? detail.date ?? monday} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Početak</span>
                  <input className={field} name="start_time" type="text" required pattern={timePattern} maxLength={5} placeholder="HH:mm" title="Unesite vrijeme u 24-satnom formatu, npr. 14:30." defaultValue={shift?.start_time.slice(0, 5)} />
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Završetak</span>
                  <input className={field} name="end_time" type="text" required pattern={timePattern} maxLength={5} placeholder="HH:mm" title="Unesite vrijeme u 24-satnom formatu, npr. 14:30." defaultValue={shift?.end_time.slice(0, 5)} />
                </label>
              </div>
            </>
          )}
          {detail.kind === "copy" && (
            <p className="text-sm">
              Kopirati ručno spremljene smjene iz tjedna {shortDate(addDays(monday, -7))} – {shortDate(addDays(monday, -1))} u prikazani tjedan?
              Postojeće smjene ostaju, a preklapanje zaustavlja cijelo kopiranje.
            </p>
          )}
          {detail.kind === "remove" && (
            <p className="text-sm">Ukloniti smjenu za <strong>{trainer?.full_name}</strong>, {shortDate(detail.shift.shift_date)} od {shiftTime(detail.shift)}?</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => ref.current?.close()}>Odustani</button>
            <button type="submit" className={detail.kind === "remove" ? "rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800" : primary}>
              {detail.kind === "rotation" ? "Spremi rotaciju" : detail.kind === "copy" ? "Potvrdi kopiranje" : detail.kind === "remove" ? "Potvrdi uklanjanje" : "Spremi smjenu"}
            </button>
            {detail.kind === "edit" && detail.shift && (
              <button type="button" className="rounded-lg px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950"
                onClick={() => { if (detail.shift) onRemove(detail.shift); }}>Ukloni</button>
            )}
          </div>
        </fieldset>
        {pending && <p role="status" className="mt-4 text-sm">Obrada zahtjeva…</p>}
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      </form>
    </dialog>
  );
}
