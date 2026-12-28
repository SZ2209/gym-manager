"use client";

import { EuropeanDateInput } from "@/app/components/european-date-input";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { addDays, isDate, shortDate, weekday, type Shift, type Trainer } from "@/app/raspored-trenera/schedule";
import { addGroupMember, archiveTemplate, changeIndividualMember, confirmGroupAttendance, removeGroupMember, saveSession, saveTemplate, setGroupMemberAttendance, setIndividualMemberAttendance, setSessionCancellation, setWeeklyMember } from "./actions";
import { attendanceLabel, defaultCapacity, eligibleTrainers, endTime, trainingKinds, timePattern, trainingDurationMinutes, trainingLabels, type GroupMember, type Kind, type SelectableMember, type Occurrence, type Result, type Template, type WeeklyMember } from "./calendar";

import { MemberPicker } from "./member-picker";
import { AttendanceIcon } from "./attendance-icon";

export type EditTarget = { kind: "template"; template?: Template } | { kind: "session"; session?: Occurrence; date: string };

const field = "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
const primary = "rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50";
const secondary = "rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800";
const danger = "rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm font-medium"><span>{label}</span>{children}</label>;
}

export function CalendarEditor({ target, monday, currentDate, canManage, recurringTemplateId, weeklyTemplateId, weeklyMembers, trainers, shifts, members, membersUnavailable, memberGenderUnavailable, onClose, onSaved }: {
  target: EditTarget;
  monday: string;
  currentDate: string;
  canManage: boolean;
  recurringTemplateId?: string;
  weeklyTemplateId?: string;
  weeklyMembers: WeeklyMember[];
  trainers: Trainer[];
  shifts: Shift[];
  members: SelectableMember[];
  membersUnavailable: boolean;
  memberGenderUnavailable: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const template = target.kind === "template" ? target.template : undefined;
  const session = target.kind === "session" ? target.session : undefined;
  const individual = target.kind === "session" && (!session || session.kind === "individual");
  const creatingIndividual = individual && !session;
  const registeredMembers: GroupMember[] = individual && session?.client_id
    ? [{ client_id: session.client_id, member: session.member, attended: session.attended }] : session?.group_members ?? [];
  const requiredGender = session?.kind === "male-group" ? "male" : session?.kind === "female-group" ? "female" : null;
  const groupOptions = session?.template_id && !individual
    ? members.filter(({ id, gender }) => (!requiredGender || gender === requiredGender)
      && !session.group_members.some(({ client_id }) => client_id === id))
    : [];
  const [templateKind, setTemplateKind] = useState<Kind>(template?.kind ?? trainingKinds[0]);
  const firstDate = session?.session_date ?? monday;
  const earliestEdit = isDate(template?.valid_from) && template.valid_from > currentDate ? template.valid_from : currentDate;
  const [effectiveDate, setEffectiveDate] = useState(firstDate > earliestEdit ? firstDate : earliestEdit);
  const [bookingCount, setBookingCount] = useState(0);
  const [weeklyCount, setWeeklyCount] = useState(0);
  const [repeatMember, setRepeatMember] = useState(false);
  const archiveId = template?.id ?? recurringTemplateId;
  const canEditWeekly = canManage && Boolean(weeklyTemplateId) && !session?.is_cancelled;
  const [date, setDate] = useState(target.kind === "session" ? target.date : monday);
  const [start, setStart] = useState((template ?? session)?.start_time.slice(0, 5) ?? "");
  const [trainerId, setTrainerId] = useState(session?.trainer_id ?? "");
  const [confirmation, setConfirmation] = useState<"archive" | "cancel" | "restore" | null>(null);
  const [memberNotice, setMemberNotice] = useState("");
  const [pickerVersion, setPickerVersion] = useState(0);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const validTime = new RegExp(`^${timePattern}$`).test(start);
  const candidates = target.kind === "session" && validTime && isDate(date)
    ? eligibleTrainers(shifts, date, start, session?.duration_minutes ?? trainingDurationMinutes) : [];
  const onDuty = candidates.map((id) => trainers.find((trainer) => trainer.id === id)?.full_name).filter(Boolean).join(", ");
  const title = target.kind === "template" ? template ? "Uredi stalni termin" : "Dodaj stalni termin"
    : session ? "Detalji termina" : "Dodaj individualni termin";

  useEffect(() => {
    const element = ref.current;
    if (element && !element.open) element.showModal();
  }, []);

  function confirm(next: typeof confirmation) {
    setError("");
    setBookingCount(0);
    setWeeklyCount(0);
    setConfirmation(next);
  }

  function run(action: () => Promise<Result>, keepOpen = false) {
    if (pending) return;
    setError("");
    setMemberNotice("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          if (keepOpen) {
            setMemberNotice(result.message);
            setPickerVersion((version) => version + 1);
            setRepeatMember(false);
          } else {
            ref.current?.close();
            onSaved(result.message);
          }
        } else {
          setBookingCount(result.bookingCount ?? 0);
          setWeeklyCount(result.weeklyCount ?? 0);
          setError(result.message);
        }
      } catch {
        setError("Radnja nije uspjela. Pokušajte ponovno.");
      }
    });
  }

  function submit(form: HTMLFormElement) {
    if (!canManage) return;
    if (confirmation === "archive" && archiveId) {
      return run(() => archiveTemplate(archiveId, effectiveDate, bookingCount > 0 || weeklyCount > 0));
    }
    if ((confirmation === "cancel" || confirmation === "restore") && session) {
      const { id, template_id, session_date } = session;
      return run(() => setSessionCancellation({ id, template_id, session_date }, confirmation === "cancel"));
    }

    const data = new FormData(form);
    if (target.kind === "template") return run(() => saveTemplate(template?.id ?? null, data));
    const source = session ? { id: session.id, template_id: session.template_id, session_date: session.session_date } : null;
    return run(() => saveSession(source, data));
  }

  function changeWeekly(clientId: string, enabled: boolean) {
    if (!canEditWeekly || !weeklyTemplateId || !session) return;
    const sessionDate = session.session_date;
    run(() => setWeeklyMember(weeklyTemplateId, sessionDate, clientId, enabled), true);
  }

  function selectMember(clientId: string) {
    if (session) {
      if (repeatMember && canEditWeekly) return changeWeekly(clientId, true);
      const { id, template_id, session_date } = session;
      if (individual) return run(() => changeIndividualMember({ id, template_id, session_date }, clientId, "add"), true);
      if (template_id) return run(() => addGroupMember({ id, template_id, session_date }, clientId), true);
      return;
    }

    const form = formRef.current;
    if (!form?.reportValidity()) return;
    const data = new FormData(form);
    data.set("client_id", clientId);
    run(() => saveSession(null, data));
  }

  return (
    <dialog ref={ref} aria-labelledby="calendar-editor-title" onClose={onClose}
      onCancel={(event) => { if (pending) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-foreground shadow-2xl backdrop:bg-slate-950/55 dark:border-slate-700 dark:bg-slate-900 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id="calendar-editor-title" className="text-xl font-semibold">{title}</h2>
        <button type="button" aria-label="Zatvori" disabled={pending} onClick={() => ref.current?.close()} className="rounded-lg px-2 text-xl hover:bg-slate-100 dark:hover:bg-slate-800">×</button>
      </div>
      {session && (
        <div className="mb-4 space-y-1 text-sm">
          <p className="font-semibold">{trainingLabels[session.kind]} · {shortDate(session.session_date)} · {session.start_time.slice(0, 5)} – {endTime(session.start_time, session.duration_minutes)}</p>
          {session.is_cancelled && <p className="font-semibold">Otkazano</p>}
          <p>{session.trainer_id
            ? trainers.find(({ id }) => id === session.trainer_id)?.full_name ?? "Dodijeljen trener"
            : session.is_cancelled ? "Trener nije dodijeljen"
              : onDuty || (candidates.length ? "Trener u smjeni" : "Nijedan trener ne pokriva cijeli termin.")}</p>
        </div>
      )}
      <form hidden={!canManage} ref={formRef} onSubmit={(event) => { event.preventDefault(); if (!creatingIndividual) submit(event.currentTarget); }}>
        <fieldset disabled={pending} className="space-y-4 disabled:opacity-60">
          <div hidden={confirmation !== null}>
            <fieldset disabled={confirmation !== null} className="space-y-4">
              {target.kind === "template" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Dan u tjednu">
                    <select className={field} name="weekday" defaultValue={template?.weekday ?? 1}>
                      {Array.from({ length: 7 }, (_, index) => (
                        <option key={index} value={index + 1}>{weekday(addDays(monday, index))}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Vrsta treninga">
                    <select className={field} name="kind" value={templateKind} onChange={(event) => {
                      const kind = trainingKinds.find((value) => value === event.target.value);
                      if (kind) setTemplateKind(kind);
                    }}>
                      {trainingKinds.map((kind) => <option key={kind} value={kind}>{trainingLabels[kind]}</option>)}
                    </select>
                  </Field>
                </div>
              ) : !session?.template_id && (
                <Field label="Datum">
                  <EuropeanDateInput className={field} name="session_date" required min={monday} max={addDays(monday, 6)}
                    value={date} onDateChange={setDate} />
                </Field>
              )}
              {target.kind === "template" && (
                <Field label="Vrijedi od">
                  <EuropeanDateInput className={field} name="effective_date" required min={earliestEdit}
                    value={effectiveDate} onDateChange={setEffectiveDate} />
                </Field>
              )}
              <Field label="Početak (24 h)">
                <input className={field} name="start_time" required pattern={timePattern} maxLength={5}
                  placeholder="HH:mm" title="Unesite vrijeme u 24-satnom formatu, npr. 14:30."
                  value={start} onChange={(event) => setStart(event.target.value)} />
              </Field>
              {(target.kind === "template" ? templateKind !== "individual" : session?.template_id && !individual) && (
                <Field label="Kapacitet">
                  <input className={field} name="capacity" type="number" required min={1} max={32767}
                    defaultValue={template?.kind === "individual" ? defaultCapacity : (template ?? session)?.capacity ?? defaultCapacity} />
                </Field>
              )}
              {target.kind === "session" && (
                <div className="space-y-2">
                  <Field label="Dodijeljeni trener">
                    <select className={field} name="trainer_id" value={trainerId} onChange={(event) => setTrainerId(event.target.value)}>
                      <option value="">Prema smjeni{onDuty ? ` · ${onDuty}` : ""}</option>
                      {trainers.map(({ id, full_name }) => (
                        <option key={id} value={id}>{full_name}{candidates.includes(id) ? " · pokriva termin" : ""}</option>
                      ))}
                    </select>
                  </Field>
                  {validTime && candidates.length === 0 && (
                    <p className="text-sm text-amber-800 dark:text-amber-300">Nijedan trener ne pokriva cijeli termin.</p>
                  )}
                  {validTime && candidates.length > 0 && trainerId && !candidates.includes(trainerId) && (
                    <p className="text-sm text-amber-800 dark:text-amber-300">Odabrani trener nema smjenu tijekom cijelog termina.</p>
                  )}
                  {!trainerId && candidates.length > 1 && (
                    <p className="text-sm text-slate-600 dark:text-slate-300">Više trenera pokriva termin. Odaberite trenera s popisa.</p>
                  )}
                </div>
              )}
            </fieldset>
          </div>

          {confirmation === "archive" ? (
            <div className="space-y-2 rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">
              <p>{weeklyCount > 0
                ? `Ovaj termin ima tjedne upise (${weeklyCount}). Ponavljanje i buduće rezervacije bit će otkazani od odabranog datuma. Potvrdite uklanjanje.`
                : bookingCount > 0
                ? `Buduće rezervacije (${bookingCount}) bit će otkazane i sačuvane u evidenciji. Potvrdite uklanjanje.`
                : "Termin se od odabranog datuma prestaje ponavljati. Prethodni termini i njihove rezervacije ostaju sačuvani."}</p>
              <Field label="Ukloni od datuma">
                <EuropeanDateInput className={field} required min={currentDate} value={effectiveDate} onDateChange={(date) => {
                  setEffectiveDate(date);
                  setBookingCount(0);
                  setWeeklyCount(0);
                  setError("");
                }} />
              </Field>
            </div>
          ) : confirmation && (
            <p className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">
              {confirmation === "cancel" ? `Otkazati samo termin za ${shortDate(session?.session_date ?? date)}?` : "Vratiti ovaj termin u raspored?"}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => confirmation ? confirm(null) : ref.current?.close()}>Odustani</button>
            {confirmation ? (
              <button type="submit" className={confirmation === "restore" ? primary : danger}>
                {confirmation === "archive" ? "Potvrdi uklanjanje" : confirmation === "cancel" ? "Potvrdi otkazivanje" : "Vrati termin"}
              </button>
            ) : (
              <>
                {!creatingIndividual && (
                  <button type="submit" className={primary}>{target.kind === "template" ? "Spremi stalni termin" : "Spremi termin"}</button>
                )}
                {archiveId && <button type="button" className={secondary} onClick={() => confirm("archive")}>Ukloni iz stalnog rasporeda</button>}
                {session && (
                  <button type="button" className={secondary} onClick={() => confirm(session.is_cancelled ? "restore" : "cancel")}>
                    {session.is_cancelled ? "Vrati termin" : "Otkaži samo ovaj termin"}
                  </button>
                )}
              </>
            )}
          </div>
        </fieldset>
      </form>

      {session && !confirmation && (
        <section className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700" aria-labelledby="registered-members-title">
          <h3 id="registered-members-title" className="text-sm font-semibold">Prijavljeni članovi</h3>
          {!individual && !session.is_cancelled && session.session_date <= currentDate
            && session.attendance_confirmed_at !== undefined && session.id && registeredMembers.length > 0 && (
              session.attendance_confirmed_at
                ? <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">Dolasci potvrđeni</p>
                : <button type="button" className={secondary} disabled={pending} onClick={() => {
                  const id = session.id;
                  if (id) run(() => confirmGroupAttendance(id), true);
                }}>Potvrdi dolaske</button>
          )}
          <p className={session.bookedCount > session.capacity ? "text-sm text-amber-800 dark:text-amber-300" : "text-sm"}>
            Popunjenost {session.bookedCount}/{session.capacity}
            {session.bookedCount > session.capacity && " · Kapacitet prekoračen"}
          </p>
          {individual && session.client_id && session.attended === undefined && (
            <p role="status" className="text-sm text-amber-800 dark:text-amber-300">
              Za evidenciju dolaska na individualni termin primijenite migraciju 010 u Supabaseu.
            </p>
          )}
          {registeredMembers.length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">Nema prijavljenih članova.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-slate-700 dark:border-slate-700">
              {registeredMembers.map(({ client_id, member, attended }, index) => {
                const name = member ? `${member.first_name} ${member.last_name}` : "Član nije dostupan";
                const sessionId = session.id;
                const isWeekly = weeklyMembers.some((entry) => entry.client_id === client_id);
                return (
                  <li key={client_id} className="flex items-center gap-6 px-3 py-2 text-sm">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 tabular-nums">{index + 1}.</span>
                      <div className="min-w-0 break-words">
                        <span>{name}</span>
                        {isWeekly ? (
                          <span className="block text-xs text-slate-600 dark:text-slate-300">Svaki tjedan</span>
                        ) : canEditWeekly && (
                          <button type="button" disabled={pending} className="block text-xs font-medium text-blue-700 underline dark:text-blue-300"
                            onClick={() => changeWeekly(client_id, true)}>Upiši svaki tjedan</button>
                        )}
                      </div>
                      {sessionId && attended !== undefined && (
                        <button type="button" disabled={pending} aria-pressed={attended}
                          aria-label={`Prisutan/na: ${name}`} title={attendanceLabel(attended)}
                          className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60 dark:hover:bg-slate-800"
                          onClick={() => run(() => individual
                            ? setIndividualMemberAttendance(sessionId, client_id, !attended)
                            : setGroupMemberAttendance(sessionId, client_id, !attended), true)}>
                          <AttendanceIcon attended={attended} />
                        </button>
                      )}
                    </div>
                    {sessionId && (
                      <button type="button" disabled={pending} aria-label={`Ukloni s termina: ${name}`}
                        className="ml-auto shrink-0 rounded-lg px-2 py-1 font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 dark:text-red-300 dark:hover:bg-red-950"
                        onClick={() => run(() => individual
                          ? changeIndividualMember({ id: sessionId, template_id: session.template_id, session_date: session.session_date }, client_id, "remove")
                          : removeGroupMember(sessionId, client_id), true)}>Ukloni</button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {canEditWeekly && weeklyMembers.length > 0 && !confirmation && (
        <details className="mt-4 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
          <summary className="cursor-pointer font-semibold">Tjedni upisi ({weeklyMembers.length})</summary>
          <ul className="mt-2 space-y-2">
            {weeklyMembers.map(({ client_id, ends_on }) => {
              const member = members.find(({ id }) => id === client_id) ?? registeredMembers.find((entry) => entry.client_id === client_id)?.member;
              return (
                <li key={client_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{member ? `${member.first_name} ${member.last_name}` : "Član nije dostupan"}</span>
                  {ends_on ? (
                    <span className="text-xs text-slate-600 dark:text-slate-300">Upis završava {shortDate(addDays(ends_on, -1))}</span>
                  ) : (
                    <button type="button" disabled={pending} className={secondary} onClick={() => changeWeekly(client_id, false)}>
                      Prekini nakon ovog termina
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Prekid uklanja sljedeće automatske rezervacije. Ručne rezervacije i evidentirani izostanci ostaju.</p>
        </details>
      )}

      {((individual && !session?.client_id) || (!individual && session?.template_id)) && !session?.is_cancelled && !confirmation && (
        <fieldset disabled={pending} className="mt-4 space-y-3 disabled:opacity-60">
          <legend className="mb-2 text-sm font-semibold">
            {creatingIndividual ? "Odaberi člana za spremanje termina" : "Dodaj člana na termin"}
          </legend>
          {!individual && session && session.bookedCount >= session.capacity && (
            <p className="text-sm text-amber-800 dark:text-amber-300">Termin je popunjen. Dodavanjem člana prekoračit ćete kapacitet.</p>
          )}
          {canEditWeekly && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={repeatMember} onChange={(event) => setRepeatMember(event.currentTarget.checked)} className="size-4 accent-blue-600" />
              Upiši svaki tjedan
            </label>
          )}
          {membersUnavailable ? (
            <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Popis članova nije moguće učitati. Osvježite kalendar.</p>
          ) : requiredGender && memberGenderUnavailable ? (
            <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Za dodavanje u ovu grupu potrebno je omogućiti evidenciju spola članova u Supabaseu.</p>
          ) : (individual ? members : groupOptions).length === 0 ? (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {requiredGender === "male" ? "Nema dostupnih članova evidentiranih kao muški."
                : requiredGender === "female" ? "Nema dostupnih članica evidentiranih kao ženske." : "Nema dostupnih članova za dodavanje."}
            </p>
          ) : (
            <MemberPicker key={pickerVersion} members={individual ? members : groupOptions} initialMember={null}
              inputClass={field} onSelect={(member) => selectMember(member.id)} />
          )}
        </fieldset>
      )}
      {pending && <p role="status" className="mt-3 text-sm">Spremanje…</p>}
      {memberNotice && <p role="status" className="mt-3 text-sm text-emerald-800 dark:text-emerald-200">{memberNotice}</p>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
    </dialog>
  );
}
