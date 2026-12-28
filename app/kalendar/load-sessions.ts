import { loadAll } from "@/app/lib/load-all";
import type { createClient } from "@/utils/supabase/server";
import { memberFields, sessionFields, templateFields, type CalendarSession, type Template } from "./calendar";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export function loadTemplates(supabase: Supabase) {
  return loadAll<Template>((from, to) => supabase.from("training_templates").select(templateFields)
    .eq("is_active", true).order("id").range(from, to));
}

export async function loadSessions(supabase: Awaited<ReturnType<typeof createClient>>, monday: string, sunday: string) {
  const fields = `${sessionFields}, member:clients!training_sessions_client_id_fkey(${memberFields}), group_members:training_group_members(*, member:clients(${memberFields}))`;
  const query = (selection: string) => loadAll<CalendarSession>((from, to) => supabase.from("training_sessions")
    .select(selection).gte("session_date", monday).lte("session_date", sunday).order("id").range(from, to)
    .overrideTypes<CalendarSession[], { merge: false }>());
  const confirmed = await query(`${fields}, attended, attendance_confirmed_at`);
  if (confirmed.error?.code !== "42703") return confirmed;
  const sessions = await query(`${fields}, attended`);
  return sessions.error?.code === "42703" ? query(fields) : sessions;
}
