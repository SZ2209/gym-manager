"use client";

import { useActionState, useState } from "react";
import { signIn } from "./actions";

const inputClass = "mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950";

export function LoginForm({ accessError }: { accessError?: string }) {
  const [error, action, pending] = useActionState(signIn, null);
  const [useEmail, setUseEmail] = useState(false);
  const message = error ?? accessError;

  return (
    <form action={action} className="mt-6 space-y-5">
      <label className="block text-sm font-medium">
        {useEmail ? "E-mail" : "Korisničko ime"}
        <input key={useEmail ? "email" : "username"} name="login" type={useEmail ? "email" : "text"}
          autoCapitalize="none" spellCheck={false} autoComplete="username" required className={inputClass} />
      </label>
      <label className="block text-sm font-medium">
        Lozinka
        <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
      </label>
      {message && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{message}</p>}
      <button type="submit" disabled={pending} className="w-full rounded-lg bg-action px-4 py-2.5 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50 disabled:opacity-60">
        {pending ? "Prijava u tijeku…" : "Prijavi se"}
      </button>
      <button type="button" disabled={pending} onClick={() => setUseEmail((current) => !current)}
        className="block text-sm font-medium text-blue-800 underline underline-offset-2 dark:text-blue-200">
        {useEmail ? "Prijava korisničkim imenom" : "Koristi prijavu e-mailom"}
      </button>
    </form>
  );
}
