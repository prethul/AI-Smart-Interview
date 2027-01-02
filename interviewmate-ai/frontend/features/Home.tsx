"use client";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  Play,
  Gift,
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
import Image from "next/image";
import { api, auth, demo } from "../lib/api";
import { Row, interview } from "../lib/client";
import { PracticeWeek } from "../components/PracticeWeek";
import { Piku } from "../components/Piku";
import { Brand, Theme, useVoice } from "../components/voice";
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
const projectChallenge =
  "Introduce one project in a minute. Explain the problem, the choice you made, and how you knew it worked.";
const features = [
  "Resume-based practice",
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
    "Use your own materials and share reports only with permission. Scores are practice feedback only. Credits are reserved before practice and charged when your report is ready.",
};
export default function Home({ path }: { path: string }) {
  const [n, set] = useState(0),
    [challenge, setChallenge] = useState(false),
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
  const [profile, setProfile] = useState<Row>();
  const [history, setHistory] = useState<Row[]>([]);
  useEffect(() => {
    let mounted = true;
    async function load() {
      if (
        demo ||
        !process.env.NEXT_PUBLIC_SUPABASE_URL ||
        !(await auth().auth.getSession()).data.session
      )
        return;
      const me = await api("/me");
      if (mounted) setProfile(me);
      const rows = await api("/interviews/history");
      if (mounted)
        setHistory(rows.filter((row: Row) => row.status === "completed"));
    }
    load().catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  function play(prompt: string) {
    document.getElementById("preview")?.scrollIntoView({ block: "center" });
    v.speak(prompt);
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
            <a href="/#home">Home</a>
            <a href="/#how-it-works">How it works</a>
            <a href="/#features">Practice</a>
            <a href="/dashboard">Dashboard</a>
          </div>
          <Theme preference={profile?.theme} />
          {profile && <small>{profile.wallet.available} credits</small>}
          <a className="btn" href={profile ? "/dashboard/profile" : "/login"}>
            {profile ? "Profile" : "Login"}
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
          <div className="studio-hero" id="home">
            <div className="hero wrap">
              <div className="copy">
                <span className="greeting">
                  {profile?.full_name?.trim()
                    ? "Hey " +
                      profile.full_name.trim().split(/\s+/)[0] +
                      ", welcome back!"
                    : "Hey there, welcome in!"}
                </span>
                <h1>
                  Your next interview doesn’t have to <em>feel scary.</em>
                </h1>
                <p>
                  Practice with your AI interview coach, make mistakes, and
                  build confidence at your own pace.
                </p>
                <div className="row actions">
                  <a href={interview("setup")} className="btn primary">
                    <Mic /> Talk to Piku
                  </a>
                  <button
                    onClick={() => {
                      if (challenge) write("");
                      setChallenge(false);
                      play(questions[n]);
                    }}
                  >
                    <Play size={16} /> Try Sample Interview
                  </button>
                </div>
                <small className="row">
                  <Gift size={16} /> 200 welcome credits · 4 practice interviews
                </small>
              </div>
              <figure className="studio-scene">
                <Image
                  src="/studio/practice.webp"
                  alt="A Bangladeshi professional practicing at a laptop in a sunlit workspace"
                  width={1050}
                  height={700}
                  priority
                />
                <button
                  className="piku-intro"
                  onClick={() =>
                    v.state === "Speaking"
                      ? v.stop()
                      : v.speak(
                          "Hi, I’m Piku, your AI interview coach. Take your time. We can start with a little about you.",
                        )
                  }
                >
                  <Piku compact state={v.state} />
                  <span>
                    <strong>Meet Piku</strong>
                    <small>
                      {v.state === "Speaking"
                        ? "Stop playback"
                        : "Hear my introduction"}
                    </small>
                  </span>
                  <Volume2 />
                </button>
              </figure>
            </div>
          </div>
          <section className="wrap duo studio-sample" id="practice">
            <div>
              <span className="greeting">Meet your coach</span>
              <h2>A practice room with Piku</h2>
              <p>
                Try a sample question, replay it, or practice your answer aloud.
                This free demo uses browser speech and sample prompts.
              </p>
              <a className="btn" href={interview("setup")}>
                Choose an interview <ArrowRight />
              </a>
            </div>
            <div className="preview" id="preview">
              <div className="row between">
                <strong className="row">
                  <span className="dot" /> Sample interview
                </strong>
                <small>
                  {challenge
                    ? "Daily challenge"
                    : `Question ${n + 1} of ${questions.length}`}
                </small>
              </div>
              <progress
                value={challenge ? 1 : n + 1}
                max={challenge ? 1 : questions.length}
              />
              <Piku state={v.state} />
              <small className="accent">
                Piku · AI interviewer {v.state !== "Idle" && " · " + v.state}
              </small>
              <h3>{challenge ? projectChallenge : questions[n]}</h3>
              <div className="row controls">
                <button
                  className="icon"
                  aria-label="Repeat"
                  onClick={() =>
                    play(challenge ? projectChallenge : questions[n])
                  }
                >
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
                    set(challenge ? 0 : (n + 1) % questions.length);
                    setChallenge(false);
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
                <button onClick={v.install}>Install on-device speech</button>
              )}
              <small className="privacy" role="status">
                {v.error || v.guidance}
              </small>
            </div>
          </section>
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
              HR · Technical · Behavioral · Internship · Software Engineering ·
              Frontend · Backend · AI and Machine Learning · IT Support ·
              Networking · Custom role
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
            <div>
              <span className="greeting">Your practice journey</span>
              <h2>This week in the studio</h2>
              {profile ? (
                <PracticeWeek rows={history} />
              ) : (
                <p>Sign in to see your weekly activity and interview scores.</p>
              )}
              <a href="/dashboard/analytics">View performance history →</a>
            </div>
            <article>
              <h3>Today’s challenge</h3>
              <p>{projectChallenge}</p>
              <button
                onClick={() => {
                  setChallenge(true);
                  write("");
                  play(projectChallenge);
                }}
              >
                Practice this challenge <Mic />
              </button>
            </article>
          </section>
          <section className="wrap duo">
            <article id="pricing">
              <div className="eyebrow">Pricing</div>
              <h2>Start for free</h2>
              <p>
                200 welcome credits. Each interview costs 50 credits when your
                report is ready. One session a day by default.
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
