"use server";

import { revalidatePath } from "next/cache";
import { verifyProfile } from "@/app/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { addDays, isDate, mondayOf, schedulePath, type ScheduleResult, type Shift } from "./schedule";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

async function getAdminClient() {
  const supabase = await createClient({ writable: true });
  const access = await verifyProfile(supabase);
  return access.status === "active" && access.user.role === "administrator" ? supabase : null;
}

function failure(message: string): ScheduleResult {
  return { ok: false, message };
}

function databaseError(code: string, copying = false) {
  if (code === "23P01") return failure(copying
    ? "Kopiranje nije izvršeno jer se smjene preklapaju s postojećim rasporedom."
    : "Trener već ima smjenu koja se preklapa s tim terminom.");
  if (code === "42501") return failure("Nemate dopuštenje za upravljanje smjenama.");
  if (code === "23503") return failure("Odabrani trener više nije dostupan.");
  if (code === "23514") return failure("Završetak smjene mora biti nakon početka.");
  if (["PGRST205", "PGRST202", "42P01"].includes(code)) return failure("Modul rasporeda još nije postavljen u Supabaseu.");
  return failure("Radnja nije uspjela. Pokušajte ponovno.");
}

function success(message: string): ScheduleResult {
  revalidatePath(schedulePath);
  revalidatePath("/");
  revalidatePath("/kalendar");
  return { ok: true, message };
}

export async function saveShift(id: string | null, form: FormData, recurring?: Pick<Shift, "shift_date" | "recurring_slot">): Promise<ScheduleResult> {
  const supabase = await getAdminClient();
  if (!supabase) return failure("Samo aktivni administrator može uređivati smjene.");
  if (id !== null && (typeof id !== "string" || !uuid.test(id))) return failure("Odabrana smjena nije valjana.");

  const trainerId = form.get("trainer_id");
  const date = form.get("shift_date");
  const start = form.get("start_time");
  const end = form.get("end_time");
  if (typeof trainerId !== "string" || !uuid.test(trainerId) || !isDate(date)) {
    return failure("Odaberite trenera i unesite valjan datum.");
  }
  if (typeof start !== "string" || typeof end !== "string" || !time.test(start) || !time.test(end) || end <= start) {
    return failure("Unesite valjano vrijeme. Završetak smjene mora biti nakon početka.");
  }

  const { data: trainers, error: rosterError } = await supabase.rpc("schedule_trainers");
  if (rosterError) return databaseError(rosterError.code);
  if (!(trainers as { id: string }[]).some((trainer) => trainer.id === trainerId)) {
    return failure("Odabrani trener više nije dostupan.");
  }

  if (recurring?.recurring_slot) {
    return replaceRecurring(supabase, recurring, { trainerId, date, start, end });
  }

  const values = { trainer_id: trainerId, shift_date: date, start_time: start, end_time: end };
  const shifts = supabase.from("trainer_shifts");
  const query = id === null ? shifts.insert(values) : shifts.update(values).eq("id", id);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) return databaseError(error.code);
  if (!data) return failure("Smjena više nije dostupna. Osvježite raspored.");
  return success(id === null ? "Smjena je dodana." : "Smjena je spremljena.");
}

export async function removeShift(id: string, recurring?: Pick<Shift, "shift_date" | "recurring_slot">): Promise<ScheduleResult> {
  const supabase = await getAdminClient();
  if (!supabase) return failure("Samo aktivni administrator može uklanjati smjene.");
  if (typeof id !== "string" || !uuid.test(id)) return failure("Odabrana smjena nije valjana.");

  if (recurring?.recurring_slot) return replaceRecurring(supabase, recurring);

  const { data, error } = await supabase.from("trainer_shifts").delete().eq("id", id).select("id").maybeSingle();
  if (error) return databaseError(error.code);
  if (!data) return failure("Smjena više nije dostupna. Osvježite raspored.");
  return success("Smjena je uklonjena.");
}

export async function copyPreviousWeek(monday: string): Promise<ScheduleResult> {
  const supabase = await getAdminClient();
  if (!supabase) return failure("Samo aktivni administrator može kopirati raspored.");
  if (!isDate(monday) || mondayOf(monday) !== monday) return failure("Odaberite valjani tjedan.");

  const { data, error } = await supabase.rpc("copy_previous_trainer_week", { target_monday: monday });
  if (error) return databaseError(error.code, true);
  if (data === 0) return failure("U prethodnom tjednu nema smjena za kopiranje.");
  return success("Raspored iz prethodnog tjedna je kopiran.");
}


async function replaceRecurring(
  supabase: NonNullable<Awaited<ReturnType<typeof getAdminClient>>>,
  original: Pick<Shift, "shift_date" | "recurring_slot">,
  replacement?: { trainerId: string; date: string; start: string; end: string },
) {
  if (!isDate(original.shift_date) || (original.recurring_slot !== "morning" && original.recurring_slot !== "afternoon")) {
    return failure("Odabrana smjena nije valjana.");
  }
  const { error } = await supabase.rpc("replace_recurring_trainer_shift", {
    original_day: original.shift_date, original_slot: original.recurring_slot,
    new_trainer: replacement?.trainerId ?? null, new_day: replacement?.date ?? null,
    new_start: replacement?.start ?? null, new_end: replacement?.end ?? null,
  });
  if (error?.code === "22023") return failure("Smjena se u međuvremenu promijenila. Osvježite raspored.");
  if (error) return databaseError(error.code);
  return success(replacement ? "Smjena je promijenjena za odabrani datum." : "Smjena je uklonjena za odabrani datum.");
}

export async function saveShiftRotation(form: FormData): Promise<ScheduleResult> {
  const supabase = await getAdminClient();
  if (!supabase) return failure("Samo aktivni administrator može postaviti tjednu rotaciju.");

  const friday = form.get("first_friday");
  const morning = form.get("friday_first_morning");
  if (!isDate(friday) || friday !== addDays(mondayOf(friday), 4)) {
    return failure("Odaberite valjani početni datum koji pada na petak.");
  }
  if (morning !== "domagoj" && morning !== "luka") {
    return failure("Odaberite Domagoja ili Luku za jutarnju smjenu.");
  }

  const rotation = supabase.from("trainer_shift_rotation");
  const values = { friday_rotation_start: friday, friday_first_morning: morning };
  const updated = await rotation.update(values).eq("singleton", true).select("singleton").maybeSingle();
  if (updated.error?.code === "PGRST204" || updated.error?.code === "42703") {
    return failure("Za odabir smjena petkom prvo primijenite Supabase migraciju 036.");
  }
  if (updated.error) return databaseError(updated.error.code);
  if (!updated.data) {
    const { data: roster, error: rosterError } = await supabase.rpc("schedule_trainers");
    if (rosterError) return databaseError(rosterError.code);
    const staff = roster as { id: string; full_name: string }[];
    const findTrainer = (name: string) => {
      const matches = staff.filter(({ full_name }) => full_name.trim().split(/\s+/)[0].toLowerCase() === name);
      return matches.length === 1 ? matches[0].id : undefined;
    };
    const domagoj = findTrainer("domagoj");
    const luka = findTrainer("luka");
    const filip = findTrainer("filip");
    if (!domagoj || !luka || !filip) return failure("Početni raspored nije postavljen. Provjerite aktivne profile trenera.");
    const { error } = await rotation.insert({
      singleton: true, first_friday: friday, domagoj_id: domagoj, luka_id: luka, filip_id: filip, ...values,
    });
    if (error) return databaseError(error.code);
  }
  revalidatePath("/portal");
  return success("Rotacija petkom je spremljena.");
}
