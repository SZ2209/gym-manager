"use server";

import { templateApplies, templateFields, type Template, type WeeklyMember } from "@/app/kalendar/calendar";
import { verifyProfile } from "@/app/lib/auth";
import { loadAll } from "@/app/lib/load-all";
import { addDays, mondayOf, today } from "@/app/raspored-trenera/schedule";
import { createClient } from "@/utils/supabase/server";

function nextDate(template: Template, from: string) {
  const earliest = template.valid_from !== "-infinity" && template.valid_from > from ? template.valid_from : from;
  const thisWeek = addDays(mondayOf(earliest), template.weekday - 1);
  const date = thisWeek >= earliest ? thisWeek : addDays(thisWeek, 7);
  return templateApplies(template, date) ? date : undefined;
}

export async function loadRegularGroupOptions(clientId: string | null) {
  const supabase = await createClient();
  const access = await verifyProfile(supabase);
  if (access.status !== "active" || access.user.role !== "administrator") {
    return { error: "Samo administrator može odabrati stalne grupe." };
  }
  if (clientId !== null && !/^[\da-f]{8}(?:-[\da-f]{4}-){3}[\da-f]{12}$/i.test(clientId)) {
    return { error: "Identifikator klijenta nije valjan." };
  }

  const currentDate = today();
  const [templates, rules] = await Promise.all([
    loadAll<Template>((from, to) => supabase.from("training_templates").select(templateFields)
      .eq("is_active", true).eq("valid_until", "infinity").neq("kind", "individual")
      .order("weekday").order("start_time").order("id").range(from, to)),
    clientId ? loadAll<Pick<WeeklyMember, "series_id">>((from, to) => supabase.from("training_weekly_members")
      .select("series_id").eq("client_id", clientId).or(`ends_on.is.null,ends_on.gt.${currentDate}`)
      .order("id").range(from, to)) : { rows: [], error: null },
  ]);
  if (templates.error || rules.error) return { error: "Stalne grupe nije moguće učitati." };

  const joined = new Set(rules.rows.map(({ series_id }) => series_id));
  return { groups: templates.rows.flatMap((template) => {
    const date = nextDate(template, currentDate);
    return date ? [{ template, date, joined: joined.has(template.series_id ?? template.id) }] : [];
  }) };
}

export async function loadClientWeeklySessions(clientId: string, includeOptions = false) {
  const supabase = await createClient();
  const access = await verifyProfile(supabase);
  if (access.status !== "active") {
    return { error: "Nemate dopuštenje za pregled stalnih termina." };
  }
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(clientId)) {
    return { error: "Identifikator klijenta nije valjan." };
  }

  const offerOptions = includeOptions && access.user.role === "administrator";
  const currentDate = today();
  const rules = await loadAll<WeeklyMember>((from, to) => supabase.from("training_weekly_members")
    .select("series_id, client_id, starts_on, ends_on").eq("client_id", clientId)
    .or(`ends_on.is.null,ends_on.gt.${currentDate}`).order("id").range(from, to));
  if (rules.error) {
    return { error: ["42P01", "PGRST205"].includes(rules.error.code)
      ? "Stalni upisi dostupni su nakon primjene migracije 013 u Supabaseu."
      : "Stalne termine nije moguće učitati." };
  }
  const series = [...new Set(rules.rows.map(({ series_id }) => series_id))];
  if (!offerOptions && !series.length) return { sessions: [], options: [] };

  const [templates, client] = await Promise.all([
    loadAll<Template>((from, to) => {
      const query = supabase.from("training_templates").select(templateFields)
        .eq("is_active", true).gt("valid_until", currentDate);
      if (!offerOptions) query.or(`id.in.(${series.join(",")}),series_id.in.(${series.join(",")})`);
      return query.order("id").range(from, to);
    }),
    offerOptions ? supabase.from("clients").select("is_active, gender").eq("id", clientId).maybeSingle() : null,
  ]);
  if (templates.error) return { error: "Stalne termine nije moguće učitati." };

  const sessions = rules.rows.flatMap((rule) => {
    const candidates = templates.rows.flatMap((template) => {
      if ((template.series_id ?? template.id) !== rule.series_id) return [];
      const firstEnrollmentDate = rule.starts_on > currentDate ? rule.starts_on : currentDate;
      const date = nextDate(template, firstEnrollmentDate);
      return date && (!rule.ends_on || date < rule.ends_on)
        ? [{ template, date, startsOn: rule.starts_on }] : [];
    });
    return candidates.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 1);
  });
  const options = new Map<string, { template: Template; date: string }>();
  if (client?.data?.is_active) {
    const openSeries = new Set(templates.rows.filter(({ valid_until }) => valid_until === "infinity")
      .map(({ id, series_id }) => series_id ?? id));
    const joinedSeries = new Set(series);
    for (const template of templates.rows) {
      const key = template.series_id ?? template.id;
      if (!openSeries.has(key) || joinedSeries.has(key)) continue;
      if ((template.kind === "male-group" && client.data.gender !== "male")
        || (template.kind === "female-group" && client.data.gender !== "female")) continue;
      const date = nextDate(template, currentDate);
      const previous = options.get(key);
      if (date && (!previous || date < previous.date)) options.set(key, { template, date });
    }
  }

  const bySlot = (a: { template: Template }, b: { template: Template }) =>
    a.template.weekday - b.template.weekday || a.template.start_time.localeCompare(b.template.start_time);
  return {
    sessions: sessions.sort(bySlot), options: [...options.values()].sort(bySlot),
    optionsError: client?.error ? "Termine za upis nije moguće učitati." : undefined,
  };
}
