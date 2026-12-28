"use server";

import { revalidatePath } from "next/cache";
import { verifyProfile } from "@/app/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { isDate, timeInSeconds, today } from "@/app/raspored-trenera/schedule";
import { calendarPath, trainingKinds, sessionFields, templateApplies, templateFields, timePattern, trainingDurationMinutes, type Result, type SessionTarget, type StoredSession, type Template } from "./calendar";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const time = new RegExp(`^${timePattern}$`);

async function staffClient(adminOnly = true) {
  const supabase = await createClient({ writable: true });
  const access = await verifyProfile(supabase);
  return access.status === "active" && (!adminOnly || access.user.role === "administrator") ? supabase : null;
}

type Client = NonNullable<Awaited<ReturnType<typeof staffClient>>>;

function fail(message: string): Result {
  return { ok: false, message };
}

function success(message: string): Result {
  revalidatePath(calendarPath);
  revalidatePath("/");
  revalidatePath("/nedolasci");
  return { ok: true, message };
}

function databaseError(code: string) {
  if (code === "42501") return fail("Nemate dopuštenje za ovu radnju.");
  if (["23505", "23P01"].includes(code)) return fail("Predložak ili zapis za taj datum već postoji. Osvježite kalendar.");
  if (code === "23503" || code === "23514") return fail("Termin ili povezani podaci više nisu valjani. Osvježite kalendar i provjerite unos.");
  return fail("Radnja nije uspjela. Pokušajte ponovno.");
}

function validId(value: unknown): value is string {
  return typeof value === "string" && uuid.test(value);
}

function positiveInteger(value: FormDataEntryValue | null, max: number) {
  const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 0;
  return number > 0 && number <= max ? number : 0;
}

function readTiming(form: FormData, individual = false, duration = trainingDurationMinutes) {
  const start_time = form.get("start_time");
  const capacity = individual ? 1 : positiveInteger(form.get("capacity"), 32767);
  if (typeof start_time !== "string" || !time.test(start_time) || !capacity
    || timeInSeconds(start_time) + duration * 60 > 86400) return null;
  return { start_time, duration_minutes: duration, capacity };
}

export async function saveTemplate(id: string | null, form: FormData): Promise<Result> {
  const supabase = await staffClient();
  if (!supabase) return fail("Samo aktivni administrator može uređivati predloške.");
  if (id !== null && !validId(id)) return fail("Predložak nije valjan.");

  const kind = trainingKinds.find((value) => value === form.get("kind"));
  const weekday = positiveInteger(form.get("weekday"), 7);
  const effectiveDate = form.get("effective_date");
  let duration = trainingDurationMinutes;
  if (id) {
    const { data, error } = await supabase.from("training_templates").select("duration_minutes").eq("id", id).maybeSingle();
    if (error) return databaseError(error.code);
    if (!data) return fail("Predložak više nije dostupan.");
    duration = data.duration_minutes;
  }
  const timing = readTiming(form, kind === "individual", duration);
  if (!kind || !weekday || !timing || !isDate(effectiveDate) || effectiveDate < today()) {
    return fail("Provjerite dan, vrstu, vrijeme, kapacitet i datum početka. Termin mora završiti do ponoći.");
  }

  const { error } = await supabase.rpc("change_training_template", {
    target_template: id, effective_date: effectiveDate, new_weekday: weekday,
    new_kind: kind, new_start: timing.start_time, new_duration: timing.duration_minutes,
    new_capacity: timing.capacity, confirm_bookings: false,
  });
  if (error?.code === "22023") return fail("Odaberite datum od kojeg će vrijediti nova verzija termina.");
  return error ? databaseError(error.code) : success("Stalni termin je spremljen.");
}

export async function archiveTemplate(id: string, effectiveDate: unknown, confirmBookings: boolean): Promise<Result> {
  const supabase = await staffClient();
  if (!supabase) return fail("Samo aktivni administrator može uklanjati predloške.");
  if (!validId(id) || !isDate(effectiveDate) || effectiveDate < today() || typeof confirmBookings !== "boolean") {
    return fail("Odaberite valjani datum uklanjanja.");
  }
  const withWeekly = await supabase.rpc("archive_training_template_with_weekly_members", {
    target_template: id, effective_date: effectiveDate, confirmed: confirmBookings,
  });
  if (withWeekly.error?.code !== "PGRST202") {
    if (withWeekly.error) return databaseError(withWeekly.error.code);
    const { bookings, weekly } = withWeekly.data as { bookings: number; weekly: number };
    if (bookings > 0 || weekly > 0) {
      return { ok: false, message: "Potvrdite uklanjanje termina iz stalnog rasporeda.", bookingCount: bookings, weeklyCount: weekly };
    }
    return success("Termin je uklonjen iz stalnog rasporeda.");
  }

  const { data, error } = await supabase.rpc("change_training_template", {
    target_template: id, effective_date: effectiveDate, new_weekday: null,
    new_kind: null, new_start: null, new_duration: null, new_capacity: null,
    confirm_bookings: confirmBookings,
  });
  if (error) return databaseError(error.code);
  if (typeof data === "number" && data > 0) {
    return { ok: false, message: "Postoje buduće rezervacije za ovaj termin. Potvrdite uklanjanje.", bookingCount: data };
  }
  return success("Termin je uklonjen iz stalnog rasporeda.");
}

async function readSource(supabase: Client, target: SessionTarget | null) {
  if (target === null) return { source: null };
  if (!target || !isDate(target.session_date)) return { error: "Termin nije valjan." };
  if (validId(target.id)) {
    const { data, error } = await supabase.from("training_sessions").select(sessionFields).eq("id", target.id).maybeSingle();
    if (error || !data) return { error: "Termin nije dostupan. Osvježite kalendar." };
    const session: StoredSession = data;
    return { source: session };
  }
  if (target.id !== null || !validId(target.template_id)) return { error: "Termin nije valjan." };
  const { data, error } = await supabase.from("training_templates")
    .select(templateFields).eq("id", target.template_id).eq("is_active", true).maybeSingle();
  const day = new Date(target.session_date).getUTCDay() || 7;
  if (error || !data || data.weekday !== day) return { error: "Predložak se promijenio. Osvježite kalendar." };
  const template: Template = data;
  if (!templateApplies(template, target.session_date)) return { error: "Predložak nije dostupan za odabrani datum." };
  return {
    source: {
      id: null, template_id: template.id, session_date: target.session_date, kind: template.kind,
      start_time: template.start_time, duration_minutes: template.duration_minutes,
      capacity: template.capacity, trainer_id: null, client_id: null, is_cancelled: false,
    },
  };
}

async function saveDatedSession(supabase: Client, id: string | null, values: Partial<Omit<StoredSession, "id">>, message: string) {
  const table = supabase.from("training_sessions");
  const query = id ? table.update(values).eq("id", id) : table.insert(values);
  const { data, error } = await query.select("id").maybeSingle();
  if (error?.message === "Training is unavailable on a public holiday") {
    return fail("Na blagdan nema treninga. Odaberite drugi datum.");
  }
  if (error) return databaseError(error.code);
  return data ? success(message) : fail("Termin više nije dostupan.");
}

async function checkActiveMember(supabase: Client, clientId: string) {
  const { data, error } = await supabase.from("clients").select("id")
    .eq("id", clientId).eq("is_active", true).maybeSingle();
  if (error) return fail("Nije moguće provjeriti odabranog člana. Pokušajte ponovno.");
  return data ? null : fail("Odabrani član više nije dostupan. Osvježite kalendar.");
}

export async function saveSession(target: SessionTarget | null, form: FormData): Promise<Result> {
  const supabase = await staffClient();
  if (!supabase) return fail("Samo aktivni administrator može uređivati termine.");
  const { source, error } = await readSource(supabase, target);
  if (error) return fail(error);

  const kind = source?.kind ?? "individual";
  const session_date = source?.template_id ? source.session_date : form.get("session_date");
  const timing = readTiming(form, kind === "individual", source?.duration_minutes);
  const trainerId = form.get("trainer_id");
  if (!timing || !isDate(session_date) || (trainerId !== "" && !validId(trainerId))) {
    return fail("Provjerite datum, trenera, vrijeme i kapacitet. Termin mora završiti do ponoći.");
  }

  if (trainerId) {
    const { data, error } = await supabase.rpc("schedule_trainers");
    if (error) return databaseError(error.code);
    if (!(data as { id: string }[]).some(({ id }) => id === trainerId)) return fail("Odabrani trener nije dostupan.");
  }

  const values = { ...timing, session_date, kind, template_id: source?.template_id ?? null, trainer_id: trainerId || null };
  if (!source) {
    const memberId = form.get("client_id");
    if (!validId(memberId)) return fail("Odaberite člana za individualni termin.");
    const memberError = await checkActiveMember(supabase, memberId);
    if (memberError) return memberError;
    return saveDatedSession(supabase, null, { ...values, client_id: memberId }, "Termin je spremljen.");
  }

  return saveDatedSession(supabase, source.id, values, "Termin je spremljen.");
}

export async function changeIndividualMember(target: SessionTarget, clientId: string, operation: "add" | "remove"): Promise<Result> {
  const supabase = await staffClient(false);
  if (!supabase) return fail("Samo aktivno osoblje može mijenjati člana individualnog termina.");
  if (!target || !validId(clientId) || !isDate(target.session_date)
    || (target.id === null ? operation !== "add" || !validId(target.template_id) : !validId(target.id))
    || (operation !== "add" && operation !== "remove")) {
    return fail("Termin ili član nije valjan.");
  }

  const { data, error } = await supabase.rpc("change_individual_training_member", {
    target_session: target.id, target_template: target.template_id, target_date: target.session_date,
    target_client: clientId, operation,
  });
  if (error?.message === "Client is unavailable") return fail("Odabrani član više nije dostupan. Osvježite kalendar.");
  if (error) return databaseError(error.code);
  if (!data) {
    revalidatePath(calendarPath);
    return fail(operation === "add" ? "Termin je popunjen, otkazan ili više nije dostupan." : "Član više nije prijavljen na ovaj termin.");
  }
  return success(operation === "add" ? "Član je dodan na individualni termin." : "Član je uklonjen s individualnog termina.");
}

export async function setSessionCancellation(target: SessionTarget, cancelled: boolean): Promise<Result> {
  const supabase = await staffClient();
  if (!supabase) return fail("Samo aktivni administrator može otkazati ili vratiti termin.");
  if (typeof cancelled !== "boolean") return fail("Radnja nije valjana.");
  const { source, error } = await readSource(supabase, target);
  if (!source) return fail(error ?? "Termin više nije dostupan.");
  const message = cancelled ? "Termin je otkazan." : "Termin je ponovno aktivan.";
  if (source.id) return saveDatedSession(supabase, source.id, { is_cancelled: cancelled }, message);
  const { id, ...values } = source;
  return saveDatedSession(supabase, id, { ...values, is_cancelled: cancelled }, message);
}

export async function addGroupMember(target: SessionTarget, clientId: string): Promise<Result> {
  const supabase = await staffClient(false);
  if (!supabase) return fail("Samo aktivno osoblje može dodavati članove na grupni termin.");
  if (!validId(clientId)) return fail("Odaberite člana za grupni termin.");
  if (!target || !validId(target.template_id) || !isDate(target.session_date)
    || (target.id !== null && !validId(target.id))) return fail("Grupni termin nije valjan.");

  const { error } = await supabase.rpc("add_group_training_member", {
    target_session: target.id,
    target_template: target.template_id,
    target_date: target.session_date,
    target_client: clientId,
  });
  if (error?.code === "23505") return fail("Član je već dodan na ovaj termin.");
  if (error?.message === "Male group requires a male client") return fail("Za muški grupni trening odaberite člana koji je evidentiran kao muški.");
  if (error?.message === "Female group requires a female client") return fail("Za ženski grupni trening odaberite članicu koja je evidentirana kao ženska.");
  if (error?.code === "23514" || error?.code === "23503") return fail("Termin je otkazan ili termin odnosno član više nije dostupan.");
  if (error) return databaseError(error.code);
  return success("Član je dodan na grupni termin.");
}

export async function removeGroupMember(sessionId: string, clientId: string): Promise<Result> {
  const supabase = await staffClient(false);
  if (!supabase) return fail("Samo aktivno osoblje može uklanjati članove s grupnog termina.");
  if (!validId(sessionId) || !validId(clientId)) return fail("Termin ili član nije valjan.");

  const { error } = await supabase.from("training_group_members").delete()
    .eq("session_id", sessionId).eq("client_id", clientId);
  if (error?.code === "42501") return fail("Uklanjanje člana nije dopušteno. Provjerite ovlasti i migraciju za uklanjanje članova u Supabaseu.");
  if (error) return databaseError(error.code);
  return success("Član je uklonjen s grupnog termina.");
}

export async function setGroupMemberAttendance(sessionId: string, clientId: string, attended: boolean): Promise<Result> {
  const supabase = await staffClient(false);
  if (!supabase) return fail("Samo aktivno osoblje može uređivati evidenciju dolazaka.");
  if (!validId(sessionId) || !validId(clientId) || typeof attended !== "boolean") {
    return fail("Termin, član ili status dolaska nije valjan.");
  }

  const { data, error } = await supabase.from("training_group_members").update({ attended })
    .eq("session_id", sessionId).eq("client_id", clientId).select("client_id").maybeSingle();
  if (error) return databaseError(error.code);
  if (!data) {
    revalidatePath(calendarPath);
    return fail("Član više nije prijavljen na ovaj termin.");
  }
  return success("Dolazak je evidentiran.");
}

export async function setIndividualMemberAttendance(sessionId: string, clientId: string, attended: boolean): Promise<Result> {
  const supabase = await staffClient(false);
  if (!supabase) return fail("Samo aktivno osoblje može uređivati evidenciju dolazaka.");
  if (!validId(sessionId) || !validId(clientId) || typeof attended !== "boolean") {
    return fail("Termin, član ili status dolaska nije valjan.");
  }

  const { data, error } = await supabase.rpc("set_individual_training_attendance", {
    target_session: sessionId, target_client: clientId, present: attended,
  });
  if (error) return databaseError(error.code);
  if (!data) {
    revalidatePath(calendarPath);
    return fail("Član više nije prijavljen na ovaj termin.");
  }
  return success("Dolazak je evidentiran.");
}


export async function setWeeklyMember(templateId: string, date: string, clientId: string, enabled: boolean): Promise<Result> {
  const supabase = await staffClient();
  if (!supabase) return fail("Samo aktivni administrator može mijenjati tjedne upise.");
  if (!validId(templateId) || !validId(clientId) || !isDate(date) || date < today() || typeof enabled !== "boolean") {
    return fail("Predložak, datum ili član nisu valjani.");
  }

  const { error } = await supabase.rpc("set_weekly_training_member", {
    target_template: templateId, target_date: date, target_client: clientId, enabled,
  });
  if (error?.code === "PGRST202") return fail("Za tjedne upise primijenite migraciju 013 u Supabaseu.");
  if (error?.message === "Individual series is already booked") return fail("Za taj individualni termin već postoji tjedni upis ili rezervacija.");
  if (error?.message === "Client is ineligible for this group") return fail("Član ne odgovara vrsti grupnog termina.");
  if (error) return databaseError(error.code);
  return success(enabled ? "Član je upisan svaki tjedan." : "Tjedni upis je prekinut nakon ovog termina.");
}

export async function confirmGroupAttendance(sessionId: string): Promise<Result> {
  const supabase = await staffClient(false);
  if (!supabase || !validId(sessionId)) return fail("Termin nije dostupan.");
  const { data, error } = await supabase.rpc("confirm_group_attendance", { target_session: sessionId });
  if (error) return databaseError(error.code);
  if (!data) return fail("Dolaske možeš potvrditi nakon završetka grupnog termina.");
  revalidatePath("/clanarine");
  return success("Dolasci su potvrđeni.");
}
