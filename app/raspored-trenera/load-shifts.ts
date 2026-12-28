import { loadAll } from "@/app/lib/load-all";
import type { createClient } from "@/utils/supabase/server";
import type { Shift } from "./schedule";

export async function loadEffectiveShifts(supabase: Awaited<ReturnType<typeof createClient>>, monday: string, sunday: string) {
  const effective = await loadAll<Shift>((from, to) => supabase.rpc("effective_trainer_shifts", {
    first_day: monday, last_day: sunday,
  }).order("id").range(from, to));
  if (effective.error?.code !== "PGRST202") return effective;
  return loadAll<Shift>((from, to) => supabase.from("trainer_shifts")
    .select("id, trainer_id, shift_date, start_time, end_time")
    .gte("shift_date", monday).lte("shift_date", sunday).order("id").range(from, to));
}
