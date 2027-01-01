import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Feather } from "lucide-react";
import { errorText } from "../../api/client";
import { about, RECORD_KINDS, RECORD_STATUS } from "../../lib/network";
import { timeAgo } from "../../lib/tasks";

/** Runs one request at a time and keeps its error. */
export function useAction(done) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (request, after = done) => {
    setBusy(true);
    setError("");
    try {
      const reply = await request();
      await after?.(reply?.data);
      return true;
    } catch (problem) {
      setError(errorText(problem));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export const Problem = ({ text }) =>
  text ? (
    <p role="alert" className="mt-3 text-no">
      {text}
    </p>
  ) : null;

export const Time = ({ at }) => (
  <time
    dateTime={new Date(at * 1000).toISOString()}
    title={new Date(at * 1000).toLocaleString()}
    className="whitespace-nowrap text-sm text-muted"
  >
    {timeAgo(at)}
  </time>
);

export const PersonName = ({ person }) =>
  person.left ? (
    <span className="text-muted">{person.name}</span>
  ) : (
    <Link
      to={`/network/people/${person.id}`}
      className="font-semibold hover:underline"
    >
      {person.name}
    </Link>
  );

/** Name and place. Nobody checks places yet, so it says who claims it. */
export const PersonLine = ({ person }) => (
  <span className="min-w-0 break-words">
    <PersonName person={person} />
    {!person.left && (
      <span className="text-sm text-muted"> {about(person)}</span>
    )}
  </span>
);

export function Status({ value }) {
  const [label, hint, color] = RECORD_STATUS[value];
  return (
    <span
      title={hint}
      className="inline-flex flex-none items-center gap-1.5 text-sm font-semibold"
      style={{ color: `var(${color})` }}
    >
      {value === "disputed" && <Feather size={14} aria-hidden="true" />}
      {label}
    </span>
  );
}

export const RecordRow = ({ record }) => (
  <li className="border-t border-line first:border-0">
    <Link
      to={`/network/records/${record.id}`}
      className="block px-5 py-4 hover:bg-white/5"
    >
      <span className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 break-words font-semibold">
          {record.title}
        </span>
        <Status value={record.status} />
      </span>
      <span className="mt-1 block text-sm text-muted">
        {RECORD_KINDS[record.kind]} in {record.field}, by{" "}
        {record.authors.map((author) => author.name).join(", ")}
      </span>
    </Link>
  </li>
);

export const RecordList = ({ records }) => (
  <ul className="panel overflow-hidden">
    {records.map((record) => (
      <RecordRow key={record.id} record={record} />
    ))}
  </ul>
);

export const Words = ({ children, className = "" }) => (
  <p className={`whitespace-pre-wrap break-words ${className}`}>{children}</p>
);

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="font-semibold">{label}</span>
      {hint && <span className="block text-sm text-muted">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

/** A button that opens a small form with one text box. */
export function WriteBox({
  open: startsOpen = false,
  button,
  label,
  hint,
  send,
  onSend,
  minLength = 1,
  primary = false,
  children,
}) {
  const [open, setOpen] = useState(startsOpen);
  const [text, setText] = useState("");
  const { busy, error, run } = useAction();
  if (!open)
    return (
      <button
        type="button"
        className={primary ? "btn-primary" : "btn-secondary"}
        onClick={() => setOpen(true)}
      >
        {button}
      </button>
    );
  const submit = async (event) => {
    event.preventDefault();
    const sent = await run(() => onSend(text.trim()));
    if (!sent) return;
    setText("");
    setOpen(startsOpen);
  };
  return (
    <form onSubmit={submit} className="w-full">
      <Field label={label} hint={hint}>
        <textarea
          className="field min-h-24 resize-y"
          value={text}
          minLength={minLength}
          autoFocus={!startsOpen}
          onChange={(event) => setText(event.target.value)}
          required
        />
      </Field>
      {children}
      <Problem text={error} />
      <div className="mt-3 flex gap-2">
        <button
          className="btn-primary"
          disabled={busy || text.trim().length < minLength}
        >
          {send}
        </button>
        {!startsOpen && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setOpen(false)}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
