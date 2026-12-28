"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { billingPath, isPlan, weeklyGroupLimit } from "@/app/clanarine/billing";
import { verifyProfile } from "@/app/lib/auth";
import { isDate } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";
import type { ClientFormResult } from "./types";

function readText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

async function getAdminClient() {
  const supabase = await createClient({ writable: true });
  const access = await verifyProfile(supabase);
  return access.status === "active" && access.user.role === "administrator" ? supabase : null;
}

function isClientId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
}

export async function saveClient(id: string | null, formData: FormData): Promise<ClientFormResult> {
  const supabase = await getAdminClient();
  if (!supabase) {
    return { ok: false, message: "Samo administrator može spremati podatke o klijentima." };
  }

  if (id !== null && !isClientId(id)) {
    return { ok: false, message: "Odabrani klijent ima neispravan identifikator." };
  }

  const firstName = readText(formData, "first_name");
  const lastName = readText(formData, "last_name");
  const phone = readText(formData, "phone");
  if (!firstName || !lastName || !phone) {
    return { ok: false, message: "Unesite ime, prezime i broj mobitela klijenta." };
  }

  const status = formData.get("is_active");
  const gender = formData.get("gender");
  const membership = formData.get("membership_plan");
  const enrollmentDate = formData.get("enrolled_on");
  if (!isDate(enrollmentDate)) {
    return { ok: false, message: "Unesite valjani datum upisa." };
  }
  const regular = formData.getAll("is_regular").at(-1);
  const groupTemplates = [...new Set(formData.getAll("regular_group").filter((value) => value !== ""))];
  if (groupTemplates.length && (regular !== "true" || !groupTemplates.every(isClientId))) {
    return { ok: false, message: "Odaberite valjane stalne grupe." };
  }
  if (regular !== undefined && regular !== "true" && regular !== "false") {
    return { ok: false, message: "Oznaka stalnog člana nije valjana." };
  }
  const keepMembership = membership === "" && id !== null;
  if (!keepMembership && (!isPlan(membership) || membership === "none")) {
    return { ok: false, message: "Odaberite članarinu klijenta." };
  }
  let selectedPlan = isPlan(membership) ? membership : undefined;
  if (keepMembership) {
    const current = await supabase.rpc("client_membership_type", { target_client: id });
    if (current.error) return { ok: false, message: "Postojeću članarinu nije moguće provjeriti. Odaberite članarinu ili pokušajte ponovno." };
    if (!isPlan(current.data?.plan) || current.data.plan === "none") {
      return { ok: false, message: "Odaberite članarinu klijenta." };
    }
    selectedPlan = current.data.plan;
  }
  if (groupTemplates.length > 0) {
    const limit = weeklyGroupLimit(selectedPlan);
    if (limit === null) return { ok: false, message: "Za stalne grupe odaberite tjednu grupnu članarinu." };
    if (groupTemplates.length > limit) return { ok: false, message: "Odabrano je više termina nego što članarina dopušta." };
  }
  if (gender !== null && gender !== "male" && gender !== "female") {
    return { ok: false, message: "Odaberite spol klijenta." };
  }
  if (id !== null && status !== "true" && status !== "false") {
    return { ok: false, message: "Odaberite status klijenta." };
  }

  const savedClientId = id ?? randomUUID();
  const { data, error, status: httpStatus } = await supabase.rpc("save_client_with_enrollment", {
    target_client: id, new_client_id: id === null ? savedClientId : null,
    given_name: firstName, family_name: lastName, mobile: phone,
    client_notes: readText(formData, "notes") || null, active: id === null || status === "true",
    client_gender: gender, membership_plan: keepMembership ? null : membership,
    group_templates: groupTemplates, enrollment_date: enrollmentDate,
    regular: regular === undefined ? null : regular === "true",
  });

  if (error) {
    return {
      ok: false,
      message: error.code === "42501" || httpStatus === 403
        ? "Nemate dopuštenje za spremanje klijenta."
        : error.code === "PGRST202"
          ? "Za datum upisa primijenite migraciju 022 u Supabaseu."
        : groupTemplates.length > 0 && error.message === "Only one regular group per weekday"
          ? "Za svaki dan možete odabrati samo jedan stalni grupni termin."
        : groupTemplates.length > 0 && error.message === "Regular group membership limit reached"
          ? "Postojeći i novi tjedni upisi zajedno premašuju limit članarine."
        : groupTemplates.length > 0 && error.message === "Weekly group membership required"
          ? "Za stalne grupe odaberite tjednu grupnu članarinu."
        : groupTemplates.length > 0 && error.code === "23514"
          ? "Jedna od odabranih grupa više nije dostupna za tog klijenta. Provjerite grupe i pokušajte ponovno."
        : error.code === "PGRST204" || error.code === "42703"
          ? "Za spremanje spola klijenta potrebno je primijeniti migraciju u Supabaseu."
        : "Spremanje klijenta nije uspjelo. Pokušajte ponovno.",
    };
  }

  if (!data) {
    return { ok: false, message: "Klijent više nije dostupan za uređivanje." };
  }

  revalidatePath("/klijenti");
  revalidatePath("/");
  revalidatePath("/kalendar");
  revalidatePath(billingPath);
  return { ok: true, message: id === null ? "Klijent je dodan." : "Promjene su spremljene.", clientId: savedClientId };
}

export async function changeClient(id: string, operation: FormDataEntryValue | null): Promise<ClientFormResult> {
  const supabase = await getAdminClient();
  if (!supabase) return { ok: false, message: "Samo administrator može mijenjati status ili ukloniti klijenta." };
  if (!isClientId(id)) return { ok: false, message: "Odabrani klijent ima neispravan identifikator." };
  if (operation !== "activate" && operation !== "deactivate" && operation !== "remove") {
    return { ok: false, message: "Odaberite radnju za klijenta." };
  }

  if (operation === "remove") {
    const { data, error } = await supabase.rpc("delete_client_permanently", { target_client: id });
    if (error?.code === "PGRST202") return { ok: false, message: "Za trajno brisanje klijenta primijenite migraciju 037 u Supabaseu." };
    if (error?.message === "Portal account belongs to training staff") {
      return { ok: false, message: "Brisanje je zaustavljeno jer je račun portala povezan s profilom trenera." };
    }
    if (error?.code === "23503") return { ok: false, message: "Brisanje je zaustavljeno zbog dodatnog povezanog zapisa. Podaci klijenta su sačuvani." };
    if (error?.code === "42501") return { ok: false, message: "Nemate dopuštenje za brisanje klijenta." };
    if (error) return { ok: false, message: "Klijenta nije moguće ukloniti. Pokušajte ponovno." };
    if (data !== true) return { ok: false, message: "Klijent više nije dostupan za brisanje. Osvježite popis." };

    refreshClientRemoval();
    return { ok: true, message: "Klijent je trajno obrisan." };
  }

  const { data, error, status } = await supabase.from("clients").update({ is_active: operation === "activate" })
    .eq("id", id).select("id").maybeSingle();
  if (error?.code === "42501" || status === 403 || (!error && !data)) {
    return { ok: false, message: "Promjena statusa nije dopuštena ili klijent više nije dostupan." };
  }
  if (error) return { ok: false, message: "Radnja nije uspjela. Pokušajte ponovno." };

  revalidatePath("/klijenti");
  revalidatePath("/");
  return { ok: true, message: "Status klijenta je promijenjen." };
}

function refreshClientRemoval() {
  revalidatePath("/klijenti");
  revalidatePath("/kalendar");
  revalidatePath("/nedolasci");
  revalidatePath("/portal");
  revalidatePath(billingPath);
  revalidatePath("/");
}

export async function deleteSelectedClients(ids: string[]): Promise<ClientFormResult> {
  const supabase = await getAdminClient();
  if (!supabase) return { ok: false, message: "Samo administrator može trajno obrisati klijente." };
  if (!Array.isArray(ids) || !ids.length || !ids.every(isClientId)) {
    return { ok: false, message: "Odaberite valjane klijente za brisanje." };
  }

  const { data, error } = await supabase.rpc("delete_selected_clients", { target_clients: [...new Set(ids)] });
  if (error?.code === "PGRST202" || error?.code === "42883") {
    return { ok: false, message: "Za grupno brisanje primijenite Supabase migracije 037 i 038." };
  }
  if (error?.code === "42501") return { ok: false, message: "Nemate dopuštenje za brisanje klijenata." };
  if (error?.message === "Portal account belongs to training staff") {
    return { ok: false, message: "Brisanje je zaustavljeno jer je jedan račun portala povezan s profilom trenera." };
  }
  if (error) return { ok: false, message: "Grupno brisanje nije dovršeno. Osvježite popis i pokušajte ponovno." };
  refreshClientRemoval();
  return { ok: true, message: data > 0 ? `Trajno obrisano klijenata: ${data}.` : "Odabrani klijenti su već uklonjeni." };
}
