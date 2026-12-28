"use client";

import { EuropeanDateInput } from "@/app/components/european-date-input";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { assignMembership, confirmMonth, markCurrentMembershipPaid } from "./actions";
import {
  billingDate, billingMonth, effectivePrices, isPlan, money, planLabels, paymentStatus,
  type Assignment, type BillingClient, type BillingResult, type Charge, type MonthlyPayment, type Plan, type Price,
} from "./billing";
import { AmountInput, field, primary } from "./billing-fields";
import { PaymentPanel } from "./payment-panel";
import type { Trainer } from "@/app/raspored-trenera/schedule";

const panel = "rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 sm:p-6";
type FeedbackArea = "month" | "membership" | "check";

export function BillingWorkspace({ detailed, currentDate, selectedMonth, initialClient, clients, prices, assignments, charges, payments, lateAmounts, trainers }: {
  detailed: boolean; currentDate: string; selectedMonth: string; initialClient?: string; clients: BillingClient[]; prices: Price[];
  assignments: Assignment[]; charges: Charge[]; payments: MonthlyPayment[]; lateAmounts: { client_id: string; amount_cents: number }[]; trainers: Trainer[];
}) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const [month, setMonth] = useState(currentDate.slice(0, 7));
  const [clientId, setClientId] = useState(clients.some(({ id }) => id === initialClient) ? initialClient ?? "" : "");
  const [historicalClient, setHistoricalClient] = useState(clientId);
  const [paymentContext, setPaymentContext] = useState<{ clientId: string; month: string; expectedAmount?: number | null }>();
  const [plan, setPlan] = useState<Plan>("weekly_2");
  const [priceMode, setPriceMode] = useState("standard");
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ area: FeedbackArea; result: BillingResult }>();
  const clientNames = new Map(clients.map(({ id, first_name, last_name }) => [id, `${first_name} ${last_name}`]));
  const period = `${month}-01`;
  const monthEnd = new Date(`${period}T00:00:00Z`);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  const periodEnd = Number.isFinite(+monthEnd) ? monthEnd.toISOString().slice(0, 10) : "";
  const current = charges.filter(({ billing_month }) => billing_month === period);
  const older = charges.filter(({ billing_month, balance_cents }) => billing_month < period && balance_cents > 0);
  const selected = paymentContext && charges.find(({ client_id, billing_month }) =>
    client_id === paymentContext.clientId && billing_month === paymentContext.month);
  const history = assignments.filter(({ client_id }) => client_id === clientId);
  const activePrices = effectivePrices(prices, currentDate);
  const currentMonth = `${currentDate.slice(0, 7)}-01`;
  const historical = selectedMonth < currentMonth;
  const selectedEnd = new Date(`${selectedMonth}T00:00:00Z`);
  selectedEnd.setUTCMonth(selectedEnd.getUTCMonth() + 1, 0);
  const pricingDate = historical ? selectedEnd.toISOString().slice(0, 10) : currentDate;
  const monthlyPrices = historical ? effectivePrices(prices, pricingDate) : activePrices;
  const clientAssignments = new Map<string, Assignment>();
  for (const assignment of assignments) {
    if (assignment.effective_on <= pricingDate && !clientAssignments.has(assignment.client_id)) {
      clientAssignments.set(assignment.client_id, assignment);
    }
  }
  const monthlyCharges = new Map(charges.filter(({ billing_month }) => billing_month === selectedMonth)
    .map((charge) => [charge.client_id, charge]));
  const paidByClient = new Map<string, number>();
  for (const payment of payments) {
    if (!payment.reversal) paidByClient.set(payment.client_id, (paidByClient.get(payment.client_id) ?? 0) + payment.amount_cents);
  }
  const lateAmountsByClient = new Map(lateAmounts.map(({ client_id, amount_cents }) => [client_id, amount_cents]));
  const groups = new Map<Plan, MonthlyClient[]>();
  for (const client of clients) {
    const charge = monthlyCharges.get(client.id);
    const paid = charge?.paid_cents ?? paidByClient.get(client.id) ?? 0;
    const assignment = clientAssignments.get(client.id);
    const relevant = historical ? Boolean(assignment && assignment.plan !== "none") : client.is_active;
    if ((!relevant || (client.enrolled_on && client.enrolled_on > pricingDate)) && !charge && paid === 0) continue;
    const plan = charge?.plan ?? assignment?.plan ?? "none";
    const late = client.enrolled_on && client.enrolled_on.slice(0, 7) === selectedMonth.slice(0, 7) && client.enrolled_on.slice(8) >= "15";
    const amount = charge?.amount_cents ?? (assignment?.is_free ? 0
      : plan.startsWith("weekly_") ? (late ? lateAmountsByClient.get(client.id) ?? null
        : assignment?.custom_cents ?? monthlyPrices.find((price) => price.plan === plan)?.amount_cents ?? null)
        : null);
    const row = { id: client.id, name: nameOf(client.id), paid, amount, waitsForAttendance: !charge && Boolean(late) && plan.startsWith("weekly_") };
    const group = groups.get(plan);
    if (group) group.push(row);
    else groups.set(plan, [row]);
  }

  function run(area: FeedbackArea, action: () => Promise<BillingResult>) {
    if (pending) return;
    setFeedback(undefined);
    startTransition(async () => {
      try { setFeedback({ area, result: await action() }); }
      catch { setFeedback({ area, result: { ok: false, message: "Radnju nije moguće dovršiti. Pokušajte ponovno." } }); }
    });
  }

  function nameOf(id: string) {
    return clientNames.get(id) ?? "Klijent";
  }

  function openCharge(id: string) {
    const charge = charges.find((row) => row.id === id);
    if (charge) setPaymentContext({ clientId: charge.client_id, month: charge.billing_month });
  }

  function status(area: FeedbackArea) {
    if (!feedback || feedback.area !== area) return null;
    const { result } = feedback;
    return <p role={result.ok ? "status" : "alert"} className={`mt-3 rounded-lg p-3 text-sm ${result.ok
      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
      : "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200"}`}>{result.message}</p>;
  }

  if (!detailed) return (
    <section aria-labelledby="current-memberships-title" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="current-memberships-title" className="text-xl font-bold capitalize">{billingMonth(selectedMonth)}</h2>
        <label className="space-y-1 text-sm font-medium">
          <span>Mjesec članarine</span>
          <input type="month" className={field} value={selectedMonth.slice(0, 7)} max={currentMonth.slice(0, 7)}
            disabled={pending || navigating} onChange={(event) => {
              const next = event.target.value;
              if (!next) return;
              setFeedback(undefined);
              startNavigation(() => router.push(next === currentMonth.slice(0, 7)
                ? "/clanarine" : `/clanarine?mjesec=${encodeURIComponent(next)}`, { scroll: false }));
            }} />
        </label>
      </div>
      {status("check")}
      {Object.keys(planLabels).filter(isPlan).map((plan) => {
        const rows = groups.get(plan);
        if (!rows?.length) return null;
        return <section key={plan} className={panel} aria-labelledby={`membership-${plan}`}>
          <h3 id={`membership-${plan}`} className="text-lg font-semibold">{planLabels[plan]}</h3>
          <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-700">
            {rows.map(({ id, name, amount, paid, waitsForAttendance }) => {
              const balance = amount === null ? null : amount - paid;
              const unavailable = plan === "none" ? "Bez članarine"
                : waitsForAttendance ? "Čeka potvrdu dolazaka" : "Čeka obračun";
              return <li key={id}>
                <label className="flex min-h-12 items-center justify-between gap-4 py-2 font-medium">
                  <span>{name}
                    {balance === null && <span className="block text-sm font-normal text-slate-600 dark:text-slate-300">{unavailable}</span>}
                  </span>
                  <span className="relative shrink-0"
                    title={balance === null ? unavailable : balance > 0 ? (historical ? `Preostalo ${money(balance)}` : `Evidentiraj ${money(balance)}`) : undefined}
                  >
                    <input type="checkbox" className="peer sr-only forced-colors:not-sr-only"
                      aria-label={balance === null ? `${name}: ${unavailable}` : `Plaćeno: ${name}`}
                      checked={balance !== null && balance <= 0} disabled={pending || navigating || historical || balance === null || balance <= 0}
                      onChange={() => {
                        if (!historical && balance !== null && balance > 0) run("check", () => markCurrentMembershipPaid(id, currentMonth, balance));
                      }} />
                    <span aria-hidden="true"
                      className="grid size-7 place-items-center rounded-md border-2 border-slate-400 font-bold text-transparent peer-enabled:cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 peer-disabled:border-slate-300 dark:border-slate-500 dark:peer-disabled:border-slate-700 peer-checked:border-lime-700 peer-checked:bg-lime-400 peer-checked:text-slate-950 dark:peer-checked:border-lime-400 forced-colors:hidden">
                      ✓
                    </span>
                  </span>
                </label>
              </li>;
            })}
          </ul>
        </section>;
      })}
      {!groups.size && <p className={panel}>Nema klijenata za prikaz.</p>}
    </section>
  );

  return (
    <>
      <details className={panel}>
        <summary className="cursor-pointer text-lg font-semibold">Mjesečni obračuni</summary>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="space-y-1 text-sm font-medium"><span>Mjesec obračuna</span>
            <input className={field} type="month" value={month} onChange={(event) => {
              if (event.target.value) setMonth(event.target.value);
              setPaymentContext(undefined);
            }} />
          </label>
          <button type="button" className={primary} disabled={pending || !periodEnd || periodEnd > currentDate}
            onClick={() => run("month", () => confirmMonth(period))}>Potvrdi mjesečni obračun</button>
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Obračun se potvrđuje od zadnjeg dana mjeseca. Za upis od 15. u prvom se mjesecu računaju potvrđeni grupni dolasci po Drop-in cijeni.
        </p>
        {status("month")}
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
          <p className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800">Obračunato <strong className="block">{money(current.reduce((total, row) => total + row.amount_cents, 0))}</strong></p>
          <p className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800">Uplate po potvrđenim obračunima <strong className="block">{money(current.reduce((total, row) => total + row.paid_cents, 0))}</strong></p>
          <p className="rounded-lg bg-slate-100 p-3 dark:bg-slate-800">Preostalo <strong className="block">{money(current.reduce((total, row) => total + row.balance_cents, 0))}</strong></p>
        </div>
        <ChargeTable rows={current} currentDate={currentDate} nameOf={nameOf} open={openCharge} />
        {!current.length && <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">Nema potvrđenih obračuna za odabrani mjesec.</p>}
        {period <= currentMonth && <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="w-full max-w-xs space-y-1 text-sm font-medium"><span>Klijent za uplatu</span>
            <select className={field} value={historicalClient} onChange={(event) => setHistoricalClient(event.target.value)}>
              <option value="">Odaberite klijenta</option>
              {clients.map(({ id }) => <option key={id} value={id}>{nameOf(id)}</option>)}
            </select>
          </label>
          <button type="button" className={primary} disabled={!historicalClient}
            onClick={() => setPaymentContext({ clientId: historicalClient, month: period })}>Uplate za odabrani mjesec</button>
        </div>}
      </details>

      {paymentContext && <PaymentPanel key={`${paymentContext.clientId}:${paymentContext.month}`} charge={selected}
        clientId={paymentContext.clientId} month={paymentContext.month} name={nameOf(paymentContext.clientId)}
        currentDate={currentDate} trainers={trainers} expectedAmount={paymentContext.expectedAmount} close={() => setPaymentContext(undefined)} />}

      <details className={panel}>
        <summary className="cursor-pointer text-lg font-semibold">Dugovanja prije odabranog mjeseca</summary>
        {older.length ? <ChargeTable rows={older} currentDate={currentDate} nameOf={nameOf} open={openCharge} />
          : <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Nema prethodnih dugovanja.</p>}
      </details>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <section className={panel} aria-labelledby="assignment-title">
          <h2 id="assignment-title" className="text-lg font-semibold">Dodijeli članarinu</h2>
          <form className="mt-3 space-y-3" onSubmit={(event) => {
            event.preventDefault(); const data = new FormData(event.currentTarget);
            run("membership", () => assignMembership(data));
          }}>
            <fieldset disabled={pending} className="space-y-3">
              <label className="block space-y-1 text-sm font-medium"><span>Klijent</span>
                <select required className={field} name="client_id" value={clientId} onChange={(event) => setClientId(event.target.value)}>
                  <option value="">Odaberite klijenta</option>
                  {clients.map(({ id, is_active }) => <option key={id} value={id}>{nameOf(id)}{is_active ? "" : " · neaktivan"}</option>)}
                </select>
              </label>
              <label className="block space-y-1 text-sm font-medium"><span>Vrsta članarine</span>
                <select className={field} name="plan" value={plan} onChange={(event) => { if (isPlan(event.target.value)) setPlan(event.target.value); }}>
                  {Object.entries(planLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              {plan !== "none" && <label className="block space-y-1 text-sm font-medium"><span>Cijena</span>
                <select className={field} name="price_mode" value={priceMode} onChange={(event) => setPriceMode(event.target.value)}>
                  <option value="standard">Standardna cijena</option>
                  <option value="custom">Individualno dogovorena</option>
                  <option value="free">Besplatno · 0 €</option>
                </select>
              </label>}
              {plan !== "none" && priceMode === "custom" && <AmountInput />}
              <label className="block space-y-1 text-sm font-medium"><span>Vrijedi od</span>
                <EuropeanDateInput className={field} name="effective_on" defaultValue={currentDate} required />
              </label>
              <label className="block space-y-1 text-sm font-medium"><span>Administratorska napomena</span>
                <textarea className={field} name="note" rows={2} />
              </label>
              <button type="submit" className={primary}>Spremi članarinu</button>
            </fieldset>
          </form>
          {status("membership")}
          {clientId && (
            <details className="mt-4 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
              <summary className="cursor-pointer font-semibold">Povijest članarine</summary>
              {history.length ? <ul className="mt-2 space-y-2">
                {history.map((row) => <li key={row.id} className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                  {billingDate(row.effective_on)} · {planLabels[row.plan]}
                  {row.plan !== "none" && ` · ${row.is_free ? "Besplatno" : row.custom_cents === null ? "Standardna cijena" : money(row.custom_cents)}`}
                  {row.note && <p className="mt-1 whitespace-pre-wrap break-words">{row.note}</p>}
                </li>)}
              </ul> : <p className="mt-2">Klijent još nema dodijeljenu članarinu.</p>}
            </details>
          )}
        </section>

        <section className={panel} aria-labelledby="price-list-title">
          <h2 id="price-list-title" className="text-lg font-semibold">Cjenik</h2>
          <dl className="mt-3 divide-y divide-slate-200 text-sm dark:divide-slate-700">
            {activePrices.map((price) => (
              <div key={price.plan} className="flex flex-wrap justify-between gap-2 py-2">
                <dt>{planLabels[price.plan]}</dt>
                <dd className="font-semibold">{money(price.amount_cents)}
                  {(price.plan === "pair" || price.plan === "trio") && (price.billing_unit === "person"
                    ? " / osoba" : price.billing_unit === "group" ? " / grupa" : " · način obračuna nije potvrđen")}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            Samostalni paketi po dolasku čekaju potvrđene podatke o naplativim treninzima.
          </p>
          <Link href="/postavke#cjenik" className="mt-4 inline-block font-semibold text-blue-700 underline dark:text-blue-300">
            Uredi cjenik u postavkama
          </Link>
        </section>
      </div>
    </>
  );
}

type MonthlyClient = { id: string; name: string; amount: number | null; paid: number; waitsForAttendance: boolean };

function ChargeTable({ rows, currentDate, nameOf, open }: {
  rows: Charge[]; currentDate: string; nameOf: (id: string) => string; open: (id: string) => void;
}) {
  if (!rows.length) return null;
  return <div className="mt-4 overflow-x-auto" role="region" aria-label="Tablica obračuna" tabIndex={0}>
    <table className="w-full min-w-[41rem] text-left text-sm">
      <thead className="bg-slate-100 dark:bg-slate-800"><tr>
        {["Klijent", "Mjesec", "Dospijeće", "Iznos", "Uplaćeno", "Dug", "Status", "Uplate"].map((label) =>
          <th key={label} scope="col" className="px-2 py-2 font-semibold">{label}</th>)}
      </tr></thead>
      <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
        {rows.map((charge) => <tr key={charge.id}>
          <td className="px-2 py-2 font-medium">{nameOf(charge.client_id)}</td>
          <td className="px-2 py-2">{billingMonth(charge.billing_month)}</td>
          <td className="whitespace-nowrap px-2 py-2">{billingDate(charge.due_on)}</td>
          <td className="whitespace-nowrap px-2 py-2">{money(charge.amount_cents)}
            {charge.billed_trainings != null && <span className="block text-xs text-slate-600 dark:text-slate-300">
              {charge.billed_trainings} potvrđenih dolazaka
            </span>}
          </td>
          <td className="whitespace-nowrap px-2 py-2">{money(charge.paid_cents)}</td>
          <td className="whitespace-nowrap px-2 py-2">{money(charge.balance_cents)}</td>
          <td className="px-2 py-2">{paymentStatus(charge, currentDate)}
            {charge.credit_cents > 0 && <span className="block">Preplata {money(charge.credit_cents)}</span>}</td>
          <td className="px-2 py-2"><button type="button" onClick={() => open(charge.id)}
            aria-label={`Uplate za ${nameOf(charge.client_id)}, ${billingMonth(charge.billing_month)}`}
            className="font-semibold text-blue-700 underline dark:text-blue-300">Uplate</button></td>
        </tr>)}
      </tbody>
    </table>
  </div>;
}
