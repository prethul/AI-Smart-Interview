import { useEffect, useRef, useState } from "react";
import type { InteractionWebRTCConnection } from "@google/genai";
import { Piku } from "../components/Piku";
import { api } from "../lib/api";
import type { Row } from "../lib/client";

export function CameraPreview() {
  const [enabled, setEnabled] = useState(false),
    [message, setMessage] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!enabled) return;
    let mounted = true,
      stream: MediaStream | undefined;
    async function open() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
        if (mounted && video.current) video.current.srcObject = stream;
        else stream.getTracks().forEach((t) => t.stop());
      } catch {
        if (mounted) {
          setEnabled(false);
          setMessage("Camera unavailable. You can continue without it.");
        }
      }
    }
    void open();
    return () => {
      mounted = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [enabled]);
  return (
    <div>
      <button
        aria-pressed={enabled}
        onClick={() => {
          setMessage("");
          setEnabled(!enabled);
        }}
      >
        {enabled ? "Hide camera" : "Preview camera"}
      </button>
      {enabled && (
        <video
          ref={video}
          muted
          autoPlay
          playsInline
          className="studio-camera"
          aria-label="Private camera preview"
        />
      )}
      {message && <small>{message}</small>}
    </div>
  );
}

export function LiveRoom({
  row,
  seconds,
  onUpdate,
}: {
  row: Row;
  seconds: number;
  onUpdate: () => unknown;
}) {
  const path = "/interviews/" + row.id;
  const [state, status] = useState("Idle"),
    [working, busy] = useState(false),
    [connected, connect] = useState(false),
    [muted, mute] = useState(false),
    [captions, caption] = useState(true),
    [notice, say] = useState(""),
    [typed, type] = useState(""),
    [question, ask] = useState(""),
    [partial, hear] = useState(""),
    [remote, setRemote] = useState<MediaStream | null>(null),
    [turns, show] = useState<Row[]>(row.turns || []);
  const audio = useRef<HTMLAudioElement>(null),
    mic = useRef<MediaStream | null>(null),
    connection = useRef<InteractionWebRTCConnection | null>(null),
    generation = useRef(0),
    awaitingAnswer = useRef(false),
    saved = useRef(turns.length),
    lastQuestion = useRef(""),
    pending = useRef<{
      number: number;
      question: string;
      answer: string;
    } | null>(null);
  function close() {
    generation.current++;
    awaitingAnswer.current = false;
    connection.current?.detach();
    connection.current = null;
    mic.current?.getTracks().forEach((t) => t.stop());
    mic.current = null;
  }
  useEffect(() => {
    function offline() {
      close();
      busy(false);
      connect(false);
      setRemote(null);
      status("Connection interrupted");
      say("You are offline. Reconnect after your network returns.");
    }
    window.addEventListener("offline", offline);
    return () => { window.removeEventListener("offline", offline); close(); };
  }, []);
  async function flush() {
    const turn = pending.current;
    if (!turn) return;
    await api(path + "/live-turn", "POST", turn);
    if (pending.current !== turn) return;
    saved.current = turn.number;
    pending.current = null;
    show((previous) => [
      ...previous,
      { question_text: turn.question, answer_text: turn.answer },
    ]);
  }
  async function start() {
    if (working || connected) return;
    busy(true);
    say("");
    status("Connecting");
    const key = ++generation.current;
    try {
      await flush();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: false,
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (key !== generation.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mic.current = stream;
      const { GoogleGenAI, InteractionWebRTCTransport } =
        await import("@google/genai");
      const grant = await api(path + "/live-token", "POST");
      if (key !== generation.current) return;
      const ai = new GoogleGenAI({
        apiKey: grant.authToken,
        apiVersion: "v1beta",
      });
      const transport = new InteractionWebRTCTransport({
        mediaStream: stream,
        audioElement: audio.current!,
      });
      const session = await ai.interactions.connect(grant.interactionId, {
        transport,
        api_version: "v1beta",
      });
      if (key !== generation.current) {
        session.detach();
        return;
      }
      connection.current = session;
      connect(true);
      busy(false);
      mute(false);
      status("Greeting");
      await session.send(
        grant.resume
          ? "Please repeat the current question."
          : "Please introduce yourself and ask the first question.",
      );
      const transcripts = new Map<string, { source: string; text: string }>();
      for await (const event of session.receive()) {
        if (key !== generation.current) break;
        if (
          event.event_type === "error" ||
          event.event_type === "interaction.requires_reconnection"
        )
          throw Error(
            "Connection interrupted. Reconnect to the same interview.",
          );
        if (event.event_type === "output.interrupted") {
          status("Listening");
          hear("");
          continue;
        }
        if ("transcript_id" in event && !event.transcript_id) continue;
        if (
          event.event_type === "output.transcript.start" &&
          event.transcript_id
        ) {
          transcripts.set(event.transcript_id, {
            source: event.source || "model",
            text: "",
          });
          status(event.source === "user" ? "Listening" : "Speaking");
        } else if (
          event.event_type === "output.transcript.delta" &&
          event.transcript_id
        ) {
          const entry = transcripts.get(event.transcript_id);
          if (!entry) continue;
          if (event.transcription_type !== "interim")
            entry.text += event.text || "";
          hear(entry.text || event.text || "");
        } else if (
          event.event_type === "output.transcript.stop" &&
          event.transcript_id
        ) {
          const entry = transcripts.get(event.transcript_id);
          transcripts.delete(event.transcript_id);
          if (!entry?.text.trim()) continue;
          if (entry.source === "model") {
            lastQuestion.current = entry.text.trim().slice(0, 2400);
            ask(lastQuestion.current);
            awaitingAnswer.current = true;
            status("Listening");
          } else if (
            awaitingAnswer.current &&
            saved.current < row.question_count
          ) {
            awaitingAnswer.current = false;
            pending.current = {
              number: saved.current + 1,
              question: lastQuestion.current,
              answer: entry.text.trim().slice(0, 6000),
            };
            await flush();
            status("Thinking");
            if (saved.current >= row.question_count) {
              await finish();
              return;
            }
          }
          hear("");
        }
      }
      if (key === generation.current)
        throw Error("Call ended. Reconnect or finish with your saved answers.");
    } catch (e) {
      if (key === generation.current) {
        close();
        busy(false);
        setRemote(null);
        connect(false);
        status("Connection interrupted");
        say(e instanceof Error ? e.message : "Unable to connect. Try again.");
      }
    }
  }
  async function finish() {
    busy(true);
    try {
      await flush();
      await connection.current?.complete().catch(() => {});
      close();
      connect(false);
      setRemote(null);
      await api(path + "/complete", "POST");
      status("Interview completed");
      onUpdate();
    } catch {
      say("Could not finish saving. Please retry.");
    } finally {
      busy(false);
    }
  }
  return (
    <div className="stack">
      <div className="row between">
        <h1>{row.job_role}</h1>
        <b>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}{" "}
          remaining
        </b>
      </div>
      <audio
        ref={audio}
        autoPlay
        onPlaying={() =>
          setRemote(audio.current?.srcObject as MediaStream | null)
        }
        onEmptied={() => setRemote(null)}
      />
      <div className="room">
        <article>
          <Piku state={state} audio={remote} />
          <p role="status">
            {notice ||
              (connected
                ? "Gemini Live connected"
                : "Enable your microphone to talk with Piku.")}
          </p>
          {connected && (
            <progress
              aria-label="Interview progress"
              value={turns.length}
              max={row.question_count}
            />
          )}
        </article>
        <article className="stack">
          <small>
            {row.interview_type} · {row.language}
          </small>
          <h2>{question || "Your conversation"}</h2>
          <small>
            {turns.length} of {row.question_count} answers saved
          </small>
          {captions && (
            <div className="transcript-feed">
              {turns.map((t, i) => (
                <p key={i}>
                  <strong>{t.question_text}</strong>
                  <br />
                  {t.answer_text}
                </p>
              ))}
              <p aria-live="polite">{partial}</p>
            </div>
          )}
        </article>
      </div>
      <div className="bar row controls">
        {!connected ? (
          <button className="btn" disabled={working} onClick={start}>
            {state === "Connection interrupted"
              ? "Reconnect"
              : "Connect microphone"}
          </button>
        ) : (
          <>
            <button
              onClick={() => {
                connection.current?.transport.setAudioEnabled(muted);
                mute(!muted);
              }}
            >
              {muted ? "Unmute" : "Mute"}
            </button>
            <button
              onClick={() =>
                void connection.current
                  ?.send("Please repeat the question.")
                  .catch(() => say("Reconnect to repeat."))
              }
            >
              Repeat question
            </button>
          </>
        )}
        {connected && (
          <form
            className="row"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!typed.trim() || !awaitingAnswer.current || pending.current)
                return;
              awaitingAnswer.current = false;
              const answer = typed.trim();
              try {
                pending.current = {
                  number: saved.current + 1,
                  question: lastQuestion.current,
                  answer,
                };
                await flush();
                type("");
                if (saved.current >= row.question_count) {
                  await finish();
                  return;
                }
                await connection.current?.send(answer);
                status("Thinking");
              } catch {
                close();
                connect(false);
                setRemote(null);
                status("Connection interrupted");
                say(
                  "Connection interrupted while sending. Reconnect to continue.",
                );
              }
            }}
          >
            <input
              aria-label="Type a live answer"
              maxLength={1800}
              placeholder="Or type your answer"
              value={typed}
              onChange={(e) => type(e.target.value)}
            />
            <button disabled={!typed.trim() || state !== "Listening"}>
              Send
            </button>
          </form>
        )}
        <button aria-pressed={captions} onClick={() => caption(!captions)}>
          Captions
        </button>
        <CameraPreview />
        {!connected && state === "Connection interrupted" && (
          <button
            disabled={working}
            onClick={async () => {
              try {
                await api(path + "/cancel", "POST");
                onUpdate();
              } catch {
                say("Could not release the room. Try again.");
              }
            }}
          >
            Leave without a report
          </button>
        )}
        <button disabled={working} onClick={finish}>
          End interview
        </button>
      </div>
    </div>
  );
}
