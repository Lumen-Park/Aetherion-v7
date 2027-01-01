import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, ChevronLeft, Copy } from "lucide-react";
import { errorText, tasksAPI } from "../api/client";
import useCouncil from "../hooks/useCouncil";
import useLoad from "../hooks/useLoad";
import { objectionText, sessionText } from "../lib/council";
import { isActive, MODES, STATUS, stepText, timeAgo } from "../lib/tasks";
import { ErrorState, LoadingState } from "./AsyncState";
import SeatArc from "./SeatArc";
import VoteList from "./VoteList";

function Decision({ id, onDone }) {
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const decide = async (decision) => {
    setSending(true);
    setError("");
    try {
      await tasksAPI.decide(id, decision, reason.trim());
      onDone();
    } catch (problem) {
      setError(errorText(problem));
      setSending(false);
    }
  };

  return (
    <section className="mb-10 rounded-lg border border-brass p-5 sm:p-6">
      <h2 className="section-title">Your decision</h2>
      <p className="mt-1 text-muted">
        The judges only give advice. You have the last word.
      </p>
      <label htmlFor="reason" className="mt-4 block text-sm">
        Why? This is saved in the audit log.
      </label>
      <input
        id="reason"
        className="field mt-1.5"
        value={reason}
        maxLength={500}
        onChange={(event) => setReason(event.target.value)}
      />
      {error && (
        <p role="alert" className="mt-3 text-no">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          className="btn-primary"
          disabled={sending || !reason.trim()}
          onClick={() => decide("approve")}
        >
          Accept
        </button>
        <button
          className="btn-danger"
          disabled={sending || !reason.trim()}
          onClick={() => decide("reject")}
        >
          Reject
        </button>
      </div>
    </section>
  );
}

function Result({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // no clipboard on plain http, you can still select the text
    }
  };
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="section-title">Result</h2>
        <button className="btn-secondary" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="max-h-[36rem] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-deep p-5 text-[13.5px] leading-relaxed">
        {text}
      </pre>
    </section>
  );
}

function Details({ id }) {
  const {
    data: task,
    error,
    reload,
  } = useLoad(
    () => tasksAPI.get(id),
    (latest) => (!latest || isActive(latest) ? 2000 : 0),
  );
  const { session: live } = useCouncil();
  const session = live?.task_id === id ? live : task?.council;
  const voting = isActive(task) && Boolean(session && !session.verdict);

  // the vote ends a moment before the task does
  const verdict = live?.task_id === id && live.verdict?.verdict;
  useEffect(() => {
    if (verdict) reload();
  }, [verdict, reload]);

  if (error && !task) return <ErrorState message={error} onRetry={reload} />;
  if (!task) return <LoadingState label="Loading the task" />;

  return (
    <>
      <h1 className="max-w-3xl break-words font-display text-3xl leading-tight">
        {task.goal}
      </h1>
      <p className="mb-9 mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-muted">
        <span className="flex items-center gap-2 text-ink" role="status">
          <i
            className={`h-2.5 w-2.5 rounded-full ${isActive(task) ? "animate-pulse" : ""}`}
            style={{ background: STATUS[task.status]?.color }}
          />
          {voting ? "The judge panel is voting" : stepText(task)}
        </span>
        <span>{MODES[task.mode]?.label || task.mode}</span>
        <span>Started {timeAgo(task.created_at)}</span>
      </p>
      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {task.status === "review" && <Decision id={id} onDone={reload} />}
          {task.result ? (
            <Result text={task.result} />
          ) : (
            <p className="text-muted">
              {isActive(task)
                ? "The result shows up here. You can leave this page, the task keeps going."
                : "There is no saved result. Results are kept for a week."}
            </p>
          )}
        </div>
        <section>
          <SeatArc {...session} live={voting} className="mx-auto max-w-60" />
          <p className="mt-4 text-center text-lg font-semibold">
            {objectionText(session)}
          </p>
          <p className="mb-5 text-center text-muted">
            {session
              ? sessionText(session)
              : "The judge panel votes at the end."}
          </p>
          {session && <VoteList {...session} live={voting} />}
        </section>
      </div>
    </>
  );
}

export default function TaskDetails() {
  const { id } = useParams();
  return (
    <>
      <Link
        to="/tasks"
        className="mb-6 inline-flex items-center gap-1 text-muted hover:text-ink"
      >
        <ChevronLeft size={17} aria-hidden="true" /> All tasks
      </Link>
      <Details key={id} id={id} />
    </>
  );
}
