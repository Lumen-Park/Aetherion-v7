import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Feather } from "lucide-react";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { OUTCOMES, RECORD_KINDS, RECORD_STATUS } from "../../lib/network";
import { niceName } from "../../lib/seats";
import { ErrorState, LoadingState } from "../AsyncState";
import black from "../../brand/wax-black.webp";
import green from "../../brand/wax-green.webp";
import SeatArc from "../SeatArc";
import VoteList from "../VoteList";
import {
  Field,
  PersonLine,
  PersonName,
  Problem,
  Status,
  Time,
  useAction,
  Words,
  WriteBox,
} from "./parts";

const JUDGES = [
  "Critic",
  "Security",
  "Alignment",
  "Constraint",
  "Evaluator",
  "Documentation",
  "AschPrime",
];

// green: other people checked it, which doesn't mean it's true. Broken and
// black: it no longer counts.
const SEALS = {
  reviewed: [green, "Reviewed by independent people"],
  reproduced: [green, "Reviewed by independent people"],
  withdrawn: [black, "Withdrawn"],
};

/** Links in the evidence are clickable, the rest is plain text. */
const Evidence = ({ text }) => (
  <p className="whitespace-pre-wrap break-words">
    {text.split(/(https?:\/\/\S+)/).map((part, i) =>
      i % 2 ? (
        <a
          key={i}
          href={part}
          target="_blank"
          rel="noreferrer noopener"
          className="break-all underline"
        >
          {part}
        </a>
      ) : (
        part
      ),
    )}
  </p>
);

function Objection({ item, record, reload }) {
  const { busy, error, run } = useAction(reload);
  const close = (outcome) =>
    run(() => networkAPI.post(`/objections/${item.id}/close`, { outcome }));
  const canAnswer =
    item.replies.length > 0 && (item.judge ? !record.i_am_author : item.mine);
  return (
    <li className="net-objection panel p-5">
      <div className="flex items-baseline justify-between gap-4">
        <span className="min-w-0">
          {item.judge ? (
            <>
              <b className="font-semibold">{niceName(item.judge)}</b>{" "}
              <span className="net-ai">AI judge</span>
            </>
          ) : (
            <PersonLine person={item.person} />
          )}
        </span>
        <b
          className={`flex-none text-sm font-semibold ${item.outcome === "open" ? "text-feather" : "text-muted"}`}
        >
          {OUTCOMES[item.outcome]}
        </b>
      </div>
      <Words className="mt-2">{item.reason}</Words>
      <p className="mt-1 text-sm text-muted">
        About version {item.revision}, <Time at={item.at} />
        {item.closed_by && `. Closed by ${item.closed_by.name}`}
      </p>
      {item.replies.map((reply) => (
        <div key={reply.at} className="mt-4 border-l border-line pl-4">
          <p className="text-sm">
            <PersonName person={reply.person} /> <Time at={reply.at} />
          </p>
          <Words>{reply.text}</Words>
        </div>
      ))}
      <div className="mt-4 flex flex-wrap gap-2">
        <WriteBox
          button="Reply"
          label="Your reply"
          send="Send reply"
          onSend={async (text) => {
            await networkAPI.post(`/objections/${item.id}/replies`, { text });
            reload();
          }}
        />
        {item.outcome === "open" && record.i_am_author && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => close("upheld")}
          >
            They're right
          </button>
        )}
        {item.outcome === "open" && canAnswer && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => close("answered")}
          >
            This is answered
          </button>
        )}
      </div>
      <Problem text={error} />
    </li>
  );
}

function Judges({ record, reload }) {
  const { busy, error, run } = useAction(reload);
  const newest = record.revisions[0].number;
  const votes = record.votes
    .filter((vote) => vote.revision === newest)
    .map((vote) => ({ ...vote, agent: vote.judge }));
  const reading = record.judges_reading;
  if (!votes.length && !reading && !record.i_am_author) return null;
  return (
    <section>
      <h2 className="section-title mb-1">What the judges say</h2>
      <p className="mb-4 max-w-2xl text-muted">
        These are AI comments on version {newest}. They can be wrong together,
        and they can't change the status.
      </p>
      {(votes.length > 0 || reading) && (
        <>
          <SeatArc
            judges={JUDGES}
            votes={votes}
            live={reading}
            className="mx-auto mb-4 max-w-52"
          />
          <VoteList judges={JUDGES} votes={votes} live={reading} />
        </>
      )}
      <Problem text={error || record.judges_error} />
      {record.i_am_author && !reading && votes.length < JUDGES.length && (
        <button
          className="btn-secondary mt-3"
          disabled={busy}
          onClick={() =>
            run(() => networkAPI.post(`/records/${record.id}/judges`))
          }
        >
          {votes.length ? "Ask the missing judges" : "Ask the seven judges"}
        </button>
      )}
    </section>
  );
}

function Revise({ record, reload }) {
  const [open, setOpen] = useState(false);
  const newest = record.revisions[0];
  const [form, setForm] = useState({});
  const { busy, error, run } = useAction(() => {
    setOpen(false);
    reload();
  });
  const set = (name) => (event) =>
    setForm((old) => ({ ...old, [name]: event.target.value }));
  if (!open)
    return (
      <button
        className="btn-secondary"
        onClick={() => {
          setForm({ body: newest.body, evidence: newest.evidence, note: "" });
          setOpen(true);
        }}
      >
        Write a new version
      </button>
    );
  return (
    <form
      className="grid w-full gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => networkAPI.post(`/records/${record.id}/revisions`, form));
      }}
    >
      <Field label="Your work">
        <textarea
          className="field min-h-64 resize-y"
          value={form.body}
          onChange={set("body")}
          required
        />
      </Field>
      <Field label="Evidence">
        <textarea
          className="field min-h-20 resize-y"
          value={form.evidence}
          onChange={set("evidence")}
        />
      </Field>
      <Field label="What changed?" hint="The old version stays visible.">
        <input
          className="field"
          value={form.note}
          onChange={set("note")}
          required
        />
      </Field>
      <Problem text={error} />
      <div className="flex gap-2">
        <button className="btn-primary" disabled={busy}>
          Save version {newest.number + 1}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setOpen(false)}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function Attempt({ record, reload }) {
  const [same, setSame] = useState(true);
  const [link, setLink] = useState("");
  return (
    <WriteBox
      button="I tried to repeat it"
      label="What did you do, and what came out?"
      send="Share attempt"
      onSend={async (text) => {
        await networkAPI.post(`/records/${record.id}/attempts`, {
          same,
          link: link.trim(),
          text,
        });
        reload();
      }}
    >
      <div className="mt-3 grid gap-3">
        <Field label="Link to your data or code">
          <input
            className="field"
            type="url"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder="https://"
            required
          />
        </Field>
        <label className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={same}
            onChange={(event) => setSame(event.target.checked)}
          />
          I got the same result
        </label>
      </div>
    </WriteBox>
  );
}

function AuthorTools({ record, reload }) {
  const navigate = useNavigate();
  const { busy, error, run } = useAction(reload);
  const draft = record.status === "draft";
  const agreed = record.authors.filter((author) => author.agreed).length;
  if (record.status === "withdrawn") return null;
  return (
    <section className="border-t border-line pt-6">
      <div className="flex flex-wrap gap-2">
        {draft && (
          <button
            className="btn-primary"
            disabled={busy}
            onClick={() =>
              run(() => networkAPI.post(`/records/${record.id}/agree`))
            }
          >
            {record.authors.length === 1 ? "Publish" : "I agree to publish"}
          </button>
        )}
        <Revise record={record} reload={reload} />
        {draft && record.authors.length > 1 && (
          <button
            className="btn-danger"
            disabled={busy}
            onClick={() =>
              run(
                () => networkAPI.delete(`/records/${record.id}/author`),
                () => navigate("/network/library"),
              )
            }
          >
            Remove my name
          </button>
        )}
        {!draft && (
          <WriteBox
            button="Withdraw"
            label="Why don't you stand by it anymore?"
            hint="Everyone can read this. The record stays visible."
            send="Withdraw record"
            minLength={10}
            onSend={async (reason) => {
              await networkAPI.post(`/records/${record.id}/withdraw`, {
                reason,
              });
              reload();
            }}
          />
        )}
      </div>
      {draft && (
        <p className="mt-3 text-sm text-muted">
          {record.authors.length > 1 &&
            `${agreed} of ${record.authors.length} authors agreed. `}
          Once it's public it can't be made private again, and its objections
          come along.
        </p>
      )}
      <Problem text={error} />
    </section>
  );
}

export default function Record() {
  const { id } = useParams();
  const {
    data: record,
    error,
    reload,
  } = useLoad(
    () => networkAPI.get(`/records/${id}`),
    (latest) => (latest?.judges_reading ? 2500 : 10000),
  );
  const [version, setVersion] = useState(null);
  const save = useAction(reload);
  if (error && !record) return <ErrorState message={error} onRetry={reload} />;
  if (!record) return <LoadingState label="Opening the record" />;

  const newest = record.revisions[0];
  const shown =
    record.revisions.find((item) => item.number === version) || newest;
  const draft = record.status === "draft";
  const active = !draft && record.status !== "withdrawn";
  const canObject = draft || (active && !record.i_am_author);
  const outsider = active && !record.i_am_author;

  return (
    <article>
      <header className="mb-7">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="text-sm text-muted">
            {RECORD_KINDS[record.kind]} in {record.field}
            {record.room && (
              <>
                , from{" "}
                <Link
                  className="underline"
                  to={`/network/rooms/${record.room.id}`}
                >
                  {record.room.title}
                </Link>
              </>
            )}
          </p>
          <Status value={record.status} />
        </div>
        <h1 className="page-title mt-1 break-words">{record.title}</h1>
        <p className="mt-3 max-w-3xl break-words text-[19px] leading-snug text-muted">
          {record.question}
        </p>
        <p className="mt-2 text-sm text-muted">
          {RECORD_STATUS[record.status][1]}
        </p>
        {record.withdrawn_by && (
          <Words className="mt-3 border-l-2 border-line pl-4">
            {record.withdrawn_by.name} withdrew it on{" "}
            {new Date(record.withdrawn_at * 1000).toLocaleDateString(
              undefined,
              {
                dateStyle: "long",
              },
            )}
            : {record.withdrawn_reason}
          </Words>
        )}
      </header>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="grid min-w-0 content-start gap-9">
          <section>
            {shown !== newest && (
              <p className="mb-4 border-l-2 border-maybe pl-4">
                This is old version {shown.number}.{" "}
                <button className="underline" onClick={() => setVersion(null)}>
                  Show the newest
                </button>
              </p>
            )}
            <div className="net-text">
              {/* no images: they'd load from other people's servers */}
              <ReactMarkdown disallowedElements={["img"]}>
                {shown.body}
              </ReactMarkdown>
            </div>
            <h2 className="section-title mb-2 mt-7">Evidence</h2>
            {shown.evidence ? (
              <Evidence text={shown.evidence} />
            ) : (
              <p className="text-muted">The authors didn't add any.</p>
            )}
          </section>

          {record.i_am_author && (
            <AuthorTools record={record} reload={reload} />
          )}

          <section>
            <h2 className="section-title mb-3 flex items-center gap-2">
              <Feather size={20} className="text-feather" aria-hidden="true" />
              Objections
            </h2>
            {!record.objections.length && (
              <p className="mb-4 text-muted">
                Nobody objected. That doesn't mean it's right.
              </p>
            )}
            <ul className="mb-4 grid gap-3">
              {record.objections.map((item) => (
                <Objection
                  key={item.id}
                  item={item}
                  record={record}
                  reload={reload}
                />
              ))}
            </ul>
            {canObject && (
              <WriteBox
                button="Object"
                label="What's wrong with it, and why?"
                hint="It can be answered, but it can't be deleted. If this is a draft, your objection becomes public when the draft does."
                send="Object"
                minLength={10}
                onSend={async (reason) => {
                  await networkAPI.post(`/records/${id}/objections`, {
                    reason,
                  });
                  reload();
                }}
              />
            )}
          </section>

          <Judges record={record} reload={reload} />

          {!draft && (
            <section>
              <h2 className="section-title mb-3">Checked by others</h2>
              {!record.reviews.length && !record.attempts.length && (
                <p className="mb-4 text-muted">Nobody checked it yet.</p>
              )}
              <ul className="mb-4 grid gap-3">
                {record.attempts.map((item) => (
                  <li key={`a${item.at}`} className="panel p-5">
                    <b className="font-semibold">
                      {item.same ? "Got the same result" : "Got another result"}
                    </b>
                    <Words className="mt-1">{item.text}</Words>
                    <Evidence text={item.link} />
                    <p className="mt-2 text-sm text-muted">
                      <PersonLine person={item.person} />, version{" "}
                      {item.revision}
                    </p>
                  </li>
                ))}
                {record.reviews.map((item) => (
                  <li key={item.id} className="panel p-5">
                    <Words>{item.text}</Words>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-muted">
                        Review by <PersonLine person={item.person} />, version{" "}
                        {item.revision}
                        {item.useful > 0 && `, useful for ${item.useful}`}
                      </p>
                      {!item.mine && !item.i_found_useful && (
                        <button
                          className="btn-secondary"
                          onClick={() =>
                            save.run(() =>
                              networkAPI.put(`/reviews/${item.id}/useful`),
                            )
                          }
                        >
                          Useful
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {outsider && (
                <div className="flex flex-wrap gap-2">
                  {!record.was_in_room && (
                    <WriteBox
                      button="Write a review"
                      label="Your review"
                      hint="What did you check, and what did you find? Your name is on it."
                      send="Publish review"
                      minLength={40}
                      onSend={async (text) => {
                        await networkAPI.post(`/records/${id}/reviews`, {
                          text,
                        });
                        reload();
                      }}
                    />
                  )}
                  <Attempt record={record} reload={reload} />
                </div>
              )}
            </section>
          )}
        </div>

        <aside className="grid content-start gap-7">
          {SEALS[record.status] && (
            <figure className="w-[150px]">
              <img
                src={SEALS[record.status][0]}
                alt=""
                width="150"
                height="150"
              />
              <figcaption className="mt-2 text-center text-sm">
                {SEALS[record.status][1]}
              </figcaption>
            </figure>
          )}
          <section>
            <h2 className="section-title mb-2">Authors</h2>
            <ul className="grid gap-2">
              {record.authors.map((author) => (
                <li key={author.id}>
                  <PersonLine person={author} />
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-muted">{record.licence}</p>
          </section>
          <section>
            <h2 className="section-title mb-2">Versions</h2>
            <ol className="grid gap-2">
              {record.revisions.map((item) => (
                <li key={item.number}>
                  <button
                    className="text-left hover:underline"
                    aria-current={item === shown}
                    onClick={() => setVersion(item.number)}
                  >
                    <b className="font-semibold">Version {item.number}</b>{" "}
                    <Time at={item.at} />
                    <span className="block text-sm text-muted">
                      {item.note || "First version"}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
          {!draft && (
            <button
              className="btn-secondary w-fit"
              disabled={save.busy}
              onClick={() =>
                save.run(() =>
                  record.saved
                    ? networkAPI.delete(`/records/${id}/saved`)
                    : networkAPI.put(`/records/${id}/saved`),
                )
              }
            >
              {record.saved ? "Remove from library" : "Save to library"}
            </button>
          )}
          <Problem text={save.error} />
        </aside>
      </div>
    </article>
  );
}
