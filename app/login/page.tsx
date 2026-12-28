import { getPortalAccess } from "../portal/access";
import { createClient } from "@/utils/supabase/server";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ThemeSwitcher } from "../components/theme-switcher";
import { StudioLogo } from "../components/studio-logo";
import { getAccessMessage, getProfileAccess } from "../lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Gym Manager | Prijava" };

async function LoginContent() {
  const access = await getProfileAccess();
  if (access.status === "active") redirect("/");
  if (access.status !== "signed-out" && await getPortalAccess(await createClient())) redirect("/portal");

  return <LoginForm accessError={getAccessMessage(access.status)} />;
}

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center p-5">
      <div className="w-full max-w-sm space-y-5">
        <StudioLogo className="mx-auto w-40" />
        <section className="rounded-2xl border border-slate-200/80 bg-white p-8 dark:border-slate-700/80 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-2xl font-bold tracking-tight">Prijava</h1>
            <ThemeSwitcher />
          </div>
          <Suspense fallback={<p className="mt-6 text-sm" role="status">Provjera prijave…</p>}>
            <LoginContent />
          </Suspense>
        </section>
      </div>
    </main>
  );
}
