import { loadAll } from "@/app/lib/load-all";
import type { createClient } from "@/utils/supabase/server";
import type { Price } from "./billing";

export function loadPrices(supabase: Awaited<ReturnType<typeof createClient>>) {
  return loadAll<Price>((from, to) => supabase.from("membership_prices")
    .select("revision, plan, effective_on, amount_cents, billing_unit")
    .order("effective_on", { ascending: false }).order("revision", { ascending: false }).range(from, to));
}
