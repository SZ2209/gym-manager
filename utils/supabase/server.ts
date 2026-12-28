import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { logAuthFailure } from "@/app/lib/auth-diagnostics";

export async function createClient({ writable = false } = {}) {
  // Supabase checks session expiry using the current time.
  await connection();
  let cookieStore: Awaited<ReturnType<typeof cookies>>;
  try {
    cookieStore = await cookies();
  } catch (error) {
    if (writable) logAuthFailure("cookie-write", "cookie-store-unavailable");
    throw error;
  }

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch (error) {
            if (writable) {
              logAuthFailure("cookie-write", "session-cookie-write-failed");
              throw error;
            }
            // Server Components can read cookies but cannot write them.
            // Proxy persists refreshed session cookies for page requests.
          }
        },
      },
    },
  );
}
