"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { deleteSelectedClients } from "./actions";
import { ClientDialog, ClientStatus, RegularClientBadge, type ClientView } from "./client-dialog";
import { genderLabels, type ClientRecord } from "./types";

type Status = "all" | "active" | "inactive";

const statusFilters: { value: Status; label: string }[] = [
  { value: "all", label: "Svi" },
  { value: "active", label: "Aktivni" },
  { value: "inactive", label: "Neaktivni" },
];
const cardClass = "rounded-2xl border border-slate-200/80 bg-white dark:border-slate-700/80 dark:bg-slate-900";
const collator = new Intl.Collator("hr");

function normalize(value: string) {
  return value.toLocaleLowerCase("hr").normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

export function ClientsList({ clients, error, canManage, genderAvailable, regularAvailable, enrollmentAvailable }: {
  clients: ClientRecord[];
  error?: string;
  canManage: boolean;
  genderAvailable: boolean;
  regularAvailable: boolean;
  enrollmentAvailable: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [gender, setGender] = useState("all");
  const [dialog, setDialog] = useState<{ client: ClientRecord | null; view: ClientView } | null>(null);
  const profileTrigger = useRef<HTMLElement | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [retrying, startRetry] = useTransition();
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const bulkDialog = useRef<HTMLDialogElement>(null);
  const [deleting, startDeletion] = useTransition();
  const [deleteError, setDeleteError] = useState("");
  const sortedClients = useMemo(() => [...clients].sort((a, b) => (
    collator.compare(a.last_name, b.last_name) || collator.compare(a.first_name, b.first_name)
  )), [clients]);

  const activeCount = clients.filter((client) => client.is_active).length;
  const query = normalize(search).trim();
  const terms = query.split(/\s+/).filter(Boolean);
  const phoneQuery = /^[+\d()./\s-]+$/.test(query) ? query.replace(/\D/g, "") : "";
  const visibleClients = sortedClients.filter((client) => {
    if (status !== "all" && client.is_active !== (status === "active")) return false;
    if (genderAvailable && gender !== "all" && gender !== (client.gender ?? "unset")) return false;
    if (phoneQuery) return (client.phone ?? "").replace(/\D/g, "").includes(phoneQuery);
    const nameAndPhone = normalize(`${client.first_name} ${client.last_name} ${client.phone ?? ""}`);
    return terms.every((term) => nameAndPhone.includes(term));
  });

  const selectedClients = visibleClients.filter(({ id }) => selected.has(id));
  const allVisibleSelected = visibleClients.length > 0 && selectedClients.length === visibleClients.length;

  function toggleClient(id: string, checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function confirmDeletion() {
    if (!canManage || deleting || !selectedClients.length) return;
    setDeleteError("");
    const ids = selectedClients.map(({ id }) => id);
    startDeletion(async () => {
      try {
        const result = await deleteSelectedClients(ids);
        if (!result.ok) {
          setDeleteError(result.message);
          return;
        }
        setSelected(new Set());
        setNotice(result.message);
        bulkDialog.current?.close();
        searchInput.current?.focus();
      } catch {
        setDeleteError("Brisanje nije potvrđeno. Osvježite popis i pokušajte ponovno.");
      }
    });
  }

  function openDialog(client: ClientRecord | null, view: ClientView, trigger: HTMLElement | null) {
    profileTrigger.current = trigger;
    setNotice("");
    setDialog({ client, view });
  }

  function closeDialog() {
    setDialog(null);
    const trigger = profileTrigger.current;
    requestAnimationFrame(() => {
      (trigger?.isConnected ? trigger : searchInput.current)?.focus();
    });
  }

  if (error) {
    return (
      <div className={`${cardClass} space-y-4 p-6`}>
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>
        <button type="button" disabled={retrying} onClick={() => startRetry(() => router.refresh())} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium dark:border-slate-700">
          {retrying ? "Učitavanje…" : "Pokušaj ponovno"}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <dl className="grid w-full max-w-md grid-cols-2 gap-3 sm:gap-4">
          <div className={`${cardClass} p-4 sm:p-5`}>
            <dt className="text-xs font-medium text-slate-600 dark:text-slate-300">Ukupno klijenata</dt>
            <dd className="mt-2 text-2xl font-bold tabular-nums">{clients.length}</dd>
          </div>
          <div className={`${cardClass} p-4 sm:p-5`}>
            <dt className="text-xs font-medium text-slate-600 dark:text-slate-300">Aktivni klijenti</dt>
            <dd className="mt-2 text-2xl font-bold tabular-nums">{activeCount}</dd>
          </div>
        </dl>
        {canManage && (
          <button type="button" onClick={(event) => openDialog(null, "edit", event.currentTarget)} className="rounded-lg bg-action px-4 py-2.5 text-sm font-semibold text-action-ink hover:bg-action-hover dark:bg-action-dark dark:hover:bg-action ring-1 ring-inset ring-blue-700/30 dark:ring-blue-200/50">
            Dodaj klijenta
          </button>
        )}
      </div>

      <div role="status" className={notice ? "mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : "sr-only"}>
        {notice}
      </div>

      <section aria-label="Popis klijenata" className={cardClass}>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 p-4 dark:border-slate-700 sm:p-6">
          <label className="w-full max-w-sm space-y-2 text-sm font-medium">
            <span>Pretraži klijente</span>
            <input ref={searchInput} type="search" value={search} onChange={(event) => { setSearch(event.target.value); setSelected(new Set()); }} placeholder="Ime, prezime ili mobitel" className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950" />
          </label>
          {genderAvailable && (
            <label className="space-y-2 text-sm font-medium">
              <span>Spol</span>
              <select value={gender} onChange={(event) => { setGender(event.target.value); setSelected(new Set()); }}
                className="block rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950">
                <option value="all">Svi</option>
                {Object.entries(genderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                <option value="unset">Nije evidentiran</option>
              </select>
            </label>
          )}
          <div role="group" aria-label="Status klijenta" className="flex flex-wrap gap-2">
            {statusFilters.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={status === value} onClick={() => { setStatus(value); setSelected(new Set()); }}
                className={`rounded-lg px-3 py-2 text-sm font-medium ${status === value
                  ? "bg-blue-100 text-blue-900 dark:bg-blue-900 dark:text-blue-100"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {canManage && selectedClients.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-700 sm:px-6">
            <p role="status" className="text-sm font-semibold">Označeno: {selectedClients.length}</p>
            <button type="button" onClick={() => {
              setDeleteError("");
              bulkDialog.current?.showModal();
            }} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800">
              Obriši označene
            </button>
            <button type="button" className="px-2 py-2 text-sm font-medium underline" onClick={() => setSelected(new Set())}>
              Poništi odabir
            </button>
          </div>
        )}

        {visibleClients.length > 0 ? (
          <div role="region" aria-label="Tablica klijenata" tabIndex={0} className="overflow-x-auto">
            <table className={`w-full text-left text-sm ${canManage ? "min-w-[600px]" : "min-w-[520px]"}`}>
              <thead className="bg-slate-50 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  {canManage && (
                    <th scope="col" className="w-12 px-3 py-3">
                      <input type="checkbox" aria-label="Označi sve prikazane klijente" checked={allVisibleSelected}
                        ref={(input) => { if (input) input.indeterminate = selectedClients.length > 0 && !allVisibleSelected; }}
                        onChange={(event) => setSelected(event.target.checked ? new Set(visibleClients.map(({ id }) => id)) : new Set())}
                        className="size-5 cursor-pointer align-middle accent-blue-600" />
                    </th>
                  )}
                  {["Ime", "Prezime", "Mobitel", ...(genderAvailable ? ["Spol"] : []), "Status", ...(canManage ? ["Akcije"] : [])].map((label) => (
                    <th key={label} scope="col" className="px-4 py-3 font-semibold sm:px-6">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleClients.map((client) => (
                  <tr key={client.id} tabIndex={0} aria-haspopup="dialog"
                    onClick={(event) => openDialog(client, "profile", event.currentTarget)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
                      event.preventDefault();
                      openDialog(client, "profile", event.currentTarget);
                    }}
                    className="cursor-pointer hover:bg-blue-50/60 focus-within:bg-blue-50/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500 dark:hover:bg-blue-950/25 dark:focus-within:bg-blue-950/25">
                    {canManage && (
                      <td className="px-3 py-3.5" onClick={(event) => event.stopPropagation()}>
                        <input type="checkbox" aria-label={`Označi klijenta ${client.first_name} ${client.last_name}`}
                          checked={selected.has(client.id)} onChange={(event) => toggleClient(client.id, event.target.checked)}
                          className="size-5 cursor-pointer align-middle accent-blue-600" />
                      </td>
                    )}
                    <td className="px-4 py-3.5 sm:px-6">
                      {client.first_name}
                    </td>
                    <td className="px-4 py-3.5 sm:px-6">
                      <span className="flex flex-wrap items-center gap-2">
                        {client.last_name}
                        {client.is_regular && <RegularClientBadge />}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 sm:px-6">{client.phone || "—"}</td>
                    {genderAvailable && <td className="px-4 py-3.5 sm:px-6">{client.gender ? genderLabels[client.gender] : "—"}</td>}
                    <td className="px-4 py-3.5 sm:px-6">
                      <ClientStatus active={client.is_active} />
                    </td>
                    {canManage && (
                      <td className="w-20 px-4 py-2 sm:px-6">
                        <ClientActions client={client} onSelect={(view, trigger) => openDialog(client, view, trigger)} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p role="status" className="p-6 text-sm text-slate-600 dark:text-slate-300">
            {clients.length === 0 ? "Popis klijenata je prazan." : "Nema klijenata koji odgovaraju pretraživanju ili filtru."}
          </p>
        )}
      </section>

      {canManage && (
        <dialog ref={bulkDialog} aria-labelledby="bulk-delete-title"
          onCancel={(event) => { if (deleting) event.preventDefault(); }}
          className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-foreground shadow-xl backdrop:bg-slate-950/55 dark:border-slate-700 dark:bg-slate-900">
          <h2 id="bulk-delete-title" className="text-lg font-bold">Trajno brisanje označenih klijenata</h2>
          <p className="text-sm">Označeno klijenata za brisanje: <strong>{selectedClients.length}</strong>.</p>
          <p className="text-sm text-red-800 dark:text-red-200">
            Brišu se i njihovi računi za portal, rezervacije, dolasci, članarine, obračuni i uplate.
          </p>
          <ul className="max-h-40 list-disc overflow-y-auto pl-5 text-sm">
            {selectedClients.map(({ id, first_name, last_name }) => <li key={id}>{first_name} {last_name}</li>)}
          </ul>
          {deleteError && <p role="alert" className="text-sm text-red-800 dark:text-red-200">{deleteError}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" autoFocus disabled={deleting} onClick={() => bulkDialog.current?.close()}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-slate-600">
              Odustani
            </button>
            <button type="button" disabled={deleting || !selectedClients.length} onClick={confirmDeletion}
              className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">
              {deleting ? "Brisanje…" : "Trajno obriši označene"}
            </button>
          </div>
        </dialog>
      )}

      {dialog && (
        <ClientDialog
          key={dialog.client?.id ?? "new"}
          client={dialog.client}
          canManage={canManage}
          genderAvailable={genderAvailable}
          regularAvailable={regularAvailable}
          enrollmentAvailable={enrollmentAvailable}
          initialView={dialog.view}
          onClose={closeDialog}
          onSaved={setNotice}
        />
      )}
    </>
  );
}

function ClientActions({ client, onSelect }: {
  client: ClientRecord;
  onSelect: (view: ClientView, trigger: HTMLElement | null) => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const menuId = `client-actions-${client.id}`;
  const actions = [
    { view: "portal", label: "Pristupni podaci" },
    { view: "weekly", label: "Stalni termini" },
    { view: "edit", label: "Uredi podatke" },
    { view: "status", label: client.is_active ? "Deaktiviraj" : "Aktiviraj" },
    { view: "remove", label: "Ukloni klijenta" },
  ] as const;

  return (
    <>
      <button
        type="button"
        popoverTarget={menuId}
        aria-label={`Akcije za klijenta ${client.first_name} ${client.last_name}`}
        onClick={(event) => {
          event.stopPropagation();
          const bounds = event.currentTarget.getBoundingClientRect();
          if (!menu.current) return;
          menu.current.style.right = `${Math.max(8, document.documentElement.clientWidth - bounds.right)}px`;
          const openAbove = window.innerHeight - bounds.bottom < 200;
          menu.current.style.top = openAbove ? "auto" : `${bounds.bottom + 4}px`;
          menu.current.style.bottom = openAbove ? `${window.innerHeight - bounds.top + 4}px` : "auto";
        }}
        className="grid size-9 place-items-center rounded-lg text-xl leading-none hover:bg-blue-100 dark:hover:bg-blue-950"
      >
        <span aria-hidden="true">⋯</span>
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        role="group"
        aria-label="Akcije za klijenta"
        onClick={(event) => event.stopPropagation()}
        className="fixed inset-auto m-0 w-48 rounded-xl border border-slate-200 bg-white p-1 text-foreground shadow-lg dark:border-slate-700 dark:bg-slate-900"
      >
        {actions.map(({ view, label }) => (
          <button key={view} type="button" aria-haspopup="dialog"
            onClick={(event) => {
              const trigger = event.currentTarget.closest("tr");
              menu.current?.hidePopover();
              onSelect(view, trigger);
            }}
            className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 ${view === "remove" ? "text-red-700 dark:text-red-300" : ""}`}>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
