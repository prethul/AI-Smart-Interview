import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
export async function proxy(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  if (
    process.env.NEXT_PUBLIC_LOCAL_DEMO !== "true" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL
  ) {
    const s = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookies: {
          getAll: () => req.cookies.getAll(),
          setAll(items) {
            items.forEach(({ name, value }) => req.cookies.set(name, value));
            res = NextResponse.next({ request: req });
            items.forEach(({ name, value, options }) =>
              res.cookies.set(name, value, options),
            );
          },
        },
      },
    );
    await s.auth.getUser();
    res.headers.set("Cache-Control", "private, no-store");
  }
  return res;
}
export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*", "/reviewer/:path*"],
};
