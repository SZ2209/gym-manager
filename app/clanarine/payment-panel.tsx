"use client";

import { EuropeanDateInput } from "@/app/components/european-date-input";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Trainer } from "@/app/raspored-trenera/schedule";
import { loadPayments, recordCashPayment, voidCashPayment } from "./actions";
import { billingDate, billingMonth, money, type BillingResult, type Charge, type Payment } from "./billing";
import { AmountInput, field, primary } from "./billing-fields";

export function PaymentPanel({ charge, clientId, month, name, currentDate, trainers, expectedAmount, close }: {
  charge?: Charge; clientId: string; month: string; name: string; currentDate: string; trainers: Trainer[]; expectedAmount?: number | null; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const paymentForm = useRef<HTMLFormElement>(null);
  const requestId = useRef<string | undefined>(undefined);
  const [history, setHistory] = useState<{ payments: Payment[]; error?: string }>();
  const [voiding, setVoiding] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<BillingResult>();
  const [pending, startTransition] = useTransition();
  const advance = history?.payments.reduce((total, item) => total + (item.reversal ? 0 : item.amount_cents), 0) ?? 0;

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    loadPayments(clientId, month).then((value) => {
      if (active) setHistory(value);
    }).catch(() => {
      if (active) setHistory({ payments: [], error: "Povijest uplata nije moguće učitati." });
    });
    return () => { active = false; };
  }, [clientId, month]);

  function run(action: () => Promise<BillingResult>, onSuccess: () => void) {
    if (pending) return;
    setFeedback(undefined);
    startTransition(async () => {
      try {
        const result = await action();
        setFeedback(result);
        if (result.ok) {
          onSuccess();
          setHistory(await loadPayments(clientId, month));
        }
      } catch {
        setFeedback({ ok: false, message: "Radnju nije moguće dovršiti. Pokušajte ponovno." });
      }
    });
  }

  function pay(form: FormData) {
    const key = requestId.current ?? crypto.randomUUID();
    requestId.current = key;
    run(() => recordCashPayment(clientId, month, key, form), () => {
      paymentForm.current?.reset();
      requestId.current = undefined;
    });
  }

  const remaining = charge?.balance_cents ?? (expectedAmount != null && history && !history.error
    ? Math.max(0, expectedAmount - advance) : 0);

  function trainerName(id: string) {
    return trainers.find((trainer) => trainer.id === id)?.full_name ?? "Administrator";
  }

  return (
    <dialog ref={dialog} aria-labelledby="cash-payment-title" onClose={close} onCancel={(event) => { if (pending) event.preventDefault(); }}
      className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-foreground shadow-2xl backdrop:bg-slate-950/55 dark:border-slate-700 dark:bg-slate-900 sm:p-6">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="cash-payment-title" className="text-lg font-semibold">Gotovinske uplate</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{name} · {billingMonth(month)}</p>
        </div>
        <button type="button" aria-label="Zatvori" disabled={pending} onClick={() => dialog.current?.close()}
          className="rounded-lg px-2 text-xl hover:bg-slate-100 dark:hover:bg-slate-800">×</button>
      </header>

      {charge ? (
        <dl className="mb-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">
          <div><dt>Obračun</dt><dd className="font-semibold">{money(charge.amount_cents)}</dd></div>
          <div><dt>Uplaćeno</dt><dd className="font-semibold">{money(charge.paid_cents)}</dd></div>
          <div><dt>Dug</dt><dd className="font-semibold">{money(charge.balance_cents)}</dd></div>
        </dl>
      ) : <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">
        Obračun još nije potvrđen. {expectedAmount != null && <>Trenutačni iznos članarine <strong>{money(expectedAmount)}</strong>. </>}
        {history && !history.error && <>Uplaćeno za ovaj mjesec <strong>{money(advance)}</strong>.</>}
      </p>}

      <form ref={paymentForm} onSubmit={(event) => { event.preventDefault(); pay(new FormData(event.currentTarget)); }}>
        <fieldset disabled={pending || (!charge && expectedAmount != null && !history)} className="space-y-3 disabled:opacity-60">
          <div className="grid gap-3 sm:grid-cols-2">
            <AmountInput key={remaining} initial={remaining > 0 ? (remaining / 100).toFixed(2).replace(".", ",") : ""} />
            <label className="block space-y-1 text-sm font-medium"><span>Datum uplate</span>
              <EuropeanDateInput className={field} name="paid_on" required defaultValue={currentDate} />
            </label>
          </div>
          <label className="block space-y-1 text-sm font-medium"><span>Napomena</span>
            <textarea className={field} name="note" rows={2} />
          </label>
          <button type="submit" className={primary}>Evidentiraj uplatu</button>
        </fieldset>
      </form>
      {feedback && <p role={feedback.ok ? "status" : "alert"} className={`mt-3 text-sm ${feedback.ok
        ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>{feedback.message}</p>}

      <section className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700" aria-labelledby="payment-history-title">
        <h3 id="payment-history-title" className="font-semibold">Povijest uplata</h3>
        {!history ? <p role="status" className="text-sm">Učitavanje uplata…</p>
          : history.error ? <p role="alert" className="text-sm">{history.error}</p>
            : !history.payments.length ? <p className="text-sm">Još nema uplata za ovaj obračun.</p>
              : <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                {history.payments.map((item) => (
                  <li key={item.id} className="space-y-1 py-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={item.reversal ? "line-through" : "font-semibold"}>{money(item.amount_cents)} · {billingDate(item.paid_on)}</p>
                      {!item.reversal && voiding !== item.id && <button type="button" disabled={pending}
                        onClick={() => setVoiding(item.id)} className="font-medium text-red-700 underline dark:text-red-300">Storniraj</button>}
                    </div>
                    <p>Evidentirao/la {trainerName(item.recorded_by)}</p>
                    {item.note && <p className="whitespace-pre-wrap break-words">{item.note}</p>}
                    {item.reversal && <p className="whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300">
                      Stornirano {billingDate(item.reversal.voided_at)} · {trainerName(item.reversal.voided_by)} · {item.reversal.reason}
                    </p>}
                    {voiding === item.id && (
                      <form onSubmit={(event) => {
                        event.preventDefault();
                        const reason = new FormData(event.currentTarget).get("reason");
                        if (typeof reason === "string") run(() => voidCashPayment(item.id, reason), () => setVoiding(null));
                      }} className="space-y-2">
                        <label className="block space-y-1 font-medium"><span>Razlog storniranja</span>
                          <input className={field} name="reason" required disabled={pending} />
                        </label>
                        <div className="flex flex-wrap gap-3">
                          <button type="submit" disabled={pending} className="rounded-lg bg-red-700 px-3 py-2 font-semibold text-white disabled:opacity-50">Potvrdi storno</button>
                          <button type="button" disabled={pending} onClick={() => setVoiding(null)} className="px-2 font-medium">Odustani</button>
                        </div>
                      </form>
                    )}
                  </li>
                ))}
              </ul>}
      </section>
    </dialog>
  );
}
