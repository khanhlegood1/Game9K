import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicEnv } from "./env";

export async function updateSession(request: NextRequest) {
  const { url, anonKey } = getSupabasePublicEnv();
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // Keep the refreshed cookies on the request so Server Components and
        // Route Handlers in this same request see the current session.
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        supabaseResponse = NextResponse.next({ request });

        // Send the rotated session cookies back to the browser.
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });

        // This response may contain user-specific auth cookies; never cache it.
        supabaseResponse.headers.set("Cache-Control", "private, no-store");
      }
    }
  });

  // Do not add work between client creation and getClaims(): this refreshes
  // expired sessions and validates the JWT before downstream server rendering.
  await supabase.auth.getClaims();

  return supabaseResponse;
}
