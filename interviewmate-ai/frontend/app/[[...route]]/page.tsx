import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import Home from "../../features/Home";
import Auth from "../../features/Auth";
import Workspace from "../../features/Workspace";
import { base, demo } from "../../lib/api";
export default async function Page({
  params,
}: {
  params: Promise<{ route?: string[] }>;
}) {
  const route = (await params).route || [],
    [root = "", id] = route;
  if (
    [
      "",
      "features",
      "how-it-works",
      "about",
      "contact",
      "privacy",
      "terms",
      "pricing",
      "faq",
    ].includes(root)
  )
    return <Home path={root} />;
  if (["register", "login", "forgot-password", "reset-password"].includes(root))
    return <Auth page={root} />;
  if (root === "share" && id) return <Workspace path={route.join("/")} />;
  if (!["dashboard", "admin", "reviewer"].includes(root)) notFound();
  let token = "demo-1";
  if (!demo) {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) redirect("/login");
    const jar = await cookies(),
      s = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        { cookies: { getAll: () => jar.getAll(), setAll: () => {} } },
      );
    if (!(await s.auth.getUser()).data.user) redirect("/login");
    token = (await s.auth.getSession()).data.session!.access_token;
  }
  const res = await fetch(base + "/me", {
    cache: "no-store",
    headers: { Authorization: "Bearer " + token },
  }).catch(() => null);
  if (!res?.ok)
    return (
      <section className="wrap">
        <h2>Workspace unavailable</h2>Check your account and API connection.{" "}
        <a href="/login">Sign in again</a>
      </section>
    );
  const user = await res.json();
  if (
    (root === "admin" && user.role !== "admin") ||
    (root === "reviewer" && user.role !== "interviewer")
  )
    redirect("/dashboard");
  if (!user.onboarded && route.join("/") === "dashboard")
    redirect("/dashboard/onboarding");
  return <Workspace path={route.join("/")} user={user} />;
}
