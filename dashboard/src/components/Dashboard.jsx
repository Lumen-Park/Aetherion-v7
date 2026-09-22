import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  Orbit,
  ShieldCheck,
  Layers3,
  RefreshCw,
  Command,
  Sparkles,
} from "lucide-react";
import { councilAPI } from "../api/client";
import BrandMark from "./BrandMark";
import useLocalMoment from "../hooks/useLocalMoment";
import "./observatory.css";

const destinations = [
  {
    icon: Sparkles,
    tag: "01 / CREATE",
    title: "A space for your next idea.",
    text: "Think out loud. Explore a question. Shape something worth making.",
    to: "/workspace",
    action: "Open workspace",
    className: "create",
  },
  {
    icon: Orbit,
    tag: "02 / DISCOVER",
    title: "Find a different perspective.",
    text: "Explore the specialist agents that bring depth to your research.",
    to: "/agents",
    action: "Explore agents",
    className: "discover",
  },
  {
    icon: ShieldCheck,
    tag: "03 / CONSIDER",
    title: "See the reasoning behind it.",
    text: "Inspect Council deliberation and the evidence behind a decision.",
    to: "/council",
    action: "Visit the Council",
    className: "consider",
  },
];

export default function Dashboard() {
  const moment = useLocalMoment();
  const [result, setResult] = useState({ state: "loading", data: null });
  const [attempt, setAttempt] = useState(0);
  const preview =
    (localStorage.getItem("aetherion_token") ||
      sessionStorage.getItem("aetherion_token")) === "public-demo";
  useEffect(() => {
    if (preview) {
      setResult({ state: "preview", data: null });
      return;
    }
    const controller = new AbortController();
    setResult({ state: "loading", data: null });
    councilAPI
      .stats({ signal: controller.signal, timeout: 10000 })
      .then(({ data }) => {
        if (!controller.signal.aborted) setResult({ state: "ready", data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ state: "error", data: null });
      });
    return () => controller.abort();
  }, [attempt, preview]);
  const number = (key, format) => {
    const value = result.data?.[key];
    return typeof value === "number" && Number.isFinite(value)
      ? format(value)
      : "—";
  };
  const status = {
    loading: "Connecting to your institution",
    ready: "Council connected",
    error: "Council unavailable",
    preview: "Demonstration workspace",
  }[result.state];
  return (
    <div className="observatory">
      <div className="observatory-context">
        <span>
          <i /> YOUR INSTITUTION, IN VIEW
        </span>
        <time>
          {moment.date} <b>·</b> {moment.time}
        </time>
      </div>
      <section className="observatory-hero" aria-labelledby="observatory-title">
        <div className="observatory-hero-copy">
          <span className="observatory-eyebrow">
            AETHERION / RESEARCH & POSSIBILITY
          </span>
          <h1 id="observatory-title">
            Extraordinary thinking.
            <br />
            <em>Beautifully together.</em>
          </h1>
          <p>
            A quiet space for ambitious ideas. Bring your questions, gather new
            perspectives, and turn considered thinking into your next move.
          </p>
          <div className="observatory-hero-actions">
            <Link to="/workspace" className="observatory-primary">
              Start a conversation <ArrowUpRight size={18} />
            </Link>
            <Link to="/tasks" className="observatory-text-link">
              Launch a mission <ArrowRight size={16} />
            </Link>
          </div>
          <div className="observatory-principle">
            <ShieldCheck size={14} /> Your direction. Your infrastructure. Your
            final say.
          </div>
        </div>
        <div className="observatory-art" aria-hidden="true">
          <div className="observatory-orbit orbit-one" />
          <div className="observatory-orbit orbit-two" />
          <div className="observatory-orbit orbit-three" />
          <div className="observatory-seal">
            <BrandMark size={170} />
          </div>
          <span className="observatory-art-caption">
            INDEPENDENT MINDS. SHARED POSSIBILITY.
          </span>
          <span className="observatory-star star-one" />
          <span className="observatory-star star-two" />
        </div>
      </section>
      <section className="observatory-paths" aria-labelledby="paths-title">
        <div className="observatory-section-heading">
          <div>
            <span className="observatory-eyebrow">
              MAKE ROOM FOR WHAT'S NEXT
            </span>
            <h2 id="paths-title">Where would you like to begin?</h2>
          </div>
          <span className="observatory-key-hint">
            <Command size={13} /> K to find your way
          </span>
        </div>
        <div className="observatory-card-grid">
          {destinations.map(({ icon: Icon, ...item }) => (
            <Link
              className={`observatory-card ${item.className}`}
              to={item.to}
              key={item.to}
            >
              <div className="observatory-card-top">
                <span className="observatory-card-icon">
                  <Icon size={22} />
                </span>
                <ArrowUpRight size={18} />
              </div>
              <span className="observatory-eyebrow">{item.tag}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
              <span className="observatory-card-action">
                {item.action}
                <ArrowRight size={16} />
              </span>
            </Link>
          ))}
        </div>
      </section>
      <section className="observatory-bottom">
        <article className="observatory-status" aria-labelledby="council-pulse">
          <div className="observatory-section-heading">
            <div>
              <span className="observatory-eyebrow">INSTITUTION PULSE</span>
              <h2 id="council-pulse">A clearer view of the Council.</h2>
            </div>
            <Layers3 size={21} />
          </div>
          <div
            className={`observatory-connection ${result.state}`}
            role="status"
          >
            <i />
            {status}
            {result.state === "error" && (
              <button onClick={() => setAttempt((x) => x + 1)}>
                <RefreshCw size={13} /> Retry
              </button>
            )}
          </div>
          <div className="observatory-metrics">
            <div>
              <strong>{number("total", (x) => x.toLocaleString())}</strong>
              <span>Decisions recorded</span>
            </div>
            <div>
              <strong>
                {number("approval_rate", (x) => `${(x * 100).toFixed(1)}%`)}
              </strong>
              <span>Approval rate</span>
            </div>
            <div>
              <strong>{number("avg_score", (x) => x.toFixed(1))}</strong>
              <span>Average score</span>
            </div>
          </div>
          <p className="observatory-data-note">
            {preview
              ? "Preview lets you explore the experience. Live metrics appear when you connect your institution."
              : result.state === "error"
                ? "Your Council could not be reached. Retry when your institution is available."
                : "Council statistics across recorded decisions. No simulated activity."}
          </p>
        </article>
        <aside className="observatory-note">
          <span className="observatory-eyebrow">THE AETHERION PRINCIPLE</span>
          <BrandMark size={42} />
          <h2>
            More perspectives.
            <br />
            <em>A considered answer.</em>
          </h2>
          <p>
            Explore together. Question the assumptions. Keep the human at the
            heart of every decision.
          </p>
          <Link to="/workspace">
            Make your first move <ArrowUpRight size={16} />
          </Link>
        </aside>
      </section>
      <footer className="observatory-footer">
        <span>
          AETHERION <b>/</b> BY LUMEN-PARK
        </span>
        <span>Thought, made possible.</span>
      </footer>
    </div>
  );
}
