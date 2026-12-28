"use server";

import { authAdministration } from "../portal/auth-admin";
import { portalUsernamePattern } from "../portal/username";
import { getPortalAccess } from "../portal/access";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getAccessMessage, verifyProfile } from "../lib/auth";
import { logAuthFailure } from "../lib/auth-diagnostics";

export async function signIn(_previous: string | null, formData: FormData) {
  const raw = formData.get("login");
  const password = formData.get("password");
  if (typeof raw !== "string" || !raw.trim() || typeof password !== "string" || !password) {
    return "Unesite korisničko ime ili e-mail i lozinku.";
  }

  const login = raw.trim().toLowerCase();
  let email = login;
  if (!login.includes("@")) {
    if (!portalUsernamePattern.test(login)) return "Podaci za prijavu nisu ispravni.";
    const admin = authAdministration();
    if (!admin) return "Prijava korisničkim imenom trenutačno nije dostupna.";
    const account = await admin.from("client_portal_accounts").select("email").eq("username", login).maybeSingle();
    if (account.error) return "Prijava korisničkim imenom trenutačno nije dostupna.";
    if (!account.data?.email) return "Podaci za prijavu nisu ispravni.";
    email = account.data.email;
  }

  const supabase = await createClient({ writable: true });
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    logAuthFailure("password", "sign-in-rejected", error);
    return error.code === "invalid_credentials"
      ? "Podaci za prijavu nisu ispravni."
      : "Prijava trenutačno nije uspjela. Pokušajte ponovno.";
  }

  if (await getPortalAccess(supabase)) redirect("/portal");

  const access = await verifyProfile(supabase, { expectSession: true });
  if (access.status !== "active") {
    const { error: cleanupError } = await supabase.auth.signOut({ scope: "local" });
    if (cleanupError) logAuthFailure("session-cleanup", "sign-out-failed", cleanupError);
    return getAccessMessage(access.status) ?? "Provjera prijave nije uspjela. Pokušajte ponovno.";
  }

  redirect("/");
}

export async function signOut() {
  const supabase = await createClient({ writable: true });
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    logAuthFailure("session-cleanup", "sign-out-failed", error);
    throw new Error("Odjava nije uspjela. Pokušajte ponovno.");
  }

  redirect("/login");
}
