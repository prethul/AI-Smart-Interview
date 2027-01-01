"use client";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  Play,
  Gift,
  Sparkles,
  Mic,
  Volume2,
  Menu,
  FileText,
  AudioLines,
  Code2,
  Target,
  ChartNoAxesCombined,
  Map,
  Languages,
  TrendingUp,
  Check,
  ChevronRight,
  Square,
} from "lucide-react";
import { Orb, Brand, Theme, useVoice } from "../components/voice";
import Lenis from "lenis";
import gsap from "gsap";
import { motion } from "motion/react";
const questions = [
  "Tell me about yourself and your experience with frontend development.",
  "How would you improve a slow landing page?",
  "Tell me about a difficult code review.",
  "How would you test a responsive menu?",
  "What would you like to learn next?",
];
const features = [
  "AI Resume Analysis",
  "Real-Time Voice Interview",
  "Technical Interview",
  "Personalized Questions",
  "Interview Report",
  "Career Improvement",
  "Bangla and English",
  "Progress Tracking",
];
const info: Record<string, string> = {
  about:
    "Built for job seekers in Bangladesh and beyond. Practice Smarter. Interview Better. Get Hired.",
  contact:
    "For help, contact the administrator who gave you access to this deployment.",
  privacy:
    "We store account details, uploaded resumes, interview text and evaluations until deletion or configured retention. Browser speech may use external services. The provider shown before you start (OpenAI or Google Gemini) processes professional context and answers. Gemini free-tier submissions may be used to improve products. Keep sensitive information out of practice sessions. Revoke shared links in your report.",
  terms:
    "Use your own materials and share reports only with permission. Scores are practice feedback only. Starting a session spends the displayed credits. Ending early does not restore them.",
};
export default function Home({ path }: { path: string }) {
  const [n, set] = useState(0),
    [answer, write] = useState(""),
    [open, toggle] = useState(false),
    [sample, show] = useState(false);
  const v = useVoice(write),
    listening = v.state === "Listening";
  useEffect(() => {
    if (path) document.getElementById(path)?.scrollIntoView();
    if (
      matchMedia("(prefers-reduced-motion: reduce), (max-width: 800px)").matches
    )
      return;
    const l = new Lenis({
      autoRaf: true,
      anchors: true,
      prevent: (e) => e.matches("textarea,input,dialog"),
    });
    const ctx = gsap.context(() => {
      gsap.from(".copy>*", {
        y: 14,
        opacity: 0,
        stagger: 0.07,
        duration: 0.52,
      });
    });
    return () => {
      l.destroy();
      ctx.revert();
    };
  }, [path]);
  function play() {
    document.getElementById("preview")?.scrollIntoView({ block: "center" });
    v.speak(questions[n]);
  }
  return (
    <main className="landing">
      <header>
        <nav className="wrap row">
          <Brand />
          <div
            className={"links row " + (open ? "open" : "")}
            onClick={() => toggle(false)}
          >
            {["Home", "Features", "How It Works", "Pricing", "FAQ"].map((x) => (
              <a key={x} href={"/#" + x.toLowerCase().replaceAll(" ", "-")}>
                {x}
              </a>
            ))}
            <a href="/login" className="mobile">
              Sign In
            </a>
          </div>
          <Theme />
          <a className="signin" href="/login">
            Sign In
          </a>
          <a className="btn" href="/register">
            Get Started Free <ArrowRight />
          </a>
          <button
            aria-label="Menu"
            className="mobile icon"
            onClick={() => toggle(!open)}
          >
            <Menu />
          </button>
        </nav>
      </header>
      {info[path] ? (
        <section className="wrap">
          <h1>{path}</h1>
          <p>{info[path]}</p>
          <a href="/">Back home</a>
        </section>
      ) : (
        <>
          <div
            className="sky"
            id="home"
            onPointerMove={(e) =>
              e.currentTarget.style.setProperty("--x", e.clientX + "px")
            }
          >
            <div className="hero wrap">
              <div className="copy">
                <span className="pill">
                  <Sparkles size={15} /> AI-Powered Interview Preparation
                </span>
                <h1>
                  Your Next
                  <br />
                  Interview
                  <br />
                  <em>Starts Here.</em>
                </h1>
                <p>
                  Upload your resume, practice realistic voice interviews, and
                  get personalized AI feedback before your next big opportunity.
                </p>
                <div className="row actions">
                  <a
                    href="/register"
                    className="btn primary"
                    onPointerMove={(e) => {
                      if (e.pointerType === "mouse")
                        e.currentTarget.style.transform =
                          "translateX(" + e.nativeEvent.offsetX * 0.016 + "px)";
                    }}
                    onPointerLeave={(e) =>
                      (e.currentTarget.style.transform = "")
                    }
                  >
                    Start Free Interview <ArrowRight />
                  </a>
                  <button onClick={play}>
                    <Play size={16} />
                    Try Interactive Demo
                  </button>
                </div>
                <small className="row">
                  <Gift size={17} /> 200 Free Credits <b>•</b> 4 Mock Interviews
                </small>
              </div>
              <div className="stage">
                <div className="preview" id="preview">
                  <div className="row between">
                    <strong className="row">
                      <span className="dot" /> Live Interview
                    </strong>
                    <small>Question {n + 1} of 5</small>
                  </div>
                  <progress value={n + 1} max={5} />
                  <Orb state={v.state} level={v.level} />
                  <small className="accent">
                    AI Interviewer {v.state !== "Idle" && " · " + v.state}
                  </small>
                  <h3>{questions[n]}</h3>
                  <div className="row controls">
                    <button className="icon" aria-label="Repeat" onClick={play}>
                      <Volume2 />
                    </button>
                    <button
                      aria-label="Toggle microphone"
                      className="mic"
                      onClick={() => (listening ? v.stop() : v.listen(answer))}
                    >
                      {listening ? <Square /> : <Mic />}
                    </button>
                    <button
                      className="icon"
                      aria-label="Next question"
                      onClick={() => {
                        v.stop();
                        set((n + 1) % 5);
                        write("");
                      }}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                  <input
                    aria-label="Demo transcript"
                    value={answer}
                    onChange={(e) => write(e.target.value)}
                    placeholder="Tap the mic or type your answer…"
                  />
                  {v.canInstall && (
                    <button onClick={v.install}>
                      Install on-device speech
                    </button>
                  )}
                  <small className="privacy" role="status">
                    {v.error || v.guidance}
                  </small>
                </div>
                <div className="score row">
                  <b>86</b>
                  <div>
                    <small>Sample score</small>
                    <strong>Very Good</strong>
                  </div>
                </div>
                <div className="skill">
                  <small className="row">
                    <Code2 size={16} /> Technical skills
                  </small>
                  <progress value={82} max={100} />
                </div>
              </div>
            </div>
          </div>
          <section id="how-it-works" className="wrap center">
            <div className="eyebrow">How it works</div>
            <h2>Four steps to interview day</h2>
            <div className="grid4">
              {[
                "Upload Your Resume",
                "Choose Your Interview",
                "Practice with AI",
                "Get Your Performance Report",
              ].map((x, i) => (
                <motion.article
                  key={x}
                  initial={{ opacity: 0.3 }}
                  whileInView={{ opacity: 1 }}
                  transition={{ delay: i * 0.08 }}
                >
                  <b>0{i + 1}</b>
                  <h3>{x}</h3>
                  <p>
                    {
                      [
                        "Or start with a role alone.",
                        "Set the level, style and language.",
                        "Speak or type your answers.",
                        "Review each answer and plan your week.",
                      ][i]
                    }
                  </p>
                </motion.article>
              ))}
            </div>
          </section>
          <section id="features" className="wrap center">
            <div className="eyebrow">Features</div>
            <h2>Practice on your terms</h2>
            <div className="grid4">
              {features.map((x, i) => {
                const I = [
                  FileText,
                  AudioLines,
                  Code2,
                  Target,
                  ChartNoAxesCombined,
                  Map,
                  Languages,
                  TrendingUp,
                ][i];
                return (
                  <a
                    className="panel"
                    href={
                      [
                        "/dashboard/resumes",
                        "#preview",
                        "/dashboard/interview/setup",
                        "/dashboard/interview/setup",
                        "#sample",
                        "#sample",
                        "#faq",
                        "/dashboard/analytics",
                      ][i]
                    }
                    key={x}
                  >
                    <I />
                    {x}
                  </a>
                );
              })}
            </div>
            <p>
              HR · Technical · Behavioral · Scenario-Based · Resume · English
              Speaking · Mixed
            </p>
            <button id="sample" onClick={() => show(!sample)}>
              Explore a sample report <TrendingUp />
            </button>
            {sample && (
              <article>
                <h3>Frontend Developer · 86/100</h3>
                {["Technical knowledge", "Clarity", "Relevance"].map((x, i) => (
                  <div key={x}>
                    {x} · {[82, 86, 94][i]}
                    <progress value={[82, 86, 94][i]} max={100} />
                  </div>
                ))}
                <p>
                  Clear reasoning about page load speed. Next time, include a
                  before-and-after measurement.
                </p>
              </article>
            )}
          </section>
          <section className="wrap duo">
            <article id="pricing">
              <div className="eyebrow">Pricing</div>
              <h2>Start for free</h2>
              <p>
                200 welcome credits. Each interview costs 50 credits when the
                first question is ready. One session a day by default.
              </p>
              <a className="btn" href="/register">
                <Check />
                Get Started Free
              </a>
            </article>
            <div id="faq">
              <h2>FAQ</h2>
              {[
                "Do I need a resume?",
                "Can I practice in Bangla?",
                "Is my voice recorded?",
                "What happens if I disconnect?",
              ].map((q, i) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>
                    {
                      [
                        "No. Select any job role to begin.",
                        "Yes. Voice availability varies by browser. Text is always available.",
                        "We save transcripts only. Your browser may send audio to its speech service, including in this demo.",
                        "Resume from your dashboard promptly. The timer keeps running.",
                      ][i]
                    }
                  </p>
                </details>
              ))}
            </div>
          </section>
        </>
      )}
      <footer className="wrap row between">
        <Brand />
        {Object.keys(info).map((x) => (
          <a key={x} href={"/" + x}>
            {x}
          </a>
        ))}
      </footer>
    </main>
  );
}
