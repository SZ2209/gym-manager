"use server";

import { revalidatePath } from "next/cache";
import { verifyProfile } from "@/app/lib/auth";
import { loadAll } from "@/app/lib/load-all";
import { isDate } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";
import { billingPath, isPlan, type BillingResult, type Payment, type Plan } from "./billing";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const allowedId = (id: unknown): id is string => typeof id === "string" && uuid.test(id);

async function adminClient() {
  const supabase = await createClient({ writable: true });
  const access = await verifyProfile(supabase);
  return access.status === "active" && access.user.role === "administrator" ? supabase : null;
}

function fail(message: string): BillingResult {
  return { ok: false, message };
}

function saved(message: string): BillingResult {
  revalidatePath(billingPath);
  revalidatePath("/");
  revalidatePath("/klijenti");
  return { ok: true, message };
}

function dbError(code: string): BillingResult {
  if (code === "42501") return fail("Za ovu radnju potrebne su administratorske ovlasti.");
  if (code === "23505") return fail("Zapis s tim datumom ili zahtjevom već postoji.");
  if (code === "23503") return fail("Odabrani klijent, obračun ili uplata više nisu dostupni.");
  if (["PGRST202", "PGRST205", "42P01"].includes(code)) return fail("Prvo primijenite migraciju 017 u Supabaseu.");
  return fail("Spremanje nije uspjelo. Provjerite podatke i pokušajte ponovno.");
}

function cents(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !/^\d{1,8}(?:[.,]\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fractional = ""] = value.trim().split(/[.,]/);
  const sum = Number(whole) * 100 + Number(fractional.padEnd(2, "0"));
  return sum <= 2147483647 ? sum : null;
}

function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function assignMembership(form: FormData) {
  const supabase = await adminClient();
  if (!supabase) return dbError("42501");
  const client = form.get("client_id");
  const plan = form.get("plan");
  const startsOn = form.get("effective_on");
  const priceMode = form.get("price_mode");
  const custom = plan !== "none" && priceMode === "custom" ? cents(form.get("amount")) : null;
  if (!allowedId(client) || !isPlan(plan) || !isDate(startsOn)
    || (plan !== "none" && priceMode !== "standard" && priceMode !== "free" && (priceMode !== "custom" || custom === null))) {
    return fail("Odaberite klijenta, vrstu, datum i valjani iznos.");
  }
  const { error } = await supabase.rpc("set_client_membership", {
    target_client: client, membership_plan: plan, starts_on: startsOn, custom_amount: custom,
    free_membership: plan !== "none" && priceMode === "free", admin_note: text(form, "note"),
  });
  return error ? dbError(error.code) : saved("Članarina je spremljena u povijest klijenta.");
}

export async function savePrice(form: FormData) {
  const supabase = await adminClient();
  if (!supabase) return dbError("42501");
  const plan = form.get("plan");
  const date = form.get("effective_on");
  const amount = cents(form.get("amount"));
  const unit = form.get("billing_unit");
  if (!isPlan(plan) || plan === "none" || !isDate(date) || amount === null) return fail("Odaberite vrstu, datum i valjani iznos.");
  const { error } = await supabase.rpc("add_membership_price", {
    price_plan: plan, starts_on: date, amount,
    unit: (plan === "pair" || plan === "trio") && (unit === "person" || unit === "group") ? unit : null,
  });
  if (error) return dbError(error.code);
  revalidatePath("/postavke");
  return saved("Spremljena je nova verzija cjenika.");
}

export async function confirmMonth(month: string) {
  const supabase = await adminClient();
  if (!supabase) return dbError("42501");
  if (!isDate(month) || !month.endsWith("-01")) return fail("Odaberite valjani mjesec.");
  const { data, error } = await supabase.rpc("confirm_membership_month", { target_month: month });
  if (error?.code === "22023") return fail("Obračun možete potvrditi zadnjeg dana mjeseca ili kasnije.");
  if (error) return dbError(error.code);
  const summary = data as { created: number; attendance: number; latePending?: number; missingPrice: number };
  const attendance = summary.attendance ? ` Po dolasku još nije spremno za obračun (${summary.attendance}).` : "";
  const late = summary.latePending ? ` Čeka potvrdu grupnih dolazaka za prvi mjesec: ${summary.latePending}.` : "";
  const missing = summary.missingPrice ? ` Nedostaje važeća cijena (${summary.missingPrice}).` : "";
  return saved(`Novi potvrđeni obračuni: ${summary.created}.${attendance}${late}${missing}`);
}

export async function recordCashPayment(clientId: string, month: string, requestId: string, form: FormData) {
  const supabase = await adminClient();
  if (!supabase) return dbError("42501");
  const paidOn = form.get("paid_on");
  const amount = cents(form.get("amount"));
  if (!allowedId(clientId) || !isDate(month) || !month.endsWith("-01") || !allowedId(requestId)
    || !isDate(paidOn) || amount === null || amount <= 0) {
    return fail("Unesite datum i gotovinski iznos veći od nule.");
  }
  const { error } = await supabase.rpc("record_membership_cash_payment", {
    target_client: clientId, target_month: month, payment_amount: amount, payment_date: paidOn,
    payment_note: text(form, "note"), request_id: requestId,
  });
  return error ? dbError(error.code) : saved("Gotovinska uplata je evidentirana.");
}

export async function voidCashPayment(id: string, reason: string) {
  const supabase = await adminClient();
  if (!supabase) return dbError("42501");
  if (!allowedId(id) || typeof reason !== "string" || !reason.trim()) return fail("Unesite razlog storniranja.");
  const { error } = await supabase.rpc("void_membership_cash_payment", { target_payment: id, void_reason: reason.trim() });
  return error ? dbError(error.code) : saved("Uplata je stornirana i ostaje u povijesti.");
}

export async function loadPayments(clientId: string, month: string): Promise<{ payments: Payment[]; error?: string }> {
  const supabase = await adminClient();
  if (!supabase || !allowedId(clientId) || !isDate(month) || !month.endsWith("-01")) {
    return { payments: [], error: "Povijest uplata nije dostupna." };
  }
  const result = await loadAll<Payment>((from, to) => supabase.from("membership_cash_payments")
    .select("id, amount_cents, paid_on, recorded_by, note, reversal:membership_payment_voids(reason, voided_at, voided_by)")
    .eq("client_id", clientId).eq("billing_month", month).order("paid_on", { ascending: false }).order("id").range(from, to)
    .overrideTypes<Payment[], { merge: false }>());
  return result.error ? { payments: [], error: "Povijest uplata nije moguće učitati." } : { payments: result.rows };
}

export async function loadClientMembershipType(clientId: string): Promise<{
  membership?: { plan: Plan; isFree: boolean } | null; error?: string;
}> {
  if (!allowedId(clientId)) return { error: "Članarina nije dostupna." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("client_membership_type", { target_client: clientId });
  if (error) return { error: "Članarina nije dostupna." };
  if (!data || !isPlan(data.plan)) return { membership: null };
  return { membership: { plan: data.plan, isFree: data.isFree === true } };
}

export async function markCurrentMembershipPaid(clientId: string, month: string, remaining: number) {
  const supabase = await adminClient();
  if (!supabase) return dbError("42501");
  if (!allowedId(clientId) || !isDate(month) || !month.endsWith("-01")
    || !Number.isInteger(remaining) || remaining <= 0 || remaining > 2147483647) {
    return fail("Iznos uplate nije valjan.");
  }
  const { error } = await supabase.rpc("mark_current_membership_paid", {
    target_client: clientId, target_month: month, expected_remaining: remaining,
  });
  if (!error) return saved("Gotovinska uplata je evidentirana.");
  if (error.code === "PGRST202") return fail("Za označavanje uplata primijenite Supabase migraciju 034.");
  if (error.code === "22023" || error.code === "23514") {
    revalidatePath(billingPath);
    return fail("Iznos ili mjesec obračuna se promijenio. Provjerite prikaz i pokušajte ponovno.");
  }
  return dbError(error.code);
}
