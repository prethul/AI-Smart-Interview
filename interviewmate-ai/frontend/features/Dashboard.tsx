import { PracticeWeek } from "../components/PracticeWeek";
import { useState } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  BarChart,
  Bar,
} from "recharts";
import { Plus, Upload, ArrowRight } from "lucide-react";
import {
  Row,
  useData,
  date,
  action,
  interview,
  report,
  title,
} from "../lib/client";
import { Loading, Stats, Picker } from "../components/ui";
export const skills = [
  "technical",
  "communication",
  "problem_solving",
  "relevance",
  "completeness",
];
export function RadarView({ r }: { r: Row }) {
  return (
    <ResponsiveContainer width="100%" height={265}>
      <RadarChart
        outerRadius="65%"
        data={skills.map((x, i) => ({
          name: ["Role", "Clarity", "Solving", "Relevance", "Detail"][i],
          score: r[x + "_score"],
        }))}
      >
        <PolarGrid stroke="var(--line)" />
        <PolarAngleAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text)" }} />
        <Radar
          dataKey="score"
          stroke="var(--accent)"
          fill="var(--accent)"
          fillOpacity={0.35}
        />
        <Tooltip />
      </RadarChart>
    </ResponsiveContainer>
  );
}
function Bars({ data, label }: { data: Row[]; label: string }) {
  return (
    <article>
      <h3>{label}</h3>
      <ResponsiveContainer width="100%" height={210}>
        <BarChart data={data}>
          <XAxis dataKey="name" fontSize={10} />
          <Tooltip />
          <Bar dataKey="value" fill="var(--accent)" radius={6} />
        </BarChart>
      </ResponsiveContainer>
    </article>
  );
}
const avg = (rows: Row[]) =>
  Math.round(rows.reduce((n, x) => n + x.overall_score, 0) / rows.length);
function group(rows: Row[], key: string, count = false) {
  return Array.from(new Set(rows.map((x) => x[key]))).map((name) => {
    const matches = rows.filter((x) => x[key] === name);
    return { name, value: count ? matches.length : avg(matches) };
  });
}
function History({ list, reload }: { list: Row[]; reload: () => void }) {
  const [filters, set] = useState<Row>({});
  function field(k: string, x: string) {
    set({ ...filters, [k]: x });
  }
  const visible = list.filter(
    (x) =>
      (!filters.search ||
        x.job_role.toLowerCase().includes(filters.search.toLowerCase())) &&
      (!filters.date || date(x.created_at) === filters.date) &&
      ["job_role", "difficulty", "interview_type"].every(
        (k) => !filters[k] || filters[k] === "All" || filters[k] === x[k],
      ),
  );
  if (filters.sort === "Score")
    visible.sort((a, b) => b.overall_score - a.overall_score);
  return (
    <div className="stack">
      <div className="filters">
        <label>
          Search
          <input onChange={(e) => field("search", e.target.value)} />
        </label>
        {["job_role", "difficulty", "interview_type", "sort"].map((k) => (
          <Picker
            key={k}
            label={title(k)}
            value={filters[k] || (k === "sort" ? "Recent" : "All")}
            values={
              k === "sort"
                ? ["Recent", "Score"]
                : ["All", ...new Set(list.map((x) => x[k]))]
            }
            onChange={(x) => field(k, x)}
          />
        ))}
        <label>
          Date
          <input type="date" onChange={(e) => field("date", e.target.value)} />
        </label>
      </div>
      {!visible.length && <p>No matching sessions yet.</p>}
      {visible.map((x) => (
        <article className="row between" key={x.id}>
          <div>
            <strong>{x.job_role}</strong>
            <br />
            <small>
              {date(x.created_at)} · {x.difficulty} · {x.status}{" "}
              {x.overall_score != null && " · " + x.overall_score + "/100"}
            </small>
          </div>
          <div className="row">
            {x.status === "completed" ? (
              <>
                <a className="btn" href={report(x.id)}>
                  View & share
                </a>
                <button
                  onClick={() =>
                    action("/reports/" + x.id + "/download", undefined, "GET")
                  }
                >
                  PDF
                </button>
              </>
            ) : (
              !["cancelled", "failed"].includes(x.status) && (
                <a href={interview(x.id)}>Continue</a>
              )
            )}
            {["completed", "failed", "cancelled"].includes(x.status) && (
              <button
                onClick={async () => {
                  if (
                    confirm("Delete this interview and all shared copies?") &&
                    (await action("/interviews/" + x.id, undefined, "DELETE"))
                  )
                    reload();
                }}
              >
                Delete
              </button>
            )}
          </div>
        </article>
      ))}
    </div>
  );
}
export function Dashboard({ u, page }: { u: Row; page: string }) {
  const history = useData("/interviews/history", 15000),
    ledger = useData("/credits/transactions"),
    all: Row[] = history.data || [],
    rows = all.filter((x) => x.status === "completed"),
    latest = rows[0],
    active = all.find((x) =>
      ["waiting", "active", "preparing", "ready"].includes(x.status),
    );
  const w = u.wallet,
    credits = {
      available_credits: w.available,
      remaining_interviews: Math.floor(w.available / u.interview_cost),
    };
  if (page === "credits")
    return (
      <>
        <h1>Credit wallet</h1>
        <Stats
          data={{
            ...credits,
            reserved_credits: w.reserved_credits,
            used_credits: w.total_spent,
          }}
        />
        <article>
          <h3>Buy credits</h3>Purchases are coming soon. No payment is
          collected.
        </article>
        <h3>Transactions</h3>
        {ledger.data?.map((x: Row) => (
          <article className="row between" key={x.id}>
            {date(x.created_at)} · {x.description}
            <b>
              {x.amount} · Balance {x.balance_after}
            </b>
          </article>
        ))}
      </>
    );
  if (history.isLoading || history.error)
    return <Loading error={history.error} />;
  if (page === "history")
    return (
      <>
        <h2>Interview history</h2>
        <History list={all} reload={history.refetch} />
      </>
    );
  const analysis: Row[] = rows.flatMap((x) => x.analysis || []),
    topics = analysis.flatMap((x) => x.missed || []);
  const dashboard = page === "dashboard",
    days = new Set(rows.map((x) => date(x.started_at)));
  let streak = 0;
  while (days.has(date(new Date(Date.now() - streak * 86400000).toISOString())))
    streak++;
  const metrics = {
    ...credits,
    total_interviews: rows.length,
    average_score: rows.length ? avg(rows) : "—",
    best_score: rows.length
      ? Math.max(...rows.map((r) => r.overall_score))
      : "—",
    practice_streak: streak,
    interview_minutes: Math.round(
      rows.reduce(
        (a, x) => a + Date.parse(x.completed_at) - Date.parse(x.started_at),
        0,
      ) / 60000,
    ),
    recent_improvement:
      rows.length > 1
        ? latest.overall_score - rows[1].overall_score + " pts"
        : "—",
  };
  return (
    <>
      <div className="row between">
        <div>
          <h1>
            {dashboard
              ? "Welcome back, " + (u.full_name?.split(" ")[0] || "there") + "!"
              : "Performance analytics"}
          </h1>
          <p>Ready to improve your interview skills?</p>
        </div>
        <a className="btn" href={interview(active?.id || "setup")}>
          <Plus />
          {active ? "Continue active interview" : "Start new interview"}
        </a>
      </div>
      <div className="row">
        <a className="btn" href="/dashboard/resumes">
          <Upload />
          Upload resume
        </a>
        {latest && <a href={report(latest.id)}>View latest report →</a>}
        <a href="/dashboard/history">Interview history</a>
      </div>
      <Stats data={metrics} />
      <article><h3>Weekly practice scores</h3><PracticeWeek rows={rows} />
        {rows.length > 0 && <small>Milestone earned · {rows.length >= 4 ? "Four sessions completed" : "First interview completed"}</small>}
      </article>
      {!latest ? (
        <article className="center">
          <h2>Your first practice session awaits</h2>
          <p>
            {all.some((x) => x.status === "pending")
              ? "Report pending. Your answers are saved."
              : "Choose a role to begin. You can use your voice or type answers."}
          </p>
          <a href={interview(active?.id || "setup")} className="btn">
            Practice now <ArrowRight />
          </a>
        </article>
      ) : (
        <>
          <div className="charts">
            <article>
              <h3>Score and communication trend</h3>
              <ResponsiveContainer width="100%" height={265}>
                <LineChart
                  data={[...rows].reverse().map((x) => ({
                    day: date(x.started_at),
                    Score: x.overall_score,
                    Clarity: x.communication_score,
                    Technical: x.technical_score,
                  }))}
                >
                  <XAxis dataKey="day" fontSize={10} />
                  <YAxis domain={[0, 100]} width={32} />
                  <Tooltip />
                  <Line dataKey="Score" stroke="var(--accent)" strokeWidth={3} />
                  <Line dataKey="Clarity" stroke="#10b981" />
                  <Line dataKey="Technical" stroke="#369afb" />
                </LineChart>
              </ResponsiveContainer>
            </article>
            <article>
              <h3>Latest skill profile</h3>
              <RadarView r={latest} />
            </article>
            {!dashboard && (
              <>
                <Bars
                  data={group(analysis, "category")}
                  label="Average by question category"
                />
                <article>
                  <h3>Frequently missed topics</h3>
                  {topics.length
                    ? group(
                        topics.map((topic) => ({ topic })),
                        "topic",
                        true,
                      )
                        .sort((a, b) => b.value - a.value)
                        .slice(0, 5)
                        .map((x) => (
                          <p key={x.name}>
                            {x.name} · {x.value}
                          </p>
                        ))
                    : "No missed topics recorded."}
                </article>
                <Bars data={group(rows, "job_role")} label="Average by role" />
                <Bars
                  data={group(rows, "difficulty", true)}
                  label="Difficulty distribution"
                />
                <Bars
                  data={group(rows, "interview_type")}
                  label="Interview type performance"
                />
                <Bars
                  label="Credits spent"
                  data={(ledger.data || [])
                    .filter((x: Row) => x.amount < 0)
                    .map((x: Row) => ({
                      name: date(x.created_at),
                      value: -x.amount,
                    }))}
                />
                <Bars
                  label="Recent averages"
                  data={[7, 30].map((n) => ({
                    name: n + " days",
                    value:
                      avg(
                        rows.filter(
                          (x) =>
                            Date.now() - Date.parse(x.started_at) <
                            n * 86400000,
                        ),
                      ) || 0,
                  }))}
                />
                <article>
                  <h3>Compare your last two interviews</h3>
                  {rows.length < 2
                    ? "Complete another session to compare."
                    : rows[1].job_role !== latest.job_role
                      ? "Different job roles. Compare within a role for a clearer picture."
                      : ["overall", "technical", "communication"].map((k) => (
                          <p key={k}>
                            {title(k)} · {rows[1][k + "_score"]} →{" "}
                            {latest[k + "_score"]}
                          </p>
                        ))}
                </article>
              </>
            )}
          </div>
          <article>
            <h3>Recommended practice topics</h3>
            {Array.from(new Set(rows.flatMap((x) => x.topics)))
              .slice(0, 8)
              .join(" · ")}
          </article>
        </>
      )}
    </>
  );
}
