"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { verifyProfile } from "@/app/lib/auth";
import { clientUsername } from "@/app/portal/username";
import { authAdministration } from "@/app/portal/auth-admin";
import { createClient } from "@/utils/supabase/server";

import { decryptPortalPassword, encryptPortalPassword, portalPasswordKey } from "./portal-account-password";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

async function authorizedClient(clientId: string) {
  if (!uuid.test(clientId)) return null;
  const supabase = await createClient();
  const access = await verifyProfile(supabase);
  if (access.status !== "active" || access.user.role !== "administrator") return null;
  const { data, error } = await supabase.from("clients").select("id, is_active, first_name, last_name").eq("id", clientId).maybeSingle();
  return error || !data ? null : { client: data, adminId: access.user.id };
}

export async function loadPortalAccount(clientId: string) {
  if (!await authorizedClient(clientId)) return { error: "Nemate pristup računu klijenta." };
  const admin = authAdministration();
  if (!admin) return { error: "Za račune klijenata postavite poslužiteljski Supabase tajni ključ." };
  const { data, error } = await admin.from("client_portal_accounts").select("username, email").eq("client_id", clientId).maybeSingle();
  if (error?.code === "42703") {
    return { error: "Za izradu korisničkih imena primijenite migraciju 029 u Supabase SQL Editoru." };
  }
  if (error?.code === "42P01" || error?.code === "PGRST205") {
    return { error: "Računi za portal dostupni su nakon migracije 023." };
  }
  if (error) return { error: "Račun nije moguće učitati. Osvježite prikaz i pokušajte ponovno." };
  return { login: (data?.username ?? data?.email) as string | undefined };
}

export async function revealPortalPassword(clientId: string) {
  const authorized = await authorizedClient(clientId);
  if (!authorized) return { error: "Nemate pristup računu klijenta." };
  const admin = authAdministration();
  if (!admin) return { error: "Prikaz lozinke trenutno nije dostupan." };
  const { data, error } = await admin.from("client_portal_accounts").select("encrypted_password").eq("client_id", clientId).maybeSingle();
  if (error?.code === "42703") return { error: "Za spremanje lozinki primijenite Supabase migraciju 033." };
  if (error) return { error: "Lozinku nije moguće učitati." };
  if (!data?.encrypted_password) return { error: "Dodijeljena lozinka za ovaj račun nije pohranjena." };
  const key = portalPasswordKey();
  if (!key) return { error: "Na poslužitelju nedostaje ispravan ključ za prikaz lozinke." };
  try {
    return { password: decryptPortalPassword(data.encrypted_password, authorized.client.id, key) };
  } catch {
    return { error: "Lozinku nije moguće otvoriti s trenutačnim ključem poslužitelja." };
  }
}

export type PortalAccountResult = { error: string } | { username: string };

export async function createPortalAccount(clientId: string): Promise<PortalAccountResult> {
  const authorized = await authorizedClient(clientId);
  if (!authorized?.client.is_active) return { error: "Račun se može izraditi samo za aktivnog klijenta." };
  const admin = authAdministration();
  if (!admin) return { error: "Za izradu računa postavite poslužiteljski Supabase tajni ključ." };
  const key = portalPasswordKey();
  if (!key) return { error: "Postavite PORTAL_PASSWORD_ENCRYPTION_KEY na poslužitelju prije izrade računa." };
  const base = clientUsername(authorized.client.first_name, authorized.client.last_name);
  const email = `portal-${randomUUID()}@example.com`;

  const linked = await admin.from("client_portal_accounts").select("auth_user_id, username, encrypted_password").eq("client_id", clientId).maybeSingle();
  if (linked.error?.message.includes("encrypted_password")) return { error: "Za spremanje lozinki primijenite Supabase migraciju 033." };
  if (linked.error) return { error: "Provjerite je li primijenjena migracija 029." };
  if (linked.data) return { error: "Klijent već ima račun za portal." };
  const password = `Dv!${randomBytes(18).toString("base64url")}7`;
  const encryptedPassword = encryptPortalPassword(password, authorized.client.id, key);
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) {
    return { error: "Račun nije moguće izraditi." };
  }

  const userId = data.user.id;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const username = attempt === 0 ? base : `${base}.${randomBytes(4).toString("hex")}`;
    const { error: linkError } = await admin.from("client_portal_accounts").insert({
      auth_user_id: userId, client_id: clientId, email, username, encrypted_password: encryptedPassword, created_by: authorized.adminId,
    });
    if (!linkError) return { username };

    const check = await admin.from("client_portal_accounts").select("username").eq("auth_user_id", userId).maybeSingle();
    if (check.data?.username) return { username: check.data.username };
    if (check.error) break;
    if (attempt < 4 && linkError.code === "23505" && linkError.message.includes("client_portal_accounts_username_key")) continue;

    const cleanup = await admin.auth.admin.deleteUser(userId);
    if (!cleanup.error) return { error: "Račun nije moguće povezati s klijentom. Pokušajte ponovno." };
    break;
  }
  return { error: "Povezivanje računa nije potvrđeno. Provjerite zapis u Supabase Authenticationu prije ponovnog pokušaja." };
}
