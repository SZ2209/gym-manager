import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/app/components/app-shell";
import { loadPrices } from "@/app/clanarine/load-prices";
import { requireTrainer } from "@/app/lib/auth";
import { today } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";
import { PriceSettings } from "./price-settings";

export const metadata: Metadata = { title: "Gym Manager | Postavke" };

export default function SettingsPage() {
  return <Suspense fallback={<p role="status" className="p-8 text-sm">Učitavanje postavki…</p>}><SettingsContent /></Suspense>;
}

async function SettingsContent() {
  const user = await requireTrainer();
  return (
    <AppShell user={user}>
      <main id="sadrzaj" className="mx-auto max-w-[1500px] space-y-6 px-5 py-8 sm:px-8 lg:py-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Postavke</h1>
        {user.role === "administrator"
          ? <>
            <Link href="/clanarine?pregled=obracun" className="inline-block font-semibold text-blue-700 underline dark:text-blue-300">
              Obračuni i povijest uplata
            </Link>
            <Suspense fallback={<p role="status" className="text-sm">Učitavanje cjenika…</p>}><Prices /></Suspense>
          </>
          : <p className="text-sm">Uređivanje cjenika dostupno je administratoru.</p>}
      </main>
    </AppShell>
  );
}

async function Prices() {
  const { rows, error } = await loadPrices(await createClient());
  if (error) return <p role="alert" className="text-sm">Cjenik nije moguće učitati. Provjerite migraciju 017 u Supabaseu.</p>;
  return <PriceSettings prices={rows} currentDate={today()} />;
}
