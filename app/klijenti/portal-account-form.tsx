"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortalAccount, loadPortalAccount, revealPortalPassword, type PortalAccountResult } from "./portal-account-actions";

const field = "block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";

export function PortalAccountForm({ clientId }: { clientId: string }) {
  const [account, setAccount] = useState<Awaited<ReturnType<typeof loadPortalAccount>>>();
  const [result, setResult] = useState<PortalAccountResult>();
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    loadPortalAccount(clientId).then((data) => {
      if (active) setAccount(data);
    }).catch(() => {
      if (active) setAccount({ error: "Račun nije moguće učitati." });
    });
    return () => { active = false; };
  }, [clientId]);

  if (!account) return <p role="status" className="text-sm">Provjera računa…</p>;
  if (account.error) return <p role="alert" className="text-sm text-red-700 dark:text-red-300">{account.error}</p>;
  const created = result && "username" in result ? result.username : undefined;
  const login = created ?? account.login;
  if (login) return <PortalCredentials clientId={clientId} login={login} created={Boolean(created)} />;
  return (
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      startTransition(async () => {
        try { setResult(await createPortalAccount(clientId)); }
        catch { setResult({ error: "Račun nije moguće izraditi. Osvježite prikaz prije ponovnog pokušaja." }); }
      });
    }}>
      <p className="text-sm">Korisničko ime iz imena i prezimena te lozinka generiraju se automatski.</p>
      <button type="submit" disabled={pending}
        className="rounded-lg bg-action px-4 py-2 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50 disabled:opacity-50">
        {pending ? "Izrada računa…" : "Izradi pristupne podatke"}
      </button>
      {result && "error" in result && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{result.error}</p>}
    </form>
  );
}

function PortalCredentials({ clientId, login, created }: { clientId: string; login: string; created: boolean }) {
  const [password, setPassword] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function togglePassword() {
    if (password) {
      setPassword(undefined);
      return;
    }
    setError(undefined);
    startTransition(async () => {
      try {
        const result = await revealPortalPassword(clientId);
        if (result.password) setPassword(result.password);
        else setError(result.error);
      } catch {
        setError("Lozinku nije moguće učitati.");
      }
    });
  }

  return (
    <div className="space-y-3 text-sm">
      {created && <p role="status" className="font-semibold text-emerald-700 dark:text-emerald-300">Račun klijenta je izrađen.</p>}
      <label className="block space-y-1 font-medium"><span>Korisničko ime</span><input className={field} readOnly value={login} /></label>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1 font-medium">
          <span>Dodijeljena lozinka</span>
          <p className={`${field} ${password ? "select-all break-all font-mono" : "text-slate-600 dark:text-slate-300"}`}>
            {password ?? "Lozinka je skrivena"}
          </p>
        </div>
        <button type="button" disabled={pending} aria-pressed={Boolean(password)} onClick={togglePassword}
          className="min-h-10 rounded-lg border border-slate-300 px-3 font-semibold dark:border-slate-600 disabled:opacity-50">
          {pending ? "Učitavanje…" : password ? "Sakrij" : "Prikaži lozinku"}
        </button>
      </div>
      {error && <p role="alert" className="text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}
