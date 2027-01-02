import { useState, useEffect, useRef, useEffectEvent } from "react";
import { Mic, Volume2, Square, Camera } from "lucide-react";
import { LiveRoom, CameraPreview } from "./LiveRoom";
import { Piku } from "../components/Piku";
import { Brand, preferredVoice, useVoice, voiceKey } from "../components/voice";
import { Loading, Modal } from "../components/ui";
import { Row, action, error, interview, report, useData } from "../lib/client";
import { api, base, headers, demo, navigate } from "../lib/api";
function Online() {
  const [online, set] = useState(true);
  useEffect(() => {
    const update = () => set(navigator.onLine);
    update();
    window.addEventListener("offline", update);
    window.addEventListener("online", update);
    return () => {
      window.removeEventListener("offline", update);
      window.removeEventListener("online", update);
    };
  }, []);
  return (
    <small className="row">
      <span
        className="dot"
        style={{ background: online ? "#10b981" : "orange" }}
      />
      {online ? "Online" : "Offline · reconnect to save"}
    </small>
  );
}
export function Device({ u }: { u: Row }) {
  const [data, set] = useState<Row>(),
    [voices, load] = useState<SpeechSynthesisVoice[]>([]),
    [voicePreference, setVoicePreference] = useState(""),
    [busy, wait] = useState(false),
    [cam, toggle] = useState(false);
  const [sample, setSample] = useState("");
  const video = useRef<HTMLVideoElement>(null),
    v = useVoice(setSample, data?.language);
  useEffect(() => {
    set(JSON.parse(sessionStorage.setup || "{}"));
    setVoicePreference(localStorage.voice || "");
    const update = () => {
      const available = window.speechSynthesis?.getVoices() || [];
      load(
        Array.from(
          new Map(available.map((voice) => [voiceKey(voice), voice])).values(),
        ),
      );
    };
    update();
    window.speechSynthesis?.addEventListener("voiceschanged", update);
    return () =>
      window.speechSynthesis?.removeEventListener("voiceschanged", update);
  }, []);
  useEffect(() => {
    if (!cam) return;
    let live = true,
      s: MediaStream | undefined;
    navigator.mediaDevices
      ?.getUserMedia({ video: true })
      .then((stream) => {
        if (live && video.current) {
          s = stream;
          video.current.srcObject = s;
        } else stream.getTracks().forEach((t) => t.stop());
      })
      .catch(() => {
        toggle(false);
        error(Error("Camera unavailable"));
      });
    return () => {
      live = false;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, [cam]);
  if (!data) return <Loading />;
  if (!data.request_id)
    return (
      <a className="btn" href={interview("setup")}>
        Set up an interview
      </a>
    );
  async function start() {
    wait(true);
    v.stop();
    toggle(false);
    const r = await action("/interviews", data);
    if (r) {
      sessionStorage.removeItem("setup");
      sessionStorage.current = r.id;
      location.assign(interview("waiting"));
    } else wait(false);
  }
  const selectedVoice = preferredVoice(voices, voicePreference);
  return (
    <article className="stack narrow">
      <Online />
      <h2>Device check</h2>
      <strong>
        {data.job_role} · {data.language}
      </strong>
      <p role="status">{v.guidance}</p>
      {v.canInstall && (
        <button onClick={v.install}>Install on-device speech</button>
      )}
      <small>
        Text answers are always available. Sample speech is not saved to your
        interview.
      </small>
      <label>
        Playback voice
        <select
          value={selectedVoice ? voiceKey(selectedVoice) : ""}
          onChange={(e) => {
            localStorage.voice = e.target.value;
            setVoicePreference(e.target.value);
          }}
        >
          <option value="">Language default</option>
          {voices.map((x) => (
            <option key={voiceKey(x)} value={voiceKey(x)}>
              {x.name} · {x.lang}
            </option>
          ))}
        </select>
      </label>
      <label>
        Speech speed
        <input
          type="range"
          min=".6"
          max="1.6"
          step=".1"
          defaultValue={localStorage.speed || 1}
          onChange={(e) => (localStorage.speed = e.target.value)}
        />
      </label>
      <progress max={1} value={v.level} />
      <div className="row">
        <button
          onClick={() =>
            v.state === "Listening" ? v.stop() : v.listen("", true)
          }
        >
          <Mic />
          {v.state === "Listening" ? "Stop" : "Test mic"}
        </button>
        <button
          disabled={
            v.state === "Listening" ||
            v.pack === "checking" ||
            v.pack === "downloading"
          }
          onClick={() => {
            setSample("");
            void v.listen();
          }}
        >
          Test transcription
        </button>
        <button
          onClick={() =>
            v.speak(
              data.language === "Bangla"
                ? "আপনি কি প্রস্তুত?"
                : "Are you ready for your interview?",
            )
          }
        >
          <Volume2 />
          Test speaker
        </button>
        <button onClick={() => toggle(!cam)}>
          <Camera />
          {cam ? "Disable" : "Preview"} camera
        </button>
      </div>
      {sample && <output>Sample transcript · {sample}</output>}
      {cam && <video autoPlay muted playsInline ref={video} />}
      <small>{v.error} Camera stays on this device. Testing is free.</small>
      <Modal
        heading={"This interview will cost " + u.interview_cost + " credits."}
        label="Continue to interview"
      >
        <p>
          Current balance {u.wallet.available}
          <br />
          Interview cost {u.interview_cost}
          <br />
          Remaining balance {u.wallet.available - u.interview_cost}
        </p>
        <button className="btn" disabled={busy} onClick={start}>
          Confirm & Start
        </button>
      </Modal>
    </article>
  );
}
export function Room({ id }: { id: string }) {
  const [current, set] = useState(id === "waiting" ? "" : id);
  useEffect(() => {
    if (id === "waiting" && sessionStorage.current) {
      set(sessionStorage.current);
      history.replaceState(null, "", interview(sessionStorage.current));
    }
  }, [id]);
  return current ? (
    <Session id={current} />
  ) : (
    <a href="/dashboard">Return to dashboard</a>
  );
}
function clock(s: number) {
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
function Session({ id }: { id: string }) {
  const path = "/interviews/" + id;
  const query = useData(path, 4000),
    r = query.data as Row | undefined,
    q = r?.question;
  const [text, write] = useState(""),
    [busy, wait] = useState(false),
    [time, update] = useState(0),
    [saved, mark] = useState(""),
    [captions, showCaptions] = useState(true),
    dirty = useRef(false);
  function change(s: string) {
    dirty.current = true;
    write(s);
    mark("Saving…");
  }
  const v = useVoice(change, r?.language);
  const timestamp = r?.server_time,
    status = r?.status,
    questionId = q?.id,
    refetch = query.refetch;
  useEffect(() => {
    if (!timestamp) return;
    const start = Date.now(),
      server = Date.parse(timestamp);
    update(server);
    const t = setInterval(() => update(server + Date.now() - start), 250);
    return () => clearInterval(t);
  }, [timestamp]);
  useEffect(() => {
    if (status === "ready") {
      api(path + "/start", "POST")
        .then(() => refetch())
        .catch(error);
    }
    if (status === "completed") location.replace(report(id));
    if (!["waiting", "pending", "preparing"].includes(status)) return;
    const abort = new AbortController();
    async function subscribe() {
      const reader = (
        await fetch(base + path + "/events", {
          headers: await headers(),
          signal: abort.signal,
        })
      ).body?.getReader();
      if (!reader) return;
      while (!abort.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        if (
          value &&
          !new TextDecoder().decode(value).includes('"' + status + '"')
        )
          refetch();
      }
    }
    subscribe().catch(() => {});
    return () => abort.abort();
  }, [status, path, id, refetch]);
  const beginQuestion = useEffectEvent(() => {
    dirty.current = false;
    write(q?.answer_text || "");
    mark("");
    if (q)
      v.speak(
        (r?.current_number === 1
          ? r.language === "Bangla"
            ? "স্বাগতম। "
            : "Welcome. "
          : "") + q.question_text,
      );
  });
  const silence = useEffectEvent(() => v.stop());
  useEffect(() => {
    beginQuestion();
    return () => silence();
  }, [questionId]);
  useEffect(() => {
    if (!questionId || busy || !dirty.current) return;
    let live = true;
    const save = async () => {
      try {
        await api(path + "/answer", "POST", {
          question_id: questionId,
          answer_text: text,
          draft: true,
        });
        if (live) {
          mark("Draft saved");
          dirty.current = false;
        }
      } catch {
        if (live) mark("Connection interrupted. Retrying…");
      }
    };
    const t = setTimeout(save, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [text, questionId, busy, timestamp, path]);
  if (!r) return <Loading error={query.error} />;
  const left = (end: string) =>
    Math.max(
      0,
      Math.ceil((Date.parse(end) - (time || Date.parse(r.server_time))) / 1000),
    );
  async function send(skip = false, end = false) {
    if (busy) return;
    wait(true);
    v.stop();
    try {
      if (q)
        await api(path + "/answer", "POST", {
          question_id: q.id,
          answer_text: text,
          skipped: skip,
          draft: end,
        });
      if (end) await api(path + "/complete", "POST");
      await query.refetch();
    } catch (e) {
      error(e);
    } finally {
      wait(false);
    }
  }
  async function cancel() {
    if (await action(path + "/cancel")) navigate("/dashboard");
  }
  if (r.live_voice && r.status === "active") return <LiveRoom row={r} seconds={left(r.expires_at)} onUpdate={query.refetch} />;
  if (!q)
    return (
      <div className="narrow stack center">
        <Brand />
        <Piku state={r.status === "completed" ? "Interview completed" : "Thinking"} />
        <h2>
          {
            {
              waiting: r.quota_wait
                ? "Waiting for AI quota"
                : "All interview rooms are currently busy.",
              preparing: "Preparing your questions…",
              pending: "Report pending",
              failed: "We couldn’t finish this session.",
              cancelled: "Session closed",
              ready: "Starting interview…",
              completed: "Report ready",
            }[r.status as string]
          }
        </h2>
        {r.position && (
          <p>
            Your position in the queue: {r.position}. Your interview will begin
            when a room and provider quota are available.
          </p>
        )}
        {r.status === "pending" && (
          <p>
            Your saved answers are queued for evaluation. When quota is limited,
            your report may take longer. Check history at any time.
          </p>
        )}
        {r.status === "failed" && (
          <p>
            Generation or evaluation failed. Reserved credits have been released
            or your charge refunded.
          </p>
        )}
        {["waiting", "preparing"].includes(r.status) && (
          <button onClick={cancel}>Cancel waiting</button>
        )}
        <a href="/dashboard">Return to dashboard</a>
      </div>
    );
  const listening = v.state === "Listening",
    seconds = Math.min(r.answer_time, left(r.answer_end));
  return (
    <div className="stack">
      <div className="row between">
        <Brand />
        <strong>
          {r.job_role} · {r.difficulty}
        </strong>
        <Online />
        <b>{clock(left(r.expires_at))}</b>
        <button
          onClick={() => {
            if (
              confirm(
                "End now and evaluate saved answers? Credits are charged when your report is ready.",
              )
            )
              send(false, true);
          }}
        >
          End interview
        </button>
      </div>
      {demo && <small>Local demo · Fixture assessment</small>}
      <div className="room">
        <article className="center">
          <Piku state={busy ? "Thinking" : v.state} />
          <progress aria-label="Microphone level" value={v.level} max={1} />
          <b>
            {busy
              ? "Saving…"
              : v.state === "Idle"
                ? "Ready for your answer"
                : v.state}
          </b>

          <button onClick={() => v.speak(q.question_text)}>
            <Volume2 />
            Repeat question
          </button>
        </article>
        <article className="stack">
          <div className="row between">
            <strong>
              Question {r.current_number} of {r.question_count}
            </strong>
            <b>{seconds}s</b>
          </div>
          <progress max={r.question_count} value={r.current_number} />
          {captions && <h2>{q.question_text}</h2>}
          <label>
            Live transcript
            <textarea
              className="min-h-52"
              disabled={busy || !seconds}
              value={text}
              maxLength={1800}
              onChange={(e) => {
                if (listening) v.stop();
                change(e.target.value);
              }}
              placeholder="Start speaking or type your answer…"
            />
          </label>
          <small role="status">
            {v.error || saved || "Edit before submitting. Answers autosave."}
          </small>
          {v.canInstall && (
            <button onClick={v.install}>Install on-device speech</button>
          )}
        </article>
      </div>
      <div className="row controls bar">
        <button
          className="mic"
          aria-label={listening ? "Stop microphone" : "Start answer"}
          disabled={busy || !seconds}
          onClick={() => {
            if (listening) v.stop();
            else {
              change(text);
              v.listen(text);
            }
          }}
        >
          {listening ? <Square /> : <Mic />}
        </button>
        <button aria-pressed={captions} onClick={() => showCaptions(!captions)}>Question captions</button>
        <CameraPreview />
        <button disabled={busy} onClick={() => send(true)}>
          Skip
        </button>
        <button
          className="btn"
          disabled={busy || !text.trim()}
          onClick={() => send()}
        >
          Submit answer
        </button>
      </div>
    </div>
  );
}
