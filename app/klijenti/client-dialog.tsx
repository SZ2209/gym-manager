"use client";

import { EuropeanDateInput } from "@/app/components/european-date-input";
import Link from "next/link";
import { billingDate, planLabels, weeklyGroupLimit } from "@/app/clanarine/billing";
import { loadClientMembershipType } from "@/app/clanarine/actions";
import { useEffect, useRef, useState, useTransition } from "react";
import { changeClient, saveClient } from "./actions";
import { ClientMembershipLabel } from "./client-membership-label";
import { ClientWeeklySessions } from "./client-weekly-sessions";
import { PortalAccountForm } from "./portal-account-form";
import { RegularGroupPicker } from "./regular-group-picker";
import { genderLabels, type ClientFormResult, type ClientRecord } from "./types";

export type ClientView = "profile" | "edit" | "status" | "remove" | "weekly" | "portal";

const fieldClass = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950";
const buttonClass = "rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800";
const primaryClass = "rounded-lg bg-action px-4 py-2.5 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50";

export function ClientDialog({ client, canManage, genderAvailable, regularAvailable, enrollmentAvailable, initialView, onClose, onSaved }: {
  client: ClientRecord | null;
  canManage: boolean;
  genderAvailable: boolean;
  regularAvailable: boolean;
  enrollmentAvailable: boolean;
  initialView: ClientView;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState(initialView);
  const [createdClientId, setCreatedClientId] = useState<string>();
  const [regular, setRegular] = useState(client?.is_regular ?? false);
  const [membershipChoice, setMembershipChoice] = useState("");
  const [currentMembership, setCurrentMembership] = useState<Awaited<ReturnType<typeof loadClientMembershipType>>>();
  const [selectedGender, setSelectedGender] = useState<string>(client?.gender ?? "");
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();
  const currentView = canManage || view === "weekly" ? view : "profile";
  const clientId = client?.id;
  const portalClientId = clientId ?? createdClientId;
  const canKeepMembership = Boolean(client && currentMembership?.membership);
  const canMarkRegular = Boolean(membershipChoice) || canKeepMembership;
  const groupLimit = weeklyGroupLimit(membershipChoice || currentMembership?.membership?.plan);
  const name = client ? `${client.first_name} ${client.last_name}` : createdClientId ? "Novi klijent" : "Dodaj klijenta";

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  useEffect(() => {
    title.current?.focus();
  }, [currentView]);

  useEffect(() => {
    if (currentView !== "edit" || !clientId) return;
    let active = true;
    loadClientMembershipType(clientId).then((result) => {
      if (active) setCurrentMembership(result);
    }).catch(() => {
      if (active) setCurrentMembership({ error: "Članarina nije dostupna." });
    });
    return () => { active = false; };
  }, [clientId, currentView]);

  function showView(next: ClientView) {
    setError("");
    if (next === "edit") {
      setRegular(client?.is_regular ?? false);
      setMembershipChoice("");
      setSelectedGender(client?.gender ?? "");
    }
    setView(next);
  }

  function runAction(action: () => Promise<ClientFormResult>, failureMessage: string, openPortal = false) {
    if (busy || !canManage) return;
    setError("");
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          onSaved(result.message);
          if (openPortal && result.clientId) {
            setCreatedClientId(result.clientId);
            setView("portal");
          } else {
            dialog.current?.close();
          }
        } else {
          setError(result.message);
        }
      } catch {
        setError(failureMessage);
      }
    });
  }

  const statusLabel = client?.is_active ? "Deaktiviraj" : "Aktiviraj";
  const removing = currentView === "remove";

  return (
    <dialog
      ref={dialog}
      aria-labelledby="client-dialog-title"
      onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault(); }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain border-slate-200 bg-white text-foreground shadow-2xl backdrop:bg-slate-950/55 dark:border-slate-700 dark:bg-slate-900 sm:w-[30rem] sm:border-l"
    >
      <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-5 dark:border-slate-700 dark:bg-slate-900 sm:px-7">
        <div className="min-w-0">
          {client && <p className="mb-1 text-sm font-medium text-blue-700 dark:text-blue-300">Profil klijenta</p>}
          <h2 ref={title} tabIndex={-1} id="client-dialog-title" className="break-words text-2xl font-bold tracking-tight focus:outline-none">
            {name}
          </h2>
          {client?.is_regular && <div className="mt-2"><RegularClientBadge /></div>}
        </div>
        <button type="button" aria-label="Zatvori panel" disabled={busy} onClick={() => dialog.current?.close()}
          className="grid size-10 shrink-0 place-items-center rounded-lg text-xl text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800">
          <span aria-hidden="true">×</span>
        </button>
      </header>

      <div className="space-y-6 p-5 sm:p-7">
        {currentView === "profile" && client && (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-2xl border border-slate-200 p-5 text-sm dark:border-slate-700">
              <div className="min-w-0"><dt className="text-slate-600 dark:text-slate-300">Ime</dt><dd className="mt-1 break-words font-semibold">{client.first_name}</dd></div>
              <div className="min-w-0"><dt className="text-slate-600 dark:text-slate-300">Prezime</dt><dd className="mt-1 break-words font-semibold">{client.last_name}</dd></div>
              <div className="min-w-0"><dt className="text-slate-600 dark:text-slate-300">Mobitel</dt><dd className="mt-1 break-words font-semibold">{client.phone || "—"}</dd></div>
              {genderAvailable && <div><dt className="text-slate-600 dark:text-slate-300">Spol</dt><dd className="mt-1 font-semibold">{client.gender ? genderLabels[client.gender] : "Nije evidentiran"}</dd></div>}
              <div>
                <dt className="text-slate-600 dark:text-slate-300">Status</dt>
                <dd className="mt-1"><ClientStatus active={client.is_active} /></dd>
              </div>
              <div>
                <dt className="text-slate-600 dark:text-slate-300">Članarina</dt>
                <dd className="mt-1 font-semibold"><ClientMembershipLabel key={client.id} clientId={client.id} /></dd>
              </div>
              {enrollmentAvailable && <div>
                <dt className="text-slate-600 dark:text-slate-300">Datum upisa</dt>
                <dd className="mt-1 font-semibold">{client.enrolled_on ? billingDate(client.enrolled_on) : "Nije evidentiran"}</dd>
              </div>}
              <div className="col-span-2 min-w-0 border-t border-slate-200 pt-4 dark:border-slate-700">
                <dt className="text-slate-600 dark:text-slate-300">Bilješka</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words">{client.notes || "—"}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => showView("weekly")} className={buttonClass}>Stalni termini</button>
              {canManage && (
                <>
                  <Link href={`/clanarine?klijent=${client.id}`} className={buttonClass}>Uredi članarinu</Link>
                  <button type="button" onClick={() => showView("edit")} className={primaryClass}>Uredi podatke</button>
                  <button type="button" onClick={() => showView("status")} className={buttonClass}>{statusLabel}</button>
                  <button type="button" onClick={() => showView("remove")} className={`${buttonClass} text-red-700 dark:text-red-300`}>Ukloni klijenta</button>
                </>
              )}
            </div>
          </>
        )}

        {currentView === "weekly" && client && (
          <section aria-labelledby="client-weekly-title" className="space-y-4">
            <h3 id="client-weekly-title" className="text-lg font-semibold">Stalni termini</h3>
            <ClientWeeklySessions key={client.id} clientId={client.id} canAdd={canManage && client.is_active} />
            <button type="button" className={buttonClass} onClick={() => showView("profile")}>Natrag na profil</button>
          </section>
        )}

        {(currentView === "profile" || currentView === "portal") && canManage && portalClientId && (
          <section className="space-y-4 rounded-2xl border border-slate-200 p-5 dark:border-slate-700" aria-labelledby="client-portal-title">
            <h3 id="client-portal-title" className="text-lg font-semibold">Pristupni podaci</h3>
            <PortalAccountForm key={portalClientId} clientId={portalClientId} />
            {currentView === "portal" && client && (
              <button type="button" className={buttonClass} onClick={() => showView("profile")}>Natrag na profil</button>
            )}
          </section>
        )}

        {currentView === "edit" && (
          <form onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            runAction(() => saveClient(client?.id ?? null, data), "Spremanje klijenta nije uspjelo. Pokušajte ponovno.",
              !client && data.get("portal_account") === "true");
          }}>
            <fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
              {client && <legend className="mb-4 text-lg font-semibold">Uredi podatke</legend>}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-2 text-sm font-medium">
                  <span>Ime</span>
                  <input name="first_name" required defaultValue={client?.first_name ?? ""} className={fieldClass} />
                </label>
                <label className="block space-y-2 text-sm font-medium">
                  <span>Prezime</span>
                  <input name="last_name" required defaultValue={client?.last_name ?? ""} className={fieldClass} />
                </label>
              </div>
              {genderAvailable && (
                <label className="block space-y-2 text-sm font-medium">
                  <span>Spol</span>
                  <select name="gender" required value={selectedGender}
                    onChange={(event) => setSelectedGender(event.target.value)} className={fieldClass}>
                    <option value="" disabled>Odaberite spol</option>
                    {Object.entries(genderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
              )}
              <label className="block space-y-2 text-sm font-medium">
                <span>Broj mobitela</span>
                <input name="phone" type="tel" required defaultValue={client?.phone ?? ""} className={fieldClass} />
              </label>
              <label className="block space-y-2 text-sm font-medium">
                <span>Članarina</span>
                <select name="membership_plan" value={membershipChoice} required={!canKeepMembership} className={fieldClass}
                  onChange={(event) => {
                    const choice = event.target.value;
                    setMembershipChoice(choice);
                    if (!choice && !canKeepMembership) setRegular(false);
                  }}>
                  <option value="">{canKeepMembership ? "Zadrži postojeću članarinu" : "Odaberi članarinu"}</option>
                  {Object.entries(planLabels).filter(([plan]) => plan !== "none").map(([plan, label]) => (
                    <option key={plan} value={plan}>{label}</option>
                  ))}
                </select>
                {client && <span className="block text-xs font-normal text-slate-600 dark:text-slate-300">
                  Trenutačno {currentMembership?.error ?? (currentMembership?.membership
                    ? planLabels[currentMembership.membership.plan] : currentMembership ? "Bez članarine" : "Učitavanje…")}
                </span>}
              </label>
              <div className="space-y-2 text-sm font-medium">
                <label htmlFor="client-enrolled-on" className="block">Datum upisa</label>
                <EuropeanDateInput id="client-enrolled-on" calendarLabel="Odaberi datum upisa iz kalendara"
                  name="enrolled_on" required className={fieldClass}
                  defaultValue={client?.enrolled_on ?? ""} />
                <span className="block text-xs font-normal text-slate-600 dark:text-slate-300">
                  U prvom mjesecu do 14. vrijedi puna članarina. Od 15. vrijedi Drop-in cijena po potvrđenom grupnom treningu.
                </span>
              </div>
              <label className="block space-y-2 text-sm font-medium">
                <span>Bilješka (neobavezno)</span>
                <textarea name="notes" rows={4} defaultValue={client?.notes ?? ""} className={fieldClass} />
              </label>
              {regularAvailable && (
                <label className="flex items-start gap-2 text-sm">
                  {canMarkRegular && <input type="hidden" name="is_regular" value="false" />}
                  <input type="checkbox" name="is_regular" value="true" checked={canMarkRegular && regular} disabled={!canMarkRegular}
                    onChange={(event) => setRegular(event.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-blue-600" />
                  <span><span className="block font-medium">Stalni član</span>
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      {canMarkRegular ? "Dugogodišnji klijent koji redovito trenira u istoj grupi." : "Prvo odaberi članarinu."}
                    </span>
                  </span>
                </label>
              )}
              {regularAvailable && canMarkRegular && regular && (groupLimit === null
                ? <p className="text-sm text-slate-600 dark:text-slate-300">Za odabir stalnih grupa odaberi članarinu 2×, 3× ili 4× tjedno.</p>
                : <RegularGroupPicker key={`${groupLimit}:${selectedGender}`} clientId={clientId ?? null} gender={selectedGender} limit={groupLimit} />)}
              {client && (
                <label className="block space-y-2 text-sm font-medium">
                  <span>Status</span>
                  <select name="is_active" defaultValue={String(client.is_active)} className={fieldClass}>
                    <option value="true">Aktivan</option>
                    <option value="false">Neaktivan</option>
                  </select>
                </label>
              )}
              {!client && (
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" name="portal_account" value="true" defaultChecked className="size-4 accent-blue-600" />
                  Nakon spremanja izradi račun za klijenta
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => client ? showView("profile") : dialog.current?.close()} className={buttonClass}>Odustani</button>
                <button type="submit" className={primaryClass}>{client ? "Spremi promjene" : "Dodaj klijenta"}</button>
              </div>
            </fieldset>
          </form>
        )}

        {client && (removing || currentView === "status") && (
          <form onSubmit={(event) => {
            event.preventDefault();
            const operation = removing ? "remove" : client.is_active ? "deactivate" : "activate";
            runAction(() => changeClient(client.id, operation), "Radnja nije uspjela. Pokušajte ponovno.");
          }}>
            <fieldset disabled={busy} className="space-y-4 rounded-xl border border-slate-200 p-4 disabled:opacity-60 dark:border-slate-700">
              <legend className="px-1 font-semibold">{removing ? "Uklanjanje klijenta" : "Promjena statusa"}</legend>
              <p className="text-sm">
                {removing ? "Želite li trajno ukloniti klijenta" : client.is_active ? "Želite li deaktivirati klijenta" : "Želite li aktivirati klijenta"}{" "}
                <strong>{name}</strong>?
              </p>
              {removing && (
                <p className="text-sm text-red-800 dark:text-red-200">
                  Trajno se brišu i račun za portal, rezervacije, evidencija dolazaka, članarine, obračuni i uplate tog klijenta.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => showView("profile")} className={buttonClass}>Odustani</button>
                <button type="submit" className={removing ? "rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800" : primaryClass}>
                  {removing ? "Trajno obriši klijenta" : statusLabel}
                </button>
              </div>
            </fieldset>
          </form>
        )}

        <p role="status" className={busy ? "text-sm text-blue-700 dark:text-blue-300" : "sr-only"}>
          {busy && (removing ? "Uklanjanje klijenta…" : "Spremanje promjena…")}
        </p>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
      </div>
    </dialog>
  );
}

export function RegularClientBadge() {
  return <span className="inline-flex rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800 dark:bg-blue-900 dark:text-blue-200">
    Stalni član
  </span>;
}

export function ClientStatus({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${active
      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
      : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"}`}>
      {active ? "Aktivan" : "Neaktivan"}
    </span>
  );
}
