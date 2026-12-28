import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/app/components/app-shell";
import { requireTrainer } from "@/app/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { ClientsList } from "./clients-list";
import type { ClientRecord } from "./types";

export const metadata: Metadata = { title: "Gym Manager | Klijenti" };

const pageSize = 500;
const clientFields = "id, first_name, last_name, phone, notes, is_active";

async function loadClients(): Promise<{ clients: ClientRecord[]; genderAvailable: boolean; regularAvailable: boolean; enrollmentAvailable: boolean; error?: string }> {
  const supabase = await createClient();
  const clients: ClientRecord[] = [];
  let afterId: string | undefined;
  let genderAvailable = true;
  let regularAvailable = true;
  let enrollmentAvailable = true;

  while (true) {
    const query = supabase.from("clients")
      .select(`${clientFields}${genderAvailable ? ", gender" : ""}${regularAvailable ? ", is_regular" : ""}${enrollmentAvailable ? ", enrolled_on" : ""}`)
      .order("id")
      .limit(pageSize);
    if (afterId) query.gt("id", afterId);

    const { data, error, status } = await query
      .overrideTypes<(Omit<ClientRecord, "gender"> & Partial<Pick<ClientRecord, "gender">>)[], { merge: false }>();
    if (error?.code === "42703" && !afterId) {
      if (enrollmentAvailable && error.message.includes("enrolled_on")) {
        enrollmentAvailable = false;
        continue;
      }
      if (regularAvailable && error.message.includes("is_regular")) {
        regularAvailable = false;
        continue;
      }
      if (genderAvailable && error.message.includes("gender")) {
        genderAvailable = false;
        continue;
      }
    }
    if (error) {
      return {
        clients: [],
        genderAvailable,
        regularAvailable,
        enrollmentAvailable,
        error: error.code === "42501" || status === 403
          ? "Nemate dopuštenje za pregled klijenata."
          : "Popis klijenata nije moguće učitati. Pokušajte ponovno.",
      };
    }
    if (!data.length) return { clients, genderAvailable, regularAvailable, enrollmentAvailable };

    clients.push(...data.map((client) => ({ ...client, gender: client.gender ?? null })));
    afterId = data[data.length - 1].id;
  }
}

async function ClientsContent({ canManage }: { canManage: boolean }) {
  const { clients, error, genderAvailable, regularAvailable, enrollmentAvailable } = await loadClients();
  return <ClientsList clients={clients} error={error} canManage={canManage}
    genderAvailable={genderAvailable} regularAvailable={regularAvailable} enrollmentAvailable={enrollmentAvailable} />;
}

function ClientsLoading() {
  return (
    <p role="status" className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
      Učitavanje klijenata…
    </p>
  );
}

async function ClientsPageContent() {
  const user = await requireTrainer();

  return (
    <AppShell user={user}>
      <main id="sadrzaj" className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 lg:py-10 xl:px-10">
        <h1 className="mb-8 text-2xl font-bold tracking-tight sm:text-3xl">Klijenti</h1>
        <Suspense fallback={<ClientsLoading />}>
          <ClientsContent canManage={user.role === "administrator"} />
        </Suspense>
      </main>
    </AppShell>
  );
}

export default function ClientsPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-[1500px] p-5"><ClientsLoading /></main>}>
      <ClientsPageContent />
    </Suspense>
  );
}
