export const field = "block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
export const primary = "rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50 disabled:opacity-50";

export function AmountInput({ initial = "" }: { initial?: string }) {
  return <label className="block space-y-1 text-sm font-medium"><span>Iznos (€)</span>
    <input className={field} name="amount" inputMode="decimal" required defaultValue={initial} placeholder="0,00" />
  </label>;
}

