"use client";
import { useEffect, useRef, useState } from "react";
import { AudioLines, Moon, Sun } from "lucide-react";
export function Brand() {
  return (
    <a className="brand" href="/">
      <i>
        <AudioLines size={26} />
      </i>
      InterviewMate <b>AI</b>
    </a>
  );
}
export function Theme() {
  const [dark, set] = useState(false);
  useEffect(() => set(document.documentElement.dataset.theme === "dark"), []);
  return (
    <button
      className="icon"
      aria-label="Switch theme"
      onClick={() => {
        document.documentElement.dataset.theme = localStorage.theme = dark
          ? "light"
          : "dark";
        set(!dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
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
              height:
                4 +
                Math.pow(Math.sin(i * 0.39), 2) *
                  Math.sin((Math.PI * i) / 56) *
                  (27 + level * 40) +
                "px",
              animationDelay: -i * 0.135 + "s",
            }}
          />
        ))}
      </div>
    </div>
  );
}
export function useVoice(change: (s: string) => void, language = "English") {
  const [state, set] = useState("Idle"),
    [error, warn] = useState(""),
    [level, meter] = useState(0);
  const rec = useRef<any>(null),
    cleanup = useRef(() => {}),
    version = useRef(0);
  function stop() {
    version.current++;
    window.speechSynthesis?.cancel();
    rec.current?.abort();
    cleanup.current();
    meter(0);
    set("Idle");
  }
  useEffect(() => () => stop(), []);
  function speak(s: string) {
    stop();
    warn("");
    if (!window.speechSynthesis)
      return warn("Playback unavailable. Read the question below.");
    const u = new SpeechSynthesisUtterance(s);
    u.lang = language === "Bangla" ? "bn-BD" : "en-US";
    u.voice =
      speechSynthesis.getVoices().find((v) => v.name === localStorage.voice) ||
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
        if (!test && Date.now() - silent > 9000) stop();
      }, 80);
      cleanup.current = () => {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
        cleanup.current = () => {};
      };
      set("Listening");
      if (test) return;
      const R =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;
      if (!R) {
        stop();
        return warn("This browser needs typed answers.");
      }
      const r = (rec.current = new R());
      r.lang = language === "Bangla" ? "bn-BD" : "en-US";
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
      r.onerror = () => {
        if (v === version.current)
          warn("Speech unavailable. Type your answer instead.");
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
  return { level, state, error, stop, speak, listen };
}
