"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { auth, demo , navigate } from "../lib/api";
import { Brand, Theme } from "../components/voice";
export default function Auth({ page }: { page: string }) {
  const { register, handleSubmit, formState } = useForm<{
    email: string;
    password: string;
  }>();
  const [msg, say] = useState("");
  const signup = page === "register",
    reset = page === "reset-password",
    forgot = page === "forgot-password",
    title = signup
      ? "Create account"
      : reset
        ? "Set new password"
        : forgot
          ? "Reset password"
          : "Sign in";
  async function submit({
    email,
    password,
  }: {
    email: string;
    password: string;
  }) {
    try {
      const redirectTo =
        (process.env.NEXT_PUBLIC_APP_URL || location.origin) + "/auth/callback";
      if (!reset && !z.email().safeParse(email).success)
        return say("Check your email.");
      const a = auth().auth;
      const res = signup
        ? await a.signUp({
            email,
            password,
            options: { emailRedirectTo: redirectTo },
          })
        : forgot
          ? await a.resetPasswordForEmail(email, {
              redirectTo: redirectTo + "?reset=1",
            })
          : reset
            ? await a.updateUser({ password })
            : await a.signInWithPassword({ email, password });
      if (res.error) return say(res.error.message);
      if (forgot || (signup && !("session" in res.data && res.data.session)))
        say("Check your inbox and open the link in this browser.");
      else navigate("/dashboard");
    } catch {
      say("Unable to connect. Try again.");
    }
  }
  return (
    <section className="wrap narrow">
      <div className="row between">
        <Brand />
        <Theme />
      </div>
      <article className="stack mt-10">
        <h2>{title}</h2>
        {demo ? (
          <>
            <p>
              Local demo · Shared test account and fixture feedback. Use sample
              data only.
            </p>
            <a className="btn" href="/dashboard">
              Enter local demo
            </a>
          </>
        ) : !process.env.NEXT_PUBLIC_SUPABASE_URL ? (
          <p>
            Supabase configuration required. See the local demo instructions in
            README.
          </p>
        ) : (
          <>
            {!forgot && !reset && (
              <button
                onClick={async () => {
                  const { error } = await auth().auth.signInWithOAuth({
                    provider: "google",
                    options: { redirectTo: location.origin + "/auth/callback" },
                  });
                  if (error) say(error.message);
                }}
              >
                Continue with Google
              </button>
            )}
            <form onSubmit={handleSubmit(submit)} className="stack">
              {!reset && (
                <label>
                  Email
                  <input type="email" required {...register("email")} />
                </label>
              )}
              {!forgot && (
                <label>
                  Password
                  <input
                    type="password"
                    required
                    minLength={signup || reset ? 8 : 1}
                    {...register("password")}
                  />
                </label>
              )}
              <button className="btn" disabled={formState.isSubmitting}>
                {title}
              </button>
            </form>
            <p role="status">{msg}</p>
            <a href={signup || forgot ? "/login" : "/register"}>
              {signup || forgot ? "Sign in" : "Create account"}
            </a>
            <a href="/forgot-password">Forgot password?</a>
          </>
        )}
      </article>
    </section>
  );
}
