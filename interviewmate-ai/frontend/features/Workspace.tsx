"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import {
  Menu,
  Bell,
  Coins,
  Plus,
  LayoutDashboard,
  Clock,
  ChartNoAxesCombined,
  FileText,
  Settings,
  UserRound,
  LogOut,
  Mic,
  PanelLeft,
  X,
} from "lucide-react";
import { Brand, Theme } from "../components/voice";
import { demo, logout } from "../lib/api";
import { Row, useAlert, title, action, levels, languages } from "../lib/client";
import { Setup, Resumes } from "./Setup";
import { Room, Device } from "./Room";
import { Dashboard } from "./Dashboard";
import { Report, Reviewer } from "./Report";
import Admin from "./Admin";
const pages = [
  "dashboard",
  "interview/setup",
  "history",
  "analytics",
  "resumes",
  "credits",
  "profile",
  "settings",
];
function Profile({ u, welcome }: { u: Row; welcome: boolean }) {
  return (
    <div className="narrow stack">
      {welcome && (
        <article className="welcome">
          <h2>Welcome to AI Smart Interviewer!</h2>You have received{" "}
          {u.welcome_credits} free credits. Your first{" "}
          {Math.floor(u.welcome_credits / u.interview_cost)} AI interviews are
          ready.
          <p>
            Each session costs {u.interview_cost} credits when your report is ready. Daily
            limit of {u.daily_interview_limit}.
          </p>
        </article>
      )}
      <form
        className="box stack"
        onSubmit={(e) => {
          e.preventDefault();
          action(
            "/me",
            {
              ...Object.fromEntries(new FormData(e.currentTarget)),
              onboarded: true,
            },
            "PATCH",
            "/dashboard",
          );
        }}
      >
        <h2>Your profile</h2>
        {[
          "full_name",
          "target_job_role",
          "experience_level",
          "education",
          "preferred_language",
          "skills",
          "goals",
        ].map((k) => (
          <label key={k}>
            {title(k)}
            {k === "experience_level" || k === "preferred_language" ? (
              <select name={k} defaultValue={u[k]}>
                {(k === "experience_level" ? levels : languages).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            ) : (
              <input name={k} defaultValue={u[k]} maxLength={500} />
            )}
          </label>
        ))}
        <button className="btn">Save & continue</button>
        {welcome && (
          <button
            type="button"
            onClick={() =>
              action("/me", { onboarded: true }, "PATCH", "/dashboard")
            }
          >
            Skip for now
          </button>
        )}
      </form>
    </div>
  );
}
function Shell({ path, user: u }: { path: string; user: Row }) {
  const [root, key, id] = path.split("/"),
    [open, set] = useState(false),
    [mini, collapse] = useState(false);
  const { message, set: notify } = useAlert(),
    alert = message && (
      <div className="notice row" role="alert">
        {message}
        <button onClick={() => notify("")}>
          <X />
        </button>
      </div>
    );
  if (root === "share")
    return (
      <main className="wrap py-10">
        <Brand />
        {alert}
        <Report path={path} />
      </main>
    );
  const balance = u.wallet.available,
    room = key === "interview" && id !== "setup" && id !== "device-check";
  if (room)
    return (
      <main className="wrap py-6">
        {alert}
        <Room id={id} />
      </main>
    );
  const nav =
    root === "admin"
      ? [
          "admin",
          "users",
          "interviews",
          "credits",
          "question-bank",
          "api-usage",
          "queue",
          "settings",
          "audit-logs",
        ]
      : root === "reviewer"
        ? ["dashboard", "reports"]
        : pages;
  const links = nav.map((x, i) => {
    const Icon = [
        LayoutDashboard,
        Mic,
        Clock,
        ChartNoAxesCombined,
        FileText,
        Coins,
        UserRound,
        Settings,
        PanelLeft,
      ][i],
      url = x === root ? root : root + "/" + x;
    return (
      <a
        key={x}
        className={path === url ? "selected" : ""}
        href={"/" + url}
        title={x}
      >
        <Icon />
        <span>{x === "interview/setup" ? "New Interview" : title(x)}</span>
      </a>
    );
  });
  return (
    <div className={"shell " + (mini ? "mini" : "")}>
      <aside className={open ? "open" : ""}>
        <Brand />
        <button className="mobile" onClick={() => set(false)}>
          Close
        </button>
        {links}
        <a href="/dashboard/credits">
          <Coins />
          <span>{balance} credits</span>
        </a>
        {root !== "dashboard" ? (
          <a href="/dashboard">Candidate home</a>
        ) : (
          u.role !== "candidate" && (
            <a href={u.role === "admin" ? "/admin" : "/reviewer/dashboard"}>
              {title(u.role)} portal
            </a>
          )
        )}
        <button onClick={logout} title="Sign out">
          <LogOut />
          <span>Sign out</span>
        </button>
      </aside>
      <div className="content">
        <header className="row between">
          <button
            aria-label="Toggle sidebar"
            className="icon"
            onClick={() => (innerWidth <= 900 ? set(!open) : collapse(!mini))}
          >
            <Menu />
          </button>
          <a href="/dashboard/credits" className="pill">
            <Coins size={16} />
            {balance} credits
          </a>
          <div className="row">
            <Theme preference={demo ? undefined : u.theme} />
            <details>
              <summary aria-label="Notifications">
                <Bell size={20} />
              </summary>
              <article>
                {u.notifications.length
                  ? u.notifications.map((x: Row) => (
                      <p key={x.id}>{x.message}</p>
                    ))
                  : "No updates yet"}
              </article>
            </details>
            <details>
              <summary aria-label="Profile menu">
                {u.avatar_url ? (
                  <img alt="Profile" width="32" src={u.avatar_url} />
                ) : (
                  <UserRound />
                )}
              </summary>
              <article className="stack">
                <a href="/dashboard/profile">Profile</a>
                <button onClick={logout}>Sign out</button>
              </article>
            </details>
          </div>
        </header>
        <div className="workspace">
          {demo && <p className="pill">Local demo · Fixture feedback only</p>}
          {alert}
          {root === "admin" ? (
            <Admin section={key || "overview"} />
          ) : key === "results" || (root === "reviewer" && id) ? (
            <Report path={path} />
          ) : root === "reviewer" ? (
            <Reviewer />
          ) : key === "onboarding" || key === "profile" ? (
            <Profile u={u} welcome={key === "onboarding"} />
          ) : key === "settings" ? (
            <article className="stack">
              <h2>Account settings</h2>
              {u.email}
              <a href="/forgot-password">Reset password</a>
              <a href="/privacy">Privacy policy</a>
              <button
                onClick={async () => {
                  if (
                    confirm(
                      "Permanently delete your account, files and reports?",
                    ) &&
                    (await action("/me", undefined, "DELETE"))
                  )
                    logout();
                }}
              >
                Delete account
              </button>
            </article>
          ) : key === "resumes" ? (
            <Resumes />
          ) : key === "interview" ? (
            id === "setup" ? (
              <Setup u={u} />
            ) : (
              <Device u={u} />
            )
          ) : (
            <Dashboard u={u} page={key || "dashboard"} />
          )}
        </div>
        <div className="bottom">
          {links.slice(0, 4)}
          <button onClick={() => set(true)}>
            <Plus />
          </button>
        </div>
      </div>
    </div>
  );
}
export default function Workspace({
  path,
  user = {},
}: {
  path: string;
  user?: Row;
}) {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Shell path={path} user={user} />
    </QueryClientProvider>
  );
}
