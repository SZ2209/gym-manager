export const billingPath = "/clanarine";
export const planLabels = {
  weekly_2: "2× tjedno",
  weekly_3: "3× tjedno",
  weekly_4: "4× tjedno",
  individual: "Individualni trening",
  pair: "Trening u paru",
  trio: "Trening za 3 osobe",
  drop_in: "Drop-in",
  none: "Bez članarine",
} as const;

export type Plan = keyof typeof planLabels;
export type BillingUnit = "person" | "group";
export type Price = { revision: number; plan: Exclude<Plan, "none">; effective_on: string; amount_cents: number; billing_unit: BillingUnit | null };
export type Assignment = {
  id: string; client_id: string; plan: Plan; effective_on: string; custom_cents: number | null; is_free: boolean; note: string | null;
};
export type Charge = {
  id: string; client_id: string; billing_month: string; due_on: string; plan: Plan; amount_cents: number;
  paid_cents: number; balance_cents: number; credit_cents: number;
  billed_trainings?: number | null;
};
export type Payment = {
  id: string; amount_cents: number; paid_on: string; recorded_by: string; note: string | null;
  reversal: { reason: string; voided_at: string; voided_by: string } | null;
};
export type BillingResult = { ok: boolean; message: string };
export type BillingClient = { id: string; first_name: string; last_name: string; is_active: boolean; enrolled_on: string | null };
export type MonthlyPayment = { client_id: string; amount_cents: number; reversal: { payment_id: string } | null };

const euro = new Intl.NumberFormat("hr-HR", { style: "currency", currency: "EUR" });
const dateFormat = new Intl.DateTimeFormat("hr-HR", { dateStyle: "medium", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("hr-HR", { month: "long", year: "numeric", timeZone: "UTC" });

export const money = (cents: number) => euro.format(cents / 100);
export const billingDate = (date: string) => dateFormat.format(new Date(date));
export const billingMonth = (date: string) => monthFormat.format(new Date(date));

export function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && Object.hasOwn(planLabels, value);
}

export function weeklyGroupLimit(plan: string | undefined) {
  if (plan === "weekly_2") return 2;
  if (plan === "weekly_3") return 3;
  if (plan === "weekly_4") return 4;
  return null;
}

export function paymentStatus(charge: Charge, today: string) {
  if (charge.amount_cents === 0) return charge.billed_trainings != null ? "Bez iznosa za uplatu" : "Besplatno";
  if (charge.balance_cents === 0) return "Podmireno";
  const status = charge.paid_cents > 0 ? "Djelomično plaćeno" : "Nepodmireno";
  if (charge.due_on < today) return `${status} · dospjelo`;
  return charge.due_on === today ? `${status} · dospijeva danas` : status;
}


export function effectivePrices(prices: Price[], date: string) {
  return Object.keys(planLabels).flatMap((kind) =>
    prices.find(({ plan, effective_on }) => plan === kind && effective_on <= date) ?? []);
}
