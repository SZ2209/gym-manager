import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import type { AppUser } from "../types/gym";
import { logAuthFailure } from "./auth-diagnostics";

const accessMessages = {
  "session-error": "Provjera prijave nije uspjela. Pokušajte ponovno.",
  "profile-unavailable": "Profil trenera nije pronađen ili vam nije dostupan.",
  "profile-inactive": "Vaš profil trenera nije aktivan.",
  "profile-invalid": "Profil trenera nema valjano ime ili ulogu.",
  "profile-forbidden": "Nemate dopuštenje za čitanje profila trenera.",
  "profile-error": "Došlo je do pogreške pri dohvaćanju profila trenera. Pokušajte ponovno.",
};

type ProfileAccess =
  | { status: "signed-out" | keyof typeof accessMessages }
  | { status: "active"; user: AppUser };

function describeProfileDenial(message: string) {
  if (/permission denied for (?:table|relation|column) (?:public\.)?trainer_profiles\b/i.test(message)) {
    return "trainer-profiles-select-denied";
  }
  if (/permission denied for schema public\b/i.test(message)) return "public-schema-access-denied";
  if (/row.level security policy/i.test(message)) return "row-security-policy-error";
  return "insufficient-privilege";
}

export function getAccessMessage(status: ProfileAccess["status"]) {
  if (status === "signed-out" || status === "active") return undefined;
  return accessMessages[status];
}

export async function verifyProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  { expectSession = false } = {},
): Promise<ProfileAccess> {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    if (!expectSession && isAuthSessionMissingError(authError)) {
      return { status: "signed-out" };
    }
    logAuthFailure("identity", "session-error", authError ?? undefined);
    return { status: "session-error" };
  }

  const { data: profile, error, status: httpStatus } = await supabase
    .from("trainer_profiles")
    .select("full_name, role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    const status = error.code === "42501" || httpStatus === 403
      ? "profile-forbidden"
      : "profile-error";
    logAuthFailure("profile", status, {
      code: error.code,
      status: httpStatus,
      reason: status === "profile-forbidden" ? describeProfileDenial(error.message) : undefined,
    });
    return { status };
  }

  if (!profile) {
    logAuthFailure("profile", "profile-unavailable", { reason: "no-visible-row" });
    return { status: "profile-unavailable" };
  }

  if (profile.is_active !== true) {
    logAuthFailure("profile", "profile-inactive");
    return { status: "profile-inactive" };
  }

  if (
    typeof profile.full_name !== "string" ||
    !profile.full_name.trim() ||
    (profile.role !== "admin" && profile.role !== "trainer")
  ) {
    logAuthFailure("profile", "profile-invalid");
    return { status: "profile-invalid" };
  }

  return {
    status: "active",
    user: {
      id: user.id,
      name: profile.full_name,
      role: profile.role === "admin" ? "administrator" : "trainer",
    },
  };
}

export const getProfileAccess = cache(async () => verifyProfile(await createClient()));

export async function requireTrainer() {
  const access = await getProfileAccess();
  if (access.status !== "active") redirect("/login");
  return access.user;
}
