import { createBrowserClient } from "@supabase/ssr";
export const demo = process.env.NEXT_PUBLIC_LOCAL_DEMO === "true";
export const base =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";
export function auth() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
export async function headers() {
  const token = demo
    ? "demo-1"
    : (await auth().auth.getSession()).data.session?.access_token;
  return { Authorization: "Bearer " + token };
}
export async function api(path: string, method = "GET", data?: unknown) {
  const file = data instanceof FormData;
  const r = await fetch(base + path, {
    method,
    headers: {
      ...(path.startsWith("/shared/") ? {} : await headers()),
      ...(!file ? { "Content-Type": "application/json" } : {}),
    },
    body: file ? data : JSON.stringify(data),
  });
  if (!r.ok) {
    const m = (await r.json().catch(() => ({}))).detail;
    throw Error(
      typeof m === "string"
        ? m
        : "Please check your input and connection, then try again.",
    );
  }
  if (r.headers.get("Content-Type")?.includes("pdf")) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob());
    a.download = decodeURIComponent(
      r.headers.get("Content-Disposition")?.split("''")[1] ||
        "AI_Smart_Interviewer.pdf",
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return;
  }
  return r.json();
}
// Full reload clears per-user React Query state and reruns server authorization.
export function navigate(path: string) {
  location.assign(path);
}
export async function logout() {
  if (!demo) await auth().auth.signOut();
  sessionStorage.removeItem("setup");
  sessionStorage.removeItem("current");
  navigate("/");
}
