const { createHash, randomBytes } = require("node:crypto");
const { appendFileSync, mkdtempSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createClient } = require("@supabase/supabase-js");

const adminId = process.argv[2];
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function fixtureClientId(number) {
  return createHash("md5").update(`fit-studio-dv-test-100-v1:${number}`).digest("hex")
    .replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret || !uuid.test(adminId ?? "")) {
    throw new Error("Pokrenite uz .env.local i UUID administratora iz SQL izvještaja.");
  }
  const client = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const output = join(mkdtempSync(join(tmpdir(), "gym-october-demo-")), "prijave.csv");
  writeFileSync(output, "email,lozinka\n", { mode: 0o600 });
  console.log(`Pristupni podaci za nove račune zapisuju se u privatnu datoteku ${output}`);

  let created = 0;
  let existing = 0;
  for (let number = 1; number <= 100; number += 1) {
    const clientId = fixtureClientId(number);
    const linked = await client.from("client_portal_accounts").select("auth_user_id").eq("client_id", clientId).maybeSingle();
    if (linked.error) throw new Error(`Pristup računima nije dostupan (${linked.error.code}).`);
    if (linked.data) {
      existing += 1;
      continue;
    }

    const email = `fit-studio-dv-demo-${String(number).padStart(3, "0")}@example.com`;
    const password = `Dv!${randomBytes(18).toString("base64url")}7`;
    const auth = await client.auth.admin.createUser({ email, password, email_confirm: true });
    if (auth.error || !auth.data.user) throw new Error(`Izrada testnog računa ${number} nije uspjela (${auth.error?.code ?? "Auth"}).`);

    const userId = auth.data.user.id;
    const profile = await client.from("client_portal_accounts").insert({
      auth_user_id: userId, client_id: clientId, email, created_by: adminId, must_change_password: false,
    });
    if (profile.error) {
      const check = await client.from("client_portal_accounts").select("auth_user_id").eq("auth_user_id", userId).maybeSingle();
      if (!check.data) {
        if (check.error) throw new Error(`Provjerite stanje testnog računa ${number} u Authenticationu prije ponavljanja.`);
        const cleanup = await client.auth.admin.deleteUser(userId);
        if (cleanup.error) throw new Error(`Neuspjelo povezivanje i čišćenje testnog računa ${number}.`);
        throw new Error(`Testni račun ${number} nije povezan (${profile.error.code}). Provjerite prethodni SQL unos i UUID administratora.`);
      }
    }
    appendFileSync(output, `${email},${password}\n`);
    created += 1;
  }
  console.log(`Novi računi: ${created}. Postojeći: ${existing}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
