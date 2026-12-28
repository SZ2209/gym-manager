import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/app/components/app-shell";
import { requireTrainer } from "@/app/lib/auth";
import { loadAll } from "@/app/lib/load-all";
import { isDate, today, type Trainer } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";
import { loadPrices } from "./load-prices";
import { BillingWorkspace } from "./workspace";
import type { Assignment, BillingClient, Charge, MonthlyPayment } from "./billing";

export const metadata: Metadata = { title: "Gym Manager | Članarine" };
type Props = { searchParams: Promise<{ klijent?: string | string[]; pregled?: string; mjesec?: string }> };
const chargeFields = "id, client_id, billing_month, due_on, plan, amount_cents, paid_cents, balance_cents, credit_cents";

async function loadCharges(supabase: Awaited<ReturnType<typeof createClient>>) {
  const query = (fields: string) => loadAll<Charge>((from, to) => supabase.from("membership_charge_balances")
    .select(fields).order("billing_month", { ascending: false }).order("id").range(from, to)
    .overrideTypes<Charge[], { merge: false }>());
  const charges = await query(`${chargeFields}, billed_trainings`);
  return charges.error?.code === "42703" ? query(chargeFields) : charges;
}

async function BillingContent({ searchParams }: Props) {
  const [user, query] = await Promise.all([requireTrainer(), searchParams]);
  const canManage = user.role === "administrator";
  return (
    <AppShell user={user}>
      <main id="sadrzaj" className="mx-auto max-w-[1500px] space-y-6 px-5 py-8 sm:px-8 lg:py-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Članarine</h1>
        {canManage ? (
          <Suspense fallback={<p role="status" className="text-sm">Učitavanje članarina…</p>}>
            <BillingData requestedMonth={query.mjesec} detailed={query.pregled === "obracun" || typeof query.klijent === "string"} initialClient={typeof query.klijent === "string" ? query.klijent : undefined} />
          </Suspense>
        ) : <p role="status" className="text-sm">Pregled obračuna i gotovinskih uplata dostupan je administratoru.</p>}
      </main>
    </AppShell>
  );
}

async function BillingData({ initialClient, detailed, requestedMonth }: { initialClient?: string; detailed: boolean; requestedMonth?: string }) {
  const supabase = await createClient();
  const currentDate = today();
  const currentMonth = `${currentDate.slice(0, 7)}-01`;
  const requestedPeriod = `${requestedMonth ?? ""}-01`;
  const selectedMonth = !detailed && isDate(requestedPeriod) && requestedPeriod <= currentMonth ? requestedPeriod : currentMonth;
  const [clients, prices, assignments, charges, roster, payments, lateAmounts] = await Promise.all([
    loadAll<BillingClient>((from, to) => supabase.from("clients").select("id, first_name, last_name, is_active, enrolled_on")
      .order("last_name").order("first_name").order("id").range(from, to)),
    loadPrices(supabase),
    loadAll<Assignment>((from, to) => supabase.from("client_memberships").select("id, client_id, plan, effective_on, custom_cents, is_free, note")
      .order("effective_on", { ascending: false }).order("revision", { ascending: false }).range(from, to)),
    loadCharges(supabase),
    supabase.rpc("schedule_trainers"),
    loadAll<MonthlyPayment>((from, to) => supabase.from("membership_cash_payments")
      .select("client_id, amount_cents, reversal:membership_payment_voids(payment_id)")
      .eq("billing_month", selectedMonth).order("id").range(from, to)
      .overrideTypes<MonthlyPayment[], { merge: false }>()),
    selectedMonth === currentMonth && !detailed
      ? loadAll<{ client_id: string; amount_cents: number }>((from, to) =>
        supabase.rpc("current_late_membership_amounts").order("client_id").range(from, to))
      : { rows: [], error: null },
  ]);
  const error = clients.error ?? prices.error ?? assignments.error ?? charges.error ?? roster.error ?? payments.error ?? (lateAmounts.error?.code === "PGRST202" ? null : lateAmounts.error);
  if (error) {
    return <p role="alert" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      {["PGRST205", "PGRST202", "42P01"].includes(error.code)
        ? "Za članarine i gotovinske uplate prvo primijenite migraciju 017 u Supabaseu."
        : "Članarine nije moguće učitati. Osvježite stranicu i pokušajte ponovno."}
    </p>;
  }
  return <BillingWorkspace detailed={detailed} currentDate={currentDate} selectedMonth={selectedMonth} initialClient={initialClient} clients={clients.rows}
    prices={prices.rows} assignments={assignments.rows} charges={charges.rows} payments={payments.rows}
    lateAmounts={lateAmounts.rows} trainers={roster.data as Trainer[]} />;
}

export default function BillingPage(props: Props) {
  return <Suspense fallback={<p role="status" className="p-8 text-sm">Učitavanje članarina…</p>}><BillingContent {...props} /></Suspense>;
}
