import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
export async function GET(r: Request) {
  const jar = await cookies(),
    q = new URL(r.url).searchParams;
  const s = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (items) =>
          items.forEach(({ name, value, options }) =>
            jar.set(name, value, options),
          ),
      },
    },
  );
  const { error } = await s.auth.exchangeCodeForSession(q.get("code") || "");
  return NextResponse.redirect(
    new URL(
      error
        ? "/login?expired=1"
        : q.has("reset")
          ? "/reset-password"
          : "/dashboard",
      process.env.NEXT_PUBLIC_APP_URL || r.url,
    ),
  );
}
