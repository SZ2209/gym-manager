import type { createClient } from "@/utils/supabase/server";

export type Holiday = { holiday_date: string; name: string };

export async function loadHolidays(supabase: Awaited<ReturnType<typeof createClient>>, first: string, last: string) {
  const { data, error } = await supabase.rpc("croatian_public_holidays", { first_day: first, last_day: last });
  return { rows: (data ?? []) as Holiday[], error: error?.code === "PGRST202" ? null : error };
}
