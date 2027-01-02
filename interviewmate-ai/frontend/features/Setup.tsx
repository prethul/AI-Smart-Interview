import { useState } from "react";
import {
  Upload,
  FileText,
  Briefcase,
  ClipboardList,
  Files,
} from "lucide-react";
import {
  Row,
  action,
  useData,
  error,
  levels,
  languages,
  roles,
  title,
} from "../lib/client";
import { api, headers, base, navigate } from "../lib/api";
import { Picker, Loading } from "../components/ui";
export function Resumes({ choose }: { choose?: (r: Row) => void }) {
  const list = useData("/resumes"),
    [progress, set] = useState(0),
    [text, type] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const validText = /\p{L}/u.test(text);
  async function upload(f?: File) {
    if (busy || (!f && !validText)) return;
    setNotice("");
    if (f && (!/\.(pdf|docx)$/i.test(f.name) || f.size > 2097152))
      return error(Error("Choose a PDF or DOCX up to 2 MB."));
    const form = new FormData();
    if (f) form.append("file", f);
    else form.append("text", text.trim());
    setBusy(true);
    const req = new XMLHttpRequest();
    req.open("POST", base + "/resumes");
    req.timeout = 45000;
    req.responseType = "json";
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) set((100 * e.loaded) / e.total);
    };
    req.onloadend = () => {
      set(0);
      setBusy(false);
    };
    req.onerror = req.ontimeout = () =>
      error(
        Error(
          "Could not reach the server. Check your connection and try again.",
        ),
      );
    req.onload = () => {
      if (req.status !== 200 || !req.response?.id)
        return error(
          Error(
            typeof req.response?.detail === "string"
              ? req.response.detail
              : "Could not save this resume. Please try again.",
          ),
        );
      list.refetch();
      if (!f) type("");
      setNotice(f ? "Resume uploaded." : "Manual entry saved.");
      choose?.(req.response);
    };
    try {
      req.setRequestHeader("Authorization", (await headers()).Authorization);
      req.send(form);
    } catch {
      setBusy(false);
      error(
        Error("Unable to start the upload. Check your sign-in and try again."),
      );
    }
  }
  return (
    <div className="stack">
      <h2>Resume library</h2>
      <div
        className="box stack"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) upload(e.dataTransfer.files[0]);
        }}
      >
        <Upload />
        <label>
          Drop or choose a PDF or DOCX up to 2 MB
          <input
            disabled={busy}
            type="file"
            accept=".pdf,.docx"
            onChange={(e) => {
              if (e.target.files?.length) upload(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
        {progress > 0 && <progress value={progress} max={100} />}
        <label>
          Or enter professional information
          <textarea
            value={text}
            disabled={busy}
            maxLength={4500}
            onChange={(e) => {
              type(e.target.value);
              setNotice("");
            }}
            placeholder="Enter a skill like Python, or describe your experience and projects"
          />
        </label>
        <small role="status">
          {notice ||
            (text && !validText
              ? "Include at least one letter."
              : "One skill is enough. Leave out personal contact details.")}
        </small>
        <button
          className="btn"
          disabled={busy || !validText}
          onClick={() => upload()}
        >
          {busy ? "Saving…" : "Save manual entry"}
        </button>
      </div>
      {list.isLoading || list.error ? (
        <Loading error={list.error} />
      ) : (
        list.data?.map((r: Row) => (
          <article key={r.id}>
            <details>
              <summary>
                {r.file_name.replace(/(\.(?:pdf|docx))(?:\1)+$/i, "$1")}
              </summary>
              <p className="whitespace-pre-wrap">{r.sanitized_text}</p>
            </details>
            <div className="row">
              {choose && (
                <button className="btn" onClick={() => choose(r)}>
                  Use this resume
                </button>
              )}
              <button
                onClick={async () => {
                  if (
                    confirm("Delete this resume?") &&
                    (await action("/resumes/" + r.id, undefined, "DELETE"))
                  )
                    list.refetch();
                }}
              >
                Remove
              </button>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
const sources = [
  "Resume",
  "Job role",
  "Job description",
  "Resume + job description",
];
export function Setup({ u }: { u: Row }) {
  const [step, go] = useState(0),
    [source, pick] = useState(1),
    [resume, select] = useState<Row>(),
    [description, write] = useState(""),
    [reading, setReading] = useState(false),
    [consent, agree] = useState(false);
  const [data, set] = useState<Row>({
    job_role: u.target_job_role || roles[0],
    experience_level: u.experience_level,
    interview_type: u.categories.includes("Mixed") ? "Mixed" : u.categories[0],
    difficulty: "Mixed",
    language: u.preferred_language,
    personality: "Friendly",
  });
  const field = (k: string, values: string[]) => (
    <Picker
      label={title(k)}
      values={values}
      value={data[k]}
      onChange={(v) => set({ ...data, [k]: v })}
    />
  );
  const needsResume = [0, 3].includes(source),
    needsJD = source >= 2,
    cost = u.interview_cost,
    balance = u.wallet.available;
  const steps = [
    "Choose your source",
    "Professional context",
    "Target role",
    "Interview type",
    "Difficulty",
    "Language",
    "Interviewer style",
    "Review your interview",
  ];
  function next() {
    if (step < 7) return go(step === 0 && source === 1 ? 2 : step + 1);
    sessionStorage.setup = JSON.stringify({
      ...data,
      request_id: crypto.randomUUID(),
      context: [
        needsResume ? resume?.sanitized_text : "",
        needsJD ? description : "",
      ]
        .join("\n")
        .trim()
        .slice(0, 6000),
      resume_id: needsResume ? resume?.id : null,
      live_voice: Boolean(u.live_available),
      consent,
      provider: u.ai_provider,
    });
    navigate("/dashboard/interview/device-check");
  }
  return (
    <div className="stack narrow">
      <div className="row between">
        <b>Step {step + 1} of 8</b>
        <small>{balance} credits available</small>
      </div>
      <progress max={8} value={step + 1} />
      <h2>{steps[step]}</h2>
      {step === 0 ? (
        sources.map((x, i) => {
          const I = [FileText, Briefcase, ClipboardList, Files][i];
          return (
            <button
              aria-pressed={source === i}
              className={source === i ? "selected" : ""}
              key={x}
              onClick={() => pick(i)}
            >
              <I />
              {x}
            </button>
          );
        })
      ) : step === 1 ? (
        <>
          {needsResume &&
            (!resume ? (
              <Resumes choose={select} />
            ) : (
              <>
                <label>
                  Review extracted details and remove any identifiers
                  <textarea
                    className="min-h-60"
                    value={resume.sanitized_text}
                    onChange={(e) =>
                      select({ ...resume, sanitized_text: e.target.value })
                    }
                  />
                </label>
                <button onClick={() => select(undefined)}>
                  Replace resume
                </button>
              </>
            ))}
          {needsJD && (
            <div className="stack">
            <label>Upload job description (PDF or DOCX, up to 2 MB)
              <input type="file" accept=".pdf,.docx" disabled={reading} onChange={async e => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (!file) return;
                if (file.size > 2097152) return error(Error("Choose a file up to 2 MB."));
                const form = new FormData();
                form.append("file", file);
                setReading(true);
                try { const result = await api("/job-description", "POST", form); write(result.text); }
                catch (err) {error(err);}
                finally {setReading(false);}
              }}/>
            </label>
            <label>
              Job description
              <textarea
                maxLength={1500}
                value={description}
                disabled={reading}
                onChange={(e) => write(e.target.value)}
              />
            </label></div>
          )}
        </>
      ) : step === 2 ? (
        <>
          <label>
            Search roles or enter your own
            <input
              list="roles"
              maxLength={100}
              value={data.job_role}
              onChange={(e) => set({ ...data, job_role: e.target.value })}
            />
          </label>
          <datalist id="roles">
            {roles.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </datalist>
          {field("experience_level", levels)}
        </>
      ) : step === 3 ? (
        field("interview_type", u.categories)
      ) : step === 4 ? (
        field("difficulty", ["Easy", "Medium", "Hard", "Mixed"])
      ) : step === 5 ? (
        field("language", languages)
      ) : step === 6 ? (
        field("personality", [
          "Friendly",
          "Professional",
          "Strict",
          "Technical Expert",
        ])
      ) : (
        <article className="stack">
          {Object.entries({
            ...data,
            duration: u.interview_duration_seconds + "s",
            questions: u.question_count,
            remaining_credits: balance - cost,
          }).map(([k, v]) => (
            <div className="row between" key={k}>
              {title(k)}
              <strong>{String(v)}</strong>
            </div>
          ))}
          <label>
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => agree(e.target.checked)}
            />
            {u.ai_provider === "demo" ? (
              "I understand this demo uses sample feedback. I have removed private details."
            ) : (
              <>
                {u.live_available && "Live voice sends microphone audio directly to Google Gemini. We save question and answer transcripts for your private report. Camera preview stays on this device. "}
                I consent to sending my professional context and answer
                transcripts to{" "}
                {u.ai_provider === "openai" ? "OpenAI" : "Google Gemini"} for
                questions and scoring.{" "}
                {u.ai_provider === "gemini" &&
                  "Free-tier data may be used to improve products."}{" "}
                I have removed private details.
              </>
            )}
          </label>
        </article>
      )}
      {balance < cost && (
        <p>You have used all your available interview credits.</p>
      )}
      <div className="row between">
        {step > 0 && (
          <button onClick={() => go(step === 2 && source === 1 ? 0 : step - 1)}>
            Back
          </button>
        )}
        <button
          className="btn"
          disabled={
            (step === 1 &&
              ((needsResume && !resume?.sanitized_text.trim()) ||
                (needsJD && (reading || !description.trim())))) ||
            (step === 2 && !data.job_role.trim()) ||
            (step === 7 && (!consent || balance < cost))
          }
          onClick={next}
        >
          {step === 7 ? "Start Interview — " + cost + " Credits" : "Continue"}
        </button>
      </div>
    </div>
  );
}
