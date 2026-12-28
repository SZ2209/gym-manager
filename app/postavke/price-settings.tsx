"use client";

import { EuropeanDateInput } from "@/app/components/european-date-input";
import { useState, useTransition } from "react";
import { savePrice } from "@/app/clanarine/actions";
import { AmountInput, field, primary } from "@/app/clanarine/billing-fields";
import { billingDate, effectivePrices, isPlan, money, planLabels, type BillingResult, type Plan, type Price } from "@/app/clanarine/billing";

const plans = Object.entries(planLabels).filter(([plan]) => plan !== "none");

export function PriceSettings({ prices, currentDate }: { prices: Price[]; currentDate: string }) {
  const [pricePlan, setPricePlan] = useState<Plan>("weekly_2");
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<BillingResult>();
  const priceForPlan = effectivePrices(prices, currentDate).find(({ plan }) => plan === pricePlan);

  function submit(form: FormData) {
    if (pending) return;
    setFeedback(undefined);
    startTransition(async () => {
      try {
        setFeedback(await savePrice(form));
      } catch {
        setFeedback({ ok: false, message: "Cjenik nije moguće spremiti. Pokušajte ponovno." });
      }
    });
  }

  return (
    <section id="cjenik" aria-labelledby="cjenik-title" className="max-w-2xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900 sm:p-6">
      <h2 id="cjenik-title" className="text-lg font-semibold">Cjenik članarina</h2>
      <div>
        <form className="mt-3" onSubmit={(event) => {
          event.preventDefault(); const data = new FormData(event.currentTarget);
          submit(data);
        }}>
          <fieldset disabled={pending} className="space-y-3">
            <label className="block space-y-1 font-medium"><span>Vrsta</span>
              <select className={field} name="plan" value={pricePlan} onChange={(event) => {
                if (isPlan(event.target.value)) setPricePlan(event.target.value);
              }}>{plans.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            </label>
            <AmountInput key={pricePlan} initial={priceForPlan ? String(priceForPlan.amount_cents / 100) : ""} />
            {(pricePlan === "pair" || pricePlan === "trio") && <label className="block space-y-1 font-medium"><span>Način obračuna</span>
              <select key={pricePlan} className={field} name="billing_unit" defaultValue={priceForPlan?.billing_unit ?? ""}>
                <option value="">Još nije potvrđen</option>
                <option value="person">Po osobi</option>
                <option value="group">Za cijelu grupu</option>
              </select>
            </label>}
            <label className="block space-y-1 font-medium"><span>Vrijedi od</span>
              <EuropeanDateInput className={field} name="effective_on" required defaultValue={currentDate} />
            </label>
            <button type="submit" className={primary}>Spremi verziju cjenika</button>
          </fieldset>
        </form>
        {feedback && <p role={feedback.ok ? "status" : "alert"} className="mt-3 text-sm">{feedback.message}</p>}
      </div>
      <details className="mt-4 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">
        <summary className="cursor-pointer font-semibold">Povijest cjenika</summary>
        <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-700">
          {prices.map((price) => (
            <li key={price.revision} className="py-2">
              {billingDate(price.effective_on)} · {planLabels[price.plan]} · {money(price.amount_cents)}
              {(price.plan === "pair" || price.plan === "trio") && (price.billing_unit === "person"
                ? " / osoba" : price.billing_unit === "group" ? " / grupa" : " · pravilo nije potvrđeno")}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
