import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, ChevronLeft, Copy } from "lucide-react";
import { errorText, tasksAPI } from "../api/client";
import useCouncil from "../hooks/useCouncil";
import useLoad from "../hooks/useLoad";
import useView from "../hooks/useView";
import { hidesVotes, VIEWS, viewText, withView } from "../lib/view";
import {
  isActive,
  isLoading,
  MODES,
  STATUS,
  stepText,
  timeAgo,
} from "../lib/tasks";
import { ErrorState, LoadingState } from "./AsyncState";
import PanelResult from "./PanelResult";
import SeatArc from "./SeatArc";
import VoteList from "./VoteList";

/** Your own view comes first, because it's easy to follow a group. */
const ShowVotes = ({ className, onChoose }) => (
  <button
    className={`${className} min-h-11 text-sm text-muted underline decoration-line underline-offset-4 hover:text-ink`}
    onClick={() => onChoose("looked")}
  >
    Show me the votes first
  </button>
);

function YourView({ onChoose }) {
  return (
    <section className="rounded-lg border border-brass p-5 sm:p-6">
      <h2 className="section-title">What do you think?</h2>
      <p className="mt-1 text-muted">
        Read the result, then say what you think. After that you see how the
        judges voted, and you decide.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        {Object.entries(VIEWS).map(([view, label]) => (
          <button
            key={view}
            className="btn-secondary"
            onClick={() => onChoose(view)}
          >
            {label}
          </button>
        ))}
      </div>
      <ShowVotes className="mt-3" onChoose={onChoose} />
    </section>
  );
}

function Decision({ id, view, onDone }) {
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const decide = async (decision) => {
    setSending(true);
    setError("");
    try {
      await tasksAPI.decide(id, decision, withView(view, reason));
      onDone();
    } catch (problem) {
      setError(errorText(problem));
      setSending(false);
    }
  };

  return (
    <section className="rounded-lg border border-brass p-5 sm:p-6">
      <h2 className="section-title">Your decision</h2>
      <p className="mt-1 text-muted">
        {viewText(view)} The judges only give advice. You have the last word.
      </p>
      <label htmlFor="reason" className="mt-4 block text-sm">
        Why? This is saved in the audit log, with what you said before.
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
    (latest) => (isLoading(latest) ? 2000 : 0),
  );
  const { session: live } = useCouncil();
  const session = live?.task_id === id ? live : task?.council;
  const [view, choose] = useView(id);
  const voting = isActive(task) && Boolean(session && !session.verdict);

  // the vote ends a moment before the task does
  const verdict = live?.task_id === id && live.verdict?.verdict;
  useEffect(() => {
    if (verdict) reload();
  }, [verdict, reload]);

  if (error && !task) return <ErrorState message={error} onRetry={reload} />;
  if (!task) return <LoadingState label="Loading the task" />;

  const hidden = hidesVotes(task.status, view);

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
      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          {task.result ? (
            <Result text={task.result} />
          ) : (
            <p className="text-muted">
              {isActive(task)
                ? "The result shows up here. You can leave this page, the task keeps going."
                : isLoading(task)
                  ? "No result yet."
                  : "There is no saved result. Results are kept for a week."}
            </p>
          )}
        </div>
        <section
          className={`lg:row-span-2 ${hidden ? "max-lg:order-last" : ""}`}
        >
          {session ? (
            <PanelResult
              session={session}
              live={voting}
              hidden={hidden}
              size="max-w-60"
            />
          ) : (
            <>
              <SeatArc className="mx-auto max-w-60" />
              <p className="mt-5 text-center text-muted">
                The judge panel votes at the end.
              </p>
            </>
          )}
          {/* at the end this is under "What do you think?" */}
          {session && hidden && task.status !== "review" && (
            <ShowVotes className="mx-auto mt-3 block" onChoose={choose} />
          )}
          {session && !hidden && (
            <div className="mt-6">
              <VoteList {...session} live={voting} />
            </div>
          )}
        </section>
        {task.status === "review" && (
          <div className="min-w-0">
            {hidden ? (
              <YourView onChoose={choose} />
            ) : (
              <Decision id={id} view={view} onDone={reload} />
            )}
          </div>
        )}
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
