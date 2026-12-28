"use client";

import { useActionState } from "react";
import { bookPortalSlot, cancelPortalSlot } from "./actions";

const button = "rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50 disabled:opacity-60";

export function PortalBookingForm({ date, session, template, cancel = false }: {
  date: string; session: string | null; template: string | null; cancel?: boolean;
}) {
  const [result, action, pending] = useActionState(cancel ? cancelPortalSlot : bookPortalSlot, null);
  return (
    <form action={action} className="space-y-1">
      <input type="hidden" name="slot_date" value={date} />
      <input type="hidden" name="session_id" value={session ?? ""} />
      <input type="hidden" name="template_id" value={template ?? ""} />
      <button className={button} disabled={pending || result?.ok}>{pending ? "Spremanje…" : result?.ok ? result.message : cancel ? "Otkaži rezervaciju" : "Rezerviraj"}</button>
      {result && !result.ok && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{result.message}</p>}
    </form>
  );
}
