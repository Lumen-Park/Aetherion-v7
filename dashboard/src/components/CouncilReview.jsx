import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  X,
  Eye,
  Gavel,
  CalendarClock,
  FileText,
  ShieldCheck,
  Plus,
  Copy,
  Download,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { download, read, save, Modal } from "./WorkspaceParts";
import "./council-review.css";
const Chamber = lazy(() => import("./CouncilChamber"));
const roles = [
  "Theoretical Physicist",
  "Mathematical Physicist",
  "Pure Mathematician",
  "Computational Physicist",
  "Experimental Physicist",
  "Statistician",
  "Chair",
];
const questions = [
  "Which symmetries and limiting cases constrain the claim?",
  "Which regularity and boundary assumptions are needed?",
  "Which hypothesis is essential to the proof?",
  "How are convergence and reproducibility demonstrated?",
  "What measurement could falsify the claim?",
  "How are dependence and uncertainty accounted for?",
  "What is established, and what remains conjectural?",
];
const localKey = "aetherion_demo_reviews_v1";
const label = (value) => value.replaceAll("_", " ");

function demoReview(artifact, domain) {
  const seats = roles.map((role, index) => ({
    id: String(index + 1),
    role,
    question: questions[index],
  }));
  if (domain === "general")
    [
      "Critic",
      "Security",
      "Alignment",
      "Constraint",
      "Evaluator",
      "Documentation",
      "Chair",
    ].forEach((role, i) => {
      seats[i].role = role;
      seats[i].question = [
        "What evidence could overturn the recommendation?",
        "Which security threats need mitigation?",
        "Does the proposal match the stated user intent?",
        "Which constraints are not yet satisfied?",
        "Which tests establish success?",
        "Can another reviewer reproduce the work?",
        "What needs human judgment before proceeding?",
      ][i];
    });
  if (domain === "pure_math") {
    seats[0].role = "Algebraist";
    seats[4].role = "Geometer / Topologist";
    seats[5].role = "Probabilist";
    seats[0].question =
      "Which algebraic structures and homomorphism assumptions does the argument require?";
    seats[4].question =
      "Does the result survive a change in compactness, boundary or topology?";
    seats[5].question =
      "Which measure, independence and convergence assumptions are essential?";
  }
  return {
    id: crypto.randomUUID(),
    version: 1,
    status: "DRAFT",
    domain,
    my_role: "chair",
    document: {
      title: artifact?.title || "An idea for review",
      content:
        artifact?.content ||
        "# Demonstration dossier\n\nA sample document for exploring the Council review interface. No experiment, proof or external work has been verified.",
      revision: artifact?.revision || 1,
    },
    pack: {
      seats,
      rubric: [
        "correctness",
        "rigour",
        "novelty",
        "reproducibility",
        "clarity",
        "significance",
      ],
    },
    questions: [],
    votes: [],
    schedule: null,
    document_hash: "Demonstration · no server audit",
    members: {},
  };
}

export default function CouncilReview({
  local = false,
  request,
  artifacts = [],
  onClose,
}) {
  const [sessions, setSessions] = useState(() => {
    const stored = local ? read(localKey, []) : [];
    return Array.isArray(stored)
      ? stored.filter(
          (item) =>
            item?.id &&
            item.document &&
            Array.isArray(item.pack?.seats) &&
            Array.isArray(item.votes) &&
            Array.isArray(item.questions),
        )
      : [];
  });
  const [selected, setSelected] = useState(null),
    [domain, setDomain] = useState("physics_math"),
    [artifactIndex, setArtifactIndex] = useState(0);
  const [watch, setWatch] = useState(false),
    [seat, setSeat] = useState(0),
    [tab, setTab] = useState("questions"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [answer, setAnswer] = useState(""),
    [question, setQuestion] = useState(""),
    [when, setWhen] = useState(""),
    [slot, setSlot] = useState("full"),
    [identity, setIdentity] = useState(""),
    [memberRole, setMemberRole] = useState("observer"),
    [decision, setDecision] = useState(null);
  const [myIdentity, setMyIdentity] = useState("");
  const requestRef = useRef(request),
    root = useRef(null);
  requestRef.current = request;
  const review = sessions.find((item) => item.id === selected),
    canApprove = ["chair", "approver"].includes(review?.my_role);
  const update = (state) => {
    setSessions((items) => {
      if (
        items.some(
          (item) => item.id === state.id && item.version > state.version,
        )
      )
        return items;
      const next = [state, ...items.filter((item) => item.id !== state.id)];
      if (local && !save(localKey, next))
        setError(
          "Browser storage is unavailable. Export your dossier before leaving.",
        );
      return next;
    });
  };
  useEffect(() => {
    if (local) return;
    let alive = true;
    (async () => {
      try {
        const [list, me] = await Promise.all([
          (await requestRef.current("/reviews")).json(),
          (await requestRef.current("/reviews/me")).json(),
        ]);
        if (alive) {
          setSessions(list);
          setMyIdentity(me.identity);
          const linked = new URLSearchParams(location.search).get("review");
          if (linked && list.some((item) => item.id === linked))
            setSelected(linked);
        }
      } catch (e) {
        if (alive) setError(e.message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [local]);
  useEffect(() => {
    const previous = document.activeElement;
    root.current?.focus();
    return () => previous?.isConnected && previous.focus();
  }, []);
  useEffect(() => {
    setAnswer("");
  }, [selected, seat]);
  useEffect(() => {
    if (local || !selected) return;
    const controller = new AbortController();
    let retry;
    const connect = async () => {
      try {
        const response = await requestRef.current(
          `/reviews/${selected}/events`,
          { signal: controller.signal },
        );
        const reader = response.body.getReader(),
          decoder = new TextDecoder();
        let buffer = "";
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let boundary;
          while ((boundary = buffer.indexOf("\n\n")) >= 0) {
            const block = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);
            const data = block
              .split("\n")
              .find((line) => line.startsWith("data: "));
            if (data) update(JSON.parse(data.slice(6)));
          }
        }
      } catch (e) {
        if ([401, 403, 404].includes(e.status)) {
          setSessions((items) => items.filter((item) => item.id !== selected));
          setSelected(null);
          setError(
            "This review is no longer accessible. Sign in again or contact its chair.",
          );
          return;
        }
        if (!controller.signal.aborted)
          setError(`Live review reconnecting: ${e.message}`);
      }
      if (!controller.signal.aborted) retry = setTimeout(connect, 3000);
    };
    connect();
    return () => {
      controller.abort();
      clearTimeout(retry);
    };
  }, [selected, local]);
  async function create() {
    setBusy(true);
    setError("");
    try {
      let state;
      if (local) state = demoReview(artifacts[artifactIndex], domain);
      else {
        const a = artifacts[artifactIndex];
        if (!a)
          throw Error(
            "Create a document in a conversation before starting a review.",
          );
        state = await (
          await request("/reviews", {
            method: "POST",
            body: JSON.stringify({
              conversation_id: a.conversation_id,
              artifact_id: a.id,
              revision: a.revision,
              domain,
            }),
          })
        ).json();
      }
      update(state);
      setSelected(state.id);
      setWatch(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function act(action, data = {}) {
    if (!review || busy) return;
    setBusy(true);
    setError("");
    try {
      let state;
      if (local) {
        state = structuredClone(review);
        state.version++;
        if (action === "start") {
          state.status =
            state.votes.length === 7 ? "AWAITING_HUMAN" : "QUESTIONS";
          if (state.status === "QUESTIONS") {
            state.questions = state.pack.seats.map((s) => ({
              ...s,
              id: crypto.randomUUID(),
              seat: s.id,
              text: s.question,
              answer: null,
            }));
            state.votes = [];
          }
        } else if (action === "answer") {
          state.questions.find((q) => q.id === data.question_id).answer = {
            text: data.text,
          };
          setAnswer("");
        } else if (action === "question") {
          state.questions.push({
            id: crypto.randomUUID(),
            role: "Department reviewer",
            text: data.text,
            answer: null,
          });
          setQuestion("");
        } else if (action === "deliberate") {
          state.status = "AWAITING_HUMAN";
          state.votes = state.pack.seats.map((s, i) => ({
            seat: s.id,
            role: s.role,
            verdict: i === 2 ? "major_revision" : "accept",
            confidence: 0.72,
            scores: Object.fromEntries(state.pack.rubric.map((k) => [k, 3])),
            summary:
              "Illustrative review only. Evidence and assumptions still require human assessment.",
          }));
        } else if (action === "schedule") {
          state.status = "SCHEDULED";
          state.schedule = {
            at: data.at,
            kind: data.kind,
            minutes: data.kind === "quick" ? 5 : 60,
          };
        } else if (action === "archive") state.status = "ARCHIVED";
        else {
          state.status = {
            approve: "APPROVED",
            reject: "REJECTED",
            waitlist: "WAITLISTED",
          }[action];
          state.decision = { action, at: new Date().toISOString() };
        }
      } else
        state = await (
          await request(`/reviews/${review.id}/actions`, {
            method: "POST",
            body: JSON.stringify({
              action,
              version: review.version,
              request_id: crypto.randomUUID(),
              data,
            }),
          })
        ).json();
      update(state);
      setDecision(null);
      if (action === "answer") setAnswer("");
      if (action === "question") setQuestion("");
      setNotice(
        local
          ? "Demonstration updated on this device."
          : "Review event recorded.",
      );
    } catch (e) {
      setError(e.message);
      if (!local && e.status === 409) {
        try {
          update(await (await request(`/reviews/${review.id}`)).json());
        } catch {}
      }
    } finally {
      setBusy(false);
    }
  }
  async function copyLink() {
    try {
      const url = new URL(location.href);
      url.searchParams.set("review", review.id);
      await navigator.clipboard.writeText(url.href);
      setNotice(
        "Review link copied. Only explicitly invited, signed-in members can open it.",
      );
    } catch {
      setError("Clipboard is unavailable.");
    }
  }
  function exportCalendar() {
    const start = new Date(review.schedule.at),
      end = new Date(start.getTime() + review.schedule.minutes * 60000),
      stamp = (d) =>
        d
          .toISOString()
          .replace(/[-:]/g, "")
          .replace(/\.\d{3}Z$/, "Z");
    download(
      `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Aetherion//Council Review//EN\r\nBEGIN:VEVENT\r\nUID:${review.id}@aetherion\r\nDTSTAMP:${stamp(new Date())}\r\nDTSTART:${stamp(start)}\r\nDTEND:${stamp(end)}\r\nSUMMARY:Aetherion Council review\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`,
      "council-review.ics",
    );
  }
  const approved =
      review?.votes.filter((v) => v.verdict === "accept").length || 0,
    confidence = review?.votes.length
      ? Math.round(
          (review.votes.reduce((sum, v) => sum + v.confidence, 0) /
            review.votes.length) *
            100,
        )
      : null;
  return (
    <div
      className="cr-workspace"
      role="dialog"
      aria-modal="true"
      aria-label="Council review workspace"
      ref={root}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (decision) return;
        if (event.key === "Escape" && !decision) onClose();
        if (event.key === "Tab") {
          const nodes = [
            ...root.current.querySelectorAll(
              'button,input,select,textarea,[tabindex="0"]',
            ),
          ].filter((e) => !e.disabled && e.getClientRects().length);
          const first = nodes[0],
            last = nodes.at(-1);
          if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === root.current)
          ) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <header className="cr-header">
        <div>
          <span>THE AETHERION COUNCIL</span>
          <h1>A considered decision.</h1>
        </div>
        <div>
          <small>{local ? "DEMONSTRATION" : "AUTHENTICATED REVIEW"}</small>
          <button aria-label="Close Council review" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
      </header>
      <div className="cr-layout">
        <aside className="cr-library">
          <span className="cr-eyebrow">REVIEW DOSSIERS</span>
          <label>
            Document
            <select
              value={artifactIndex}
              onChange={(e) => setArtifactIndex(Number(e.target.value))}
            >
              {!artifacts.length && (
                <option value={0}>
                  {local
                    ? "Sample demonstration dossier"
                    : "No document in this conversation"}
                </option>
              )}
              {artifacts.map((a, i) => (
                <option key={a.id || i} value={i}>
                  {a.title} · v{a.revision || 1}
                </option>
              ))}
            </select>
          </label>
          <label>
            Review domain
            <select value={domain} onChange={(e) => setDomain(e.target.value)}>
              <option value="general">General Council</option>
              <option value="physics_math">Physics & mathematics</option>
              <option value="pure_math">Pure mathematics</option>
            </select>
          </label>
          <button
            className="cr-primary"
            disabled={busy || (!local && !artifacts.length)}
            onClick={create}
          >
            <Plus size={16} />
            Prepare review
          </button>
          <div className="cr-session-list">
            {sessions.map((s) => (
              <button
                className={selected === s.id ? "selected" : ""}
                key={s.id}
                onClick={() => {
                  setSelected(s.id);
                  setWatch(false);
                }}
              >
                <FileText size={16} />
                <span>
                  {s.document.title}
                  <small>{label(s.status)}</small>
                </span>
              </button>
            ))}
          </div>
          <p>
            Viewing is optional. Closing this room does not stop a server
            review.
          </p>
          {myIdentity && (
            <details>
              <summary>Your workspace identity</summary>
              <code>{myIdentity}</code>
              <p>Share this identity with a chair to receive an invitation.</p>
            </details>
          )}
        </aside>
        <main className="cr-main">
          {error && (
            <p className="cr-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="cr-notice" role="status">
              {notice}
            </p>
          )}
          {!review ? (
            <div className="cr-empty">
              <ShieldCheck size={38} />
              <h2>Make space for another perspective.</h2>
              <p>
                Choose a document and a specialist panel. Review the evidence,
                hear the questions, and keep the final decision human.
              </p>
              <span>Seven seats. One accountable decision.</span>
            </div>
          ) : (
            <>
              <div className="cr-status-wall">
                <span>
                  {review.domain === "general"
                    ? "GOVERNED REVIEW"
                    : review.domain === "pure_math"
                      ? "MATHEMATICS COLLEGE"
                      : "PHYSICS & MATHEMATICS COLLEGE"}{" "}
                  · {review.my_role}
                </span>
                <h2>{label(review.status)}</h2>
                <p>
                  {review.document.title} · document v{review.document.revision}
                </p>
                <div className="cr-metrics">
                  <div>
                    <b>{approved}/7</b>
                    <small>Accept votes</small>
                  </div>
                  <div>
                    <b>{confidence === null ? "—" : `${confidence}%`}</b>
                    <small>Mean stated confidence</small>
                  </div>
                  <div>
                    <b>{review.votes.length}/7</b>
                    <small>Reviews received</small>
                  </div>
                </div>
              </div>
              <div className="cr-tools">
                <button onClick={() => setWatch(!watch)}>
                  <Eye size={16} />
                  {watch
                    ? "Return to dossier"
                    : local
                      ? "Preview 3D Council"
                      : "Watch Live Council"}
                </button>
                <button
                  onClick={() =>
                    download(
                      `# ${review.document.title}\n\nStatus: ${review.status}\nMode: ${local ? "Demonstration" : "Advisory review"}\n\n${review.document.content}\n\n## Review record\n\n${JSON.stringify({ questions: review.questions, votes: review.votes, decision: review.decision }, null, 2)}`,
                      "council-dossier.md",
                    )
                  }
                >
                  <Download size={16} />
                  Export dossier
                </button>
                {!local && (
                  <button onClick={copyLink}>
                    <Copy size={16} />
                    Copy observer link
                  </button>
                )}
              </div>
              {watch && (
                <Suspense
                  fallback={
                    <div className="cr-scene-loading">
                      Preparing the Council chamber…
                    </div>
                  }
                >
                  <Chamber review={review} selected={seat} onSelect={setSeat} />
                </Suspense>
              )}
              <div className="cr-tabs" role="tablist" aria-label="Review views">
                {[
                  "questions",
                  "document",
                  "verdicts",
                  "schedule",
                  "access",
                ].map((item) => (
                  <button
                    key={item}
                    role="tab"
                    aria-selected={tab === item}
                    onClick={() => setTab(item)}
                  >
                    {item[0].toUpperCase() + item.slice(1)}
                  </button>
                ))}
              </div>
              {!local && review.status === "DELIBERATING" && canApprove && (
                <button disabled={busy} onClick={() => act("pause")}>
                  Pause deliberation
                </button>
              )}
              <section className="cr-content" role="tabpanel" aria-label={tab}>
                {tab === "questions" && (
                  <>
                    <div className="cr-section-heading">
                      <h3>The defence</h3>
                      <p>
                        Primary questions are supplied by the domain rubric.
                        Model deliberation begins after all seven have answers.
                      </p>
                    </div>
                    {["DRAFT", "WAITLISTED", "SCHEDULED"].includes(
                      review.status,
                    ) &&
                      canApprove && (
                        <button
                          className="cr-primary"
                          disabled={
                            busy ||
                            (review.schedule &&
                              new Date(review.schedule.at) > new Date())
                          }
                          onClick={() => act("start")}
                        >
                          {review.votes.length === 7
                            ? "Resume human review"
                            : "Open question round"}
                        </button>
                      )}
                    {review.questions.length > 0 && (
                      <>
                        <div className="cr-judges">
                          {review.pack.seats.map((s, i) => (
                            <button
                              key={s.id}
                              className={seat === i ? "selected" : ""}
                              onClick={() => setSeat(i)}
                            >
                              <span>{s.id}</span>
                              {s.role}
                            </button>
                          ))}
                        </div>
                        {review.questions
                          .filter((q) => q.seat === String(seat + 1))
                          .map((q) => (
                            <article className="cr-question" key={q.id}>
                              <span>
                                SEAT {q.seat} · {q.role}
                              </span>
                              <h3>{q.text}</h3>
                              {q.answer ? (
                                <blockquote>{q.answer.text}</blockquote>
                              ) : (
                                <p>Awaiting the presenter’s answer.</p>
                              )}
                              {review.status === "QUESTIONS" &&
                                ["chair", "presenter"].includes(
                                  review.my_role,
                                ) && (
                                  <>
                                    <textarea
                                      aria-label="Presenter answer"
                                      maxLength={4000}
                                      value={answer}
                                      onChange={(e) =>
                                        setAnswer(e.target.value)
                                      }
                                      placeholder="State the evidence, assumptions and limitations…"
                                    />
                                    <button
                                      disabled={busy || !answer.trim()}
                                      onClick={() =>
                                        act("answer", {
                                          question_id: q.id,
                                          text: answer,
                                        })
                                      }
                                    >
                                      Record answer
                                    </button>
                                  </>
                                )}
                            </article>
                          ))}
                        {review.questions
                          .filter((q) => !q.seat)
                          .map((q) => (
                            <article className="cr-question" key={q.id}>
                              <small>DEPARTMENT QUESTION</small>
                              <p>{q.text}</p>
                            </article>
                          ))}
                        {review.status === "QUESTIONS" &&
                          ["chair", "reviewer", "approver"].includes(
                            review.my_role,
                          ) && (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                act("question", { text: question });
                              }}
                            >
                              <label>
                                Department question
                                <textarea
                                  maxLength={4000}
                                  value={question}
                                  onChange={(e) => setQuestion(e.target.value)}
                                />
                              </label>
                              <button disabled={busy || !question.trim()}>
                                Add to question queue
                              </button>
                            </form>
                          )}
                        {review.status === "QUESTIONS" && canApprove && (
                          <button
                            className="cr-primary"
                            disabled={
                              busy ||
                              review.questions.some((q) => q.seat && !q.answer)
                            }
                            onClick={() => act("deliberate")}
                          >
                            {local
                              ? "Show demonstration verdicts"
                              : "Begin seven-judge deliberation"}
                          </button>
                        )}
                      </>
                    )}
                    {review.error && <p className="cr-error">{review.error}</p>}
                  </>
                )}
                {tab === "document" && (
                  <article className="aw-markdown cr-paper">
                    <button onClick={() => window.print()}>
                      Print / save PDF
                    </button>
                    <ReactMarkdown>{review.document.content}</ReactMarkdown>
                    <p className="cr-hash">
                      Revision fingerprint: {review.document_hash}
                    </p>
                  </article>
                )}
                {tab === "verdicts" && (
                  <>
                    <p>
                      These are advisory assessments, not proof certification or
                      an academic award. Risk and impact are not independently
                      measured.
                    </p>
                    {!review.votes.length && (
                      <p>No judge has submitted a verdict yet.</p>
                    )}
                    {review.votes.map((v) => (
                      <article className="cr-vote" key={v.seat}>
                        <header>
                          <h3>{v.role}</h3>
                          <span>{label(v.verdict)}</span>
                        </header>
                        <p>{v.summary}</p>
                        <div className="cr-rubric">
                          {Object.entries(v.scores).map(([key, value]) => (
                            <span key={key}>
                              {key}
                              <b>{value}/5</b>
                            </span>
                          ))}
                        </div>
                      </article>
                    ))}
                    {review.status === "AWAITING_HUMAN" && canApprove && (
                      <div className="cr-human">
                        <Gavel size={28} />
                        <h3>The final decision is yours.</h3>
                        <p>
                          Inspect the document and dissent before recording a
                          decision for this revision.
                        </p>
                        <div>
                          {["approve", "reject", "waitlist"].map((a) => (
                            <button
                              disabled={busy}
                              key={a}
                              onClick={() => setDecision(a)}
                            >
                              {a === "approve"
                                ? "Approve with gavel"
                                : a === "reject"
                                  ? "Reject"
                                  : "Waitlist"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {["APPROVED", "REJECTED", "WAITLISTED"].includes(
                      review.status,
                    ) &&
                      canApprove && (
                        <button onClick={() => act("archive")}>
                          Archive review
                        </button>
                      )}
                  </>
                )}
                {tab === "schedule" && (
                  <>
                    <h3>A moment for careful review.</h3>
                    <p>
                      Quick review reserves five minutes. Full review reserves
                      one hour. Calendar export creates a file for your
                      calendar; it does not send invitations.
                    </p>
                    {review.schedule && (
                      <div className="cr-question">
                        <h3>{new Date(review.schedule.at).toLocaleString()}</h3>
                        <p>
                          {review.schedule.kind} review ·{" "}
                          {review.schedule.minutes} minutes
                        </p>
                        <button onClick={exportCalendar}>
                          <CalendarClock size={16} />
                          Download calendar event
                        </button>
                      </div>
                    )}
                    {canApprove &&
                      ["DRAFT", "WAITLISTED", "AWAITING_HUMAN"].includes(
                        review.status,
                      ) && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!when) return;
                            const date = new Date(when);
                            if (date <= new Date()) {
                              setError("Choose a future review time.");
                              return;
                            }
                            act("schedule", {
                              at: date.toISOString(),
                              kind: slot,
                            });
                          }}
                        >
                          <label>
                            Local date and time
                            <input
                              type="datetime-local"
                              required
                              value={when}
                              onChange={(e) => setWhen(e.target.value)}
                            />
                          </label>
                          <label>
                            Review slot
                            <select
                              value={slot}
                              onChange={(e) => setSlot(e.target.value)}
                            >
                              <option value="full">
                                Full review · 60 minutes
                              </option>
                              <option value="quick">
                                Quick review · 5 minutes
                              </option>
                            </select>
                          </label>
                          <button disabled={busy} className="cr-primary">
                            Schedule review
                          </button>
                        </form>
                      )}
                  </>
                )}
                {tab === "access" && (
                  <>
                    <h3>Invite a perspective.</h3>
                    <p>
                      Review links require sign-in and an explicit role.
                      Observers cannot comment or approve. Only a chair can
                      change membership.
                    </p>
                    {local ? (
                      <p>
                        Invitations and audit export require an authenticated
                        server. This demonstration stays on your device.
                      </p>
                    ) : (
                      <>
                        {review.my_role === "chair" && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              act("invite", { identity, role: memberRole });
                            }}
                          >
                            <label>
                              Member workspace identity
                              <input
                                required
                                maxLength={200}
                                value={identity}
                                onChange={(e) => setIdentity(e.target.value)}
                              />
                            </label>
                            <label>
                              Review role
                              <select
                                value={memberRole}
                                onChange={(e) => setMemberRole(e.target.value)}
                              >
                                {[
                                  "observer",
                                  "reviewer",
                                  "presenter",
                                  "approver",
                                  "auditor",
                                ].map((r) => (
                                  <option key={r}>{r}</option>
                                ))}
                              </select>
                            </label>
                            <button disabled={busy || !identity.trim()}>
                              Grant review access
                            </button>
                          </form>
                        )}
                        {Object.entries(review.members || {}).map(
                          ([who, role]) => (
                            <p key={who}>
                              <code>{who}</code> · {role}
                              {review.my_role === "chair" && (
                                <button
                                  disabled={busy}
                                  onClick={() =>
                                    act("revoke", { identity: who })
                                  }
                                >
                                  Revoke access
                                </button>
                              )}
                            </p>
                          ),
                        )}
                        {["chair", "auditor"].includes(review.my_role) && (
                          <button
                            onClick={async () => {
                              try {
                                let data = await (
                                  await request(`/reviews/${review.id}/audit`)
                                ).json();
                                const events = [...data.events];
                                while (data.next_after !== null) {
                                  if (events.length >= 10000)
                                    throw Error(
                                      "This audit exceeds the browser export limit. Export additional pages through the audit API.",
                                    );
                                  data = await (
                                    await request(
                                      `/reviews/${review.id}/audit?after=${data.next_after}`,
                                    )
                                  ).json();
                                  events.push(...data.events);
                                }
                                download(
                                  JSON.stringify({ ...data, events }, null, 2),
                                  "council-audit.json",
                                );
                              } catch (e) {
                                setError(e.message);
                              }
                            }}
                          >
                            Export hashed audit record
                          </button>
                        )}
                      </>
                    )}
                  </>
                )}
              </section>
              <footer className="cr-footer">
                {local
                  ? "Illustrative review · no live agents or scientific verification"
                  : "Human-governed advisory review · model assessments may be wrong"}
              </footer>
            </>
          )}
        </main>
      </div>
      {decision && (
        <Modal
          title={`${decision[0].toUpperCase() + decision.slice(1)} this revision?`}
          subtitle={`Document v${review.document.revision} · ${review.document.title}`}
          onClose={() => setDecision(null)}
        >
          <p>
            This records your {local ? "demonstration" : "human"} decision
            against the reviewed document. It does not execute the document’s
            instructions.
          </p>
          <p className="cr-hash">{review.document_hash}</p>
          <button
            className="cr-primary"
            disabled={busy}
            onClick={() => act(decision)}
          >
            <Gavel size={18} />
            Record {decision}
          </button>
        </Modal>
      )}
    </div>
  );
}
