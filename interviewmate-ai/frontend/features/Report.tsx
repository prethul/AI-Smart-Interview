import { useState } from "react";
import { Download, Share2 } from "lucide-react";
import {
  Row,
  useData,
  action,
  band,
  date,
  title,
  interview,
} from "../lib/client";
import { Loading, Count } from "../components/ui";
import { RadarView, skills } from "./Dashboard";
export function Reviewer() {
  const q = useData("/reviewer/reports");
  return (
    <div className="stack">
      <h2>Authorized practice reports</h2>
      {!q.data ? (
        <Loading error={q.error} />
      ) : !q.data.length ? (
        <article>No reports have been shared with you.</article>
      ) : (
        q.data.map((x: Row) => (
          <a
            className="box row between"
            href={"/reviewer/reports/" + x.id}
            key={x.id}
          >
            {x.full_name} · {x.job_role} · {date(x.started_at)}{" "}
            <b>{x.overall_score}/100</b>
          </a>
        ))
      )}
    </div>
  );
}
function Share({ r, reload }: { r: Row; reload: () => void }) {
  const [link, set] = useState("");
  return (
    <article>
      <h3>Share report</h3>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const x = await action("/reports/" + r.interview_id + "/share", {
            days: Number(f.get("days")),
            reviewer_email: f.get("email"),
            include_answers: f.has("answers"),
            allow_download: f.has("pdf"),
          });
          if (x) {
            set(
              x.token
                ? location.origin + "/share/" + x.token
                : "Delivered to the reviewer portal.",
            );
            reload();
          }
        }}
      >
        <label>
          Approved reviewer email · leave blank for a public link
          <input type="email" name="email" />
        </label>
        <label>
          Access duration
          <select name="days">
            <option value="1">24 hours</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
          </select>
        </label>
        <label>
          <input name="answers" type="checkbox" />
          Include full answers and individual feedback
        </label>
        <label>
          <input name="pdf" type="checkbox" />
          Allow PDF download
        </label>
        <small>
          Anyone with a public link can see your name and summary. AI feedback
          may mention details from your answers.
        </small>
        <button>
          <Share2 />
          Share report
        </button>
        {link && <output className="select-all">{link}</output>}
      </form>
      {r.shares.map((s: Row) => (
        <details key={s.id}>
          <summary>
            {s.reviewer_id ? "Reviewer" : "Link"} ·{" "}
            {s.revoked_at ? "Revoked" : "Expires " + date(s.expires_at)} ·{" "}
            {s.logs.length} accesses
          </summary>
          {s.logs.map((l: Row, i: number) => (
            <p key={i}>
              {l.action} · {new Date(l.created_at).toLocaleString()}
            </p>
          ))}
          {!s.revoked_at && (
            <button
              onClick={async () => {
                await action("/report-shares/" + s.id, undefined, "DELETE");
                set("");
                reload();
              }}
            >
              Revoke
            </button>
          )}
        </details>
      ))}
    </article>
  );
}
export function Report({ path }: { path: string }) {
  const [root, second, third] = path.split("/"),
    owner = root === "dashboard",
    reviewer = root === "reviewer",
    url = owner
      ? "/reports/" + third
      : reviewer
        ? "/" + path
        : "/shared/" + second;
  const q = useData(url),
    r = q.data,
    h = useData(owner ? "/interviews/history" : "");
  if (!r) return <Loading error={q.error} />;
  const prev = h.data?.find(
    (x: Row) =>
      x.job_role === r.job_role &&
      x.started_at < r.started_at &&
      x.status === "completed",
  );
  return (
    <div className="stack">
      <div className="report-heading row between">
        <div>
          <h2>{r.job_role}</h2>
          <small>
            {r.full_name} · {date(r.started_at)} · {r.language} · {r.difficulty}{" "}
            · {r.duration}s
          </small>
        </div>
        {(owner || r.allow_download) && (
          <button
            className="btn"
            onClick={() =>
              action(
                url + (owner ? "/download" : "?download=true"),
                undefined,
                "GET",
              )
            }
          >
            <Download />
            Download PDF report
          </button>
        )}
      </div>
      <div className="charts">
        <article className="center">
          <div aria-hidden="true" className="completion-sprinkles">{Array.from({length:9}, (_,i)=><i key={i} style={{left:(6+i*11)+"%",animationDelay:(i%3)*90+"ms"}}/>)}</div>
          <div
            className="ring"
            style={{
              background:
                "conic-gradient(var(--accent) " +
                r.overall_score +
                "%,var(--line) 0)",
            }}
          >
            <strong>
              <Count value={r.overall_score} />
              <small>/100</small>
            </strong>
          </div>
          <h2>{band(r.overall_score)}</h2>
          {prev && (
            <b>
              Previous {prev.overall_score} ·{" "}
              {r.overall_score - prev.overall_score} pts{" "}
              {prev.overall_score > 0 &&
                "(" +
                  Math.round(
                    (100 * (r.overall_score - prev.overall_score)) /
                      prev.overall_score,
                  ) +
                  "%)"}
            </b>
          )}
          <p>{r.summary}</p>
          <small>
            AI-generated practice assessment only. This is neither a
            professional qualification nor a hiring decision.
          </small>
        </article>
        <article>
          <h3>Skill breakdown</h3>
          <RadarView r={r} />
          <ul className="report-skills">
            {skills.map((k) => (
              <li key={k}>
                <div className="row between">
                  <span>{k === "completeness" ? "Answer structure" : title(k)}</span>
                  <b>{r[k + "_score"]}/100</b>
                </div>
                <progress aria-label={title(k)} value={r[k + "_score"]} max={100} />
              </li>
            ))}
          </ul>
        </article>
        {["strengths", "improvements"].map((k) => (
          <article key={k}>
            <h3>{title(k)}</h3>
            <ul className="feedback-points">
              {r[k].map((x: string, i: number) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      {r.questions.length > 0 && (
        <article>
          <h3>
            Answer review ·{" "}
            {r.questions.filter((q: Row) => q.answer_text).length} of{" "}
            {r.questions.length} answered
          </h3>
          {r.questions.map((x: Row, i: number) => (
            <details key={i}>
              <summary>
                {i + 1}. {x.question_text} · {x.score}/100
              </summary>
              {[
                "answer_text",
                "correct_concepts",
                "missing_concepts",
                "feedback",
                "suggested_answer",
                "tips",
              ].map((k) => (
                <div key={k}>
                  <b>{title(k)}</b>
                  <p>
                    {Array.isArray(x[k]) ? x[k].join(", ") : x[k] || "Skipped"}
                  </p>
                </div>
              ))}
            </details>
          ))}
        </article>
      )}
      <article>
        <h3>Seven-day improvement plan</h3>
        {r.topics[0] && <p>Next practice focus · <strong>{r.topics[0]}</strong></p>}
        <b>{r.topics.join(" · ")}</b>
        {r.learning_plan.map((x: string, i: number) => (
          <p key={i}>
            Day {i + 1} · {x}
          </p>
        ))}
      </article>
      {owner && (
        <>
          <Share r={r} reload={q.refetch} />
          <div className="row">
            <a className="btn" href={interview("setup")}>
              Practice again
            </a>
            <a href="/dashboard/history">View interview history</a>
            <a href="/dashboard">Return to dashboard</a>
          </div>
        </>
      )}
      {reviewer && (
        <form
          className="box stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            if (
              await action(url + "/notes", {
                note: new FormData(form).get("note"),
              })
            ) {
              form.reset();
              q.refetch();
            }
          }}
        >
          <label>
            Private reviewer note
            <textarea name="note" required />
          </label>
          <button>Save note</button>
          {r.notes.map((x: Row, i: number) => (
            <p key={i}>{x.note}</p>
          ))}
        </form>
      )}
    </div>
  );
}
