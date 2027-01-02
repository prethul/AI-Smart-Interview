"use client";
import { useEffect, useRef, useState } from "react";
import { AudioLines } from "lucide-react";
import { api, auth, demo } from "../lib/api";

export function voiceKey(voice: SpeechSynthesisVoice) {
  return JSON.stringify([
    voice.voiceURI,
    voice.name,
    voice.lang,
    voice.localService,
  ]);
}

export function preferredVoice(
  voices: SpeechSynthesisVoice[],
  preference: string,
) {
  return (
    voices.find((voice) => voiceKey(voice) === preference) ??
    voices.find((voice) => voice.name === preference)
  );
}

export function Brand() {
  return (
    <a className="brand" href="/">
      <i>
        <AudioLines size={26} />
      </i>
      AI Smart <b>Interviewer</b>
    </a>
  );
}
export function Theme({ preference }: { preference?: string } = {}) {
  const [theme, setTheme] = useState("sage");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const value =
      preference || document.documentElement.dataset.theme || "sage";
    document.documentElement.dataset.theme = value;
    setTheme(value);
    try {
      localStorage.theme = value;
    } catch {}
  }, [preference]);
  async function choose(value: string) {
    document.documentElement.dataset.theme = value;
    setTheme(value);
    try {
      localStorage.theme = value;
    } catch {}
    setMessage("");
    try {
      if (
        !demo &&
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
        (await auth().auth.getSession()).data.session
      )
        await api("/me", "PATCH", { theme: value });
    } catch {
      setMessage("Theme saved on this device. Account sync unavailable.");
    }
  }
  return (
    <span className="theme-picker">
      <select
        aria-label="Studio theme"
        value={theme}
        onChange={(e) => void choose(e.target.value)}
      >
        <option value="sage">Sage Garden</option>
        <option value="coffee">Coffee Desk</option>
        <option value="midnight">Midnight Focus</option>
      </select>
      {message && <small role="status">{message}</small>}
    </span>
  );
}
export function Orb({
  state = "",
  level = 0,
}: {
  state?: string;
  level?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!,
      g = c.getContext("2d")!,
      reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let id = 0,
      last = -100;
    function paint(ms: number) {
      if (!reduce) id = requestAnimationFrame(paint);
      if (ms - last < 40) return;
      last = ms;
      const t = ms / 1600;
      g.clearRect(0, 0, 480, 480);
      g.globalCompositeOperation = "lighter";
      for (let j = 0; j < 76; j++) {
        const u = j / 75;
        g.beginPath();
        for (let i = 0; i <= 160; i++) {
          const x = i / 80 - 1,
            h = Math.sqrt(1 - x * x),
            y =
              h *
              ((u - 0.5) * 1.15 +
                0.36 * Math.sin(4 * x + u * 4 + t) +
                0.14 * Math.cos(x * 6 - t + u * 2));
          g.lineTo(240 + x * 235, 240 + y * 232);
        }
        g.strokeStyle =
          "hsla(" +
          (182 + u * 95) +
          ",95%,63%," +
          (0.17 + 0.35 * Math.pow(Math.cos(u * 9 + t), 8)) +
          ")";
        g.lineWidth = 1.25;
        g.stroke();
      }
      for (let i = 0; i < 800; i++) {
        const a = i * 2.4 + t * 0.06,
          r = Math.sqrt(i / 800) * 235;
        g.fillStyle =
          "rgba(255,255,255," + (0.31 + 0.29 * Math.sin(i + t)) + ")";
        g.fillRect(240 + r * Math.cos(a), 240 + r * Math.sin(a), 1.7, 1.7);
      }
    }
    paint(0);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className={"visual " + state}>
      <canvas ref={ref} width="480" height="480" />
      <div className="wave">
        {Array.from({ length: 57 }, (_, i) => (
          <i
            key={i}
            style={{
              height: Number(
                (
                  4 +
                  Math.pow(Math.sin(i * 0.39), 2) *
                    Math.sin((Math.PI * i) / 56) *
                    (27 + level * 40)
                ).toFixed(2),
              ),
              animationDelay: `${-135 * i}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
function recognition() {
  return (
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
  );
}

const speechErrors: Record<string, string> = {
  "not-allowed": "Allow microphone access for this site, then try again.",
  "service-not-allowed":
    "Speech recognition is disabled by your browser. Check its speech settings.",
  "audio-capture":
    "Could not capture audio. Check the selected microphone and close other recording apps.",
  "no-speech": "No speech detected. Check the mic level and speak again.",
  network:
    "The browser could not reach its speech service. Try on-device recognition or type your answer.",
  "language-not-supported":
    "This speech language is unavailable. Check the language pack or type your answer.",
  aborted: "Listening stopped. Press the mic to resume.",
};

export function useVoice(change: (s: string) => void, language = "English") {
  const lang = language === "Bangla" ? "bn-BD" : "en-US";
  const [pack, setPack] = useState("checking");
  const [brave, setBrave] = useState(false);
  useEffect(() => {
    let live = true;
    setBrave("brave" in navigator);
    const R = recognition();
    setPack("checking");
    async function check() {
      let result = R ? "unavailable" : "unsupported";
      try {
        if (R?.available)
          result = await R.available({ langs: [lang], processLocally: true });
      } catch {
        /* Some browsers restrict local speech checks. */
      }
      if (live) setPack(result);
    }
    void check();
    return () => {
      live = false;
    };
  }, [lang]);
  useEffect(() => {
    if (pack !== "downloading") return;
    let live = true;
    const timer = setInterval(async () => {
      try {
        const result = await recognition().available({
          langs: [lang],
          processLocally: true,
        });
        if (live && result === "available") setPack(result);
      } catch {
        /* The install promise handles errors. */
      }
    }, 2500);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [pack, lang]);
  const [state, set] = useState("Idle"),
    [error, warn] = useState(""),
    [level, meter] = useState(0);
  const rec = useRef<any>(null),
    cleanup = useRef(() => {}),
    version = useRef(0);
  function stop() {
    version.current++;
    window.speechSynthesis?.cancel();
    const previous = rec.current;
    rec.current = null;
    previous?.abort();
    cleanup.current();
    meter(0);
    set("Idle");
  }
  useEffect(() => () => stop(), []);
  async function install() {
    stop();
    warn("");
    setPack("downloading");
    try {
      const options = { langs: [lang], processLocally: true };
      const R = recognition();
      if (!(await R.install(options))) throw Error();
      setPack(await R.available(options));
    } catch {
      setPack("downloadable");
      warn(
        "Language pack was not installed. Allow the browser download and try again.",
      );
    }
  }
  const canInstall =
    pack === "downloadable" && typeof recognition()?.install === "function";
  const guidance =
    pack === "checking"
      ? "Checking speech recognition…"
      : pack === "available"
        ? "On-device speech recognition is ready (" + lang + ")."
        : pack === "downloading"
          ? "Downloading the speech language pack…"
          : canInstall
            ? "Download the " +
              lang +
              " language pack to transcribe on this device."
            : brave && lang === "en-US"
              ? "Brave speech is unavailable. Check On-device speech recognition in brave://settings/privacy or brave://flags/#brave-on-device-speech-recognition, then relaunch Brave."
              : brave || pack === "unsupported"
                ? "Speech recognition is unavailable for this language. Type your answer or use Windows voice typing (Win + H)."
                : "Your browser may send audio to an external speech service. Test transcription before starting.";
  function speak(s: string) {
    stop();
    warn("");
    if (!window.speechSynthesis)
      return warn("Playback unavailable. Read the question below.");
    const u = new SpeechSynthesisUtterance(s);
    u.lang = language === "Bangla" ? "bn-BD" : "en-US";
    u.voice =
      preferredVoice(speechSynthesis.getVoices(), localStorage.voice || "") ||
      null;
    u.rate = Number(localStorage.speed) || 1;
    const v = version.current;
    u.onend = () => {
      if (version.current === v) set("Idle");
    };
    u.onerror = () => {
      if (version.current === v) {
        set("Idle");
        warn("Voice unavailable. Use the text below.");
      }
    };
    set("Speaking");
    speechSynthesis.speak(u);
  }
  async function listen(prefix = "", test = false) {
    stop();
    warn("");
    const v = version.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (version.current !== v) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      cleanup.current = () => stream.getTracks().forEach((t) => t.stop());
      const ctx = new AudioContext(),
        a = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(a);
      const data = new Uint8Array(a.frequencyBinCount);
      let silent = Date.now();
      const timer = setInterval(() => {
        a.getByteFrequencyData(data);
        const l = data.reduce((x, y) => x + y, 0) / data.length / 65;
        meter(Math.min(1, l));
        if (l > 0.09) silent = Date.now();
        if (!test && Date.now() - silent > 9000) {
          stop();
          warn(speechErrors["no-speech"]);
        }
      }, 80);
      cleanup.current = () => {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
        cleanup.current = () => {};
      };
      set("Listening");
      if (test) return;
      const R = recognition();
      if (!R) {
        stop();
        return warn("This browser needs typed answers.");
      }
      if (brave && pack !== "available") {
        stop();
        return warn(guidance);
      }
      const r = (rec.current = new R());
      r.lang = lang;
      if (pack === "available") r.processLocally = true;
      r.interimResults = true;
      r.continuous = true;
      r.onresult = (e: any) => {
        if (v === version.current)
          change(
            (
              prefix +
              " " +
              Array.from(e.results, (x: any) => x[0].transcript).join(" ")
            )
              .trim()
              .slice(0, 1800),
          );
      };
      r.onerror = (event: { error: string }) => {
        if (v !== version.current) return;
        stop();
        warn(
          speechErrors[event.error] ||
            "Speech recognition failed (" +
              event.error +
              "). Try typing your answer.",
        );
      };
      r.onend = () => {
        if (v === version.current) stop();
      };
      r.start();
    } catch {
      stop();
      warn("Check microphone permissions or use text.");
    }
  }
  return {
    level,
    state,
    error,
    stop,
    speak,
    listen,
    guidance,
    canInstall,
    install,
    pack,
  };
}
