import type { createClient } from "@/utils/supabase/server";

export async function getPortalAccess(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data, error } = await supabase.rpc("member_portal_access");
  return error || typeof data?.mustChangePassword !== "boolean"
    ? null : { mustChangePassword: data.mustChangePassword as boolean };
}
