"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { isDate } from "@/app/raspored-trenera/schedule";

const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

async function updatePortalSlot(form: FormData, cancel: boolean) {
  const date = form.get("slot_date");
  const session = form.get("session_id");
  const template = form.get("template_id");
  if (!isDate(date) || typeof session !== "string" || typeof template !== "string"
    || (session ? !uuid.test(session) : !uuid.test(template))) {
    return { ok: false, message: "Termin nije valjan." };
  }
  const supabase = await createClient({ writable: true });
  const { error } = await supabase.rpc(cancel ? "cancel_member_portal_slot" : "book_member_portal_slot", {
    target_session: session || null, target_template: template || null, target_date: date,
  });
  revalidatePath("/portal");
  revalidatePath("/kalendar");
  revalidatePath("/");
  if (error) {
    if (cancel) {
      if (error.code === "PGRST202") return { ok: false, message: "Otkazivanje još nije aktivirano. Administrator treba primijeniti Supabase migraciju 032." };
      if (error.message === "Cancellation deadline passed") return { ok: false, message: "Rezervaciju možeš otkazati najkasnije 24 sata prije početka termina." };
      if (error.message === "Slot is unavailable") return { ok: false, message: "Rezervacija više nije dostupna za otkazivanje." };
      if (error.code === "42501") return { ok: false, message: "Otkazivanje nije dostupno za ovaj račun. Obrati se administratoru." };
      console.error("Portal cancellation failed", { code: error.code, message: error.message });
      return { ok: false, message: "Došlo je do greške pri otkazivanju. Obrati se administratoru." };
    }
    const message = error.message === "Slot is full" ? "Termin je popunjen."
      : error.message === "Weekly membership limit reached" ? "Dosegnut je broj termina za ovaj tjedan."
        : "Termin više nije dostupan za upis.";
    return { ok: false, message };
  }
  return { ok: true, message: cancel ? "Rezervacija je otkazana." : "Rezervacija je spremljena." };
}

type SlotResult = Awaited<ReturnType<typeof updatePortalSlot>> | null;

export async function bookPortalSlot(_previous: SlotResult, form: FormData) {
  return updatePortalSlot(form, false);
}

export async function cancelPortalSlot(_previous: SlotResult, form: FormData) {
  return updatePortalSlot(form, true);
}
