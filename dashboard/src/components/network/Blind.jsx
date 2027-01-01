import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Check,
  Copy,
  Download,
  Feather,
  FileUp,
  Lock,
  RefreshCw,
} from "lucide-react";
import { blindAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import {
  answerFrom,
  checksText,
  fileHash,
  nameOf,
  RESULTS,
  resultText,
  SHARED,
  stateText,
  STEPS,
} from "../../lib/blind";
import { ErrorState, LoadingState } from "../AsyncState";
import { Field, Problem, Time, useAction, Words } from "./parts";

const EXCHANGE_EVERY = 20000;

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  // browsers have no clipboard on plain http
  if (!navigator.clipboard)
    return (
      <textarea
        className="field min-h-28 break-all text-sm"
        aria-label={label}
        value={text}
        onFocus={(event) => event.target.select()}
        readOnly
      />
    );
  return (
    <button
      type="button"
      className="btn-secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check size={17} /> : <Copy size={17} />}
      {copied ? "Copied" : label}
    </button>
  );
}

/** Opens a file from another group. */
function FileButton({ onDone }) {
  const input = useRef(null);
  const { busy, error, run } = useAction(onDone);
  const open = ({ target }) => {
    const [file] = target.files;
    target.value = "";
    if (!file) return;
    run(async () => {
      let data;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw Error("That file isn't readable.");
      }
      return blindAPI.takeFile(data);
    });
  };
  return (
    <span>
      <button
        type="button"
        className="btn-secondary"
        disabled={busy}
        onClick={() => input.current.click()}
      >
        <FileUp size={17} aria-hidden="true" /> Open their file
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        aria-label="File from another group"
        className="sr-only"
        tabIndex={-1}
        onChange={open}
      />
      <Problem text={error} />
    </span>
  );
}

const Fingerprint = ({ value }) => (
  <code className="whitespace-nowrap text-sm text-muted">{value}</code>
);

/* --- groups --------------------------------------------------------------- */

function OneField({ label, hint, button, onSend, ...input }) {
  const [value, setValue] = useState("");
  const { busy, error, run } = useAction();
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (await run(() => onSend(value.trim()))) setValue("");
      }}
    >
      <Field label={label} hint={hint}>
        <span className="flex flex-wrap gap-2">
          <input
            className="field min-w-52 flex-1"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            {...input}
          />
          <button className="btn-primary" disabled={busy || !value.trim()}>
            {button}
          </button>
        </span>
      </Field>
      <Problem text={error} />
    </form>
  );
}

function Groups({ us, groups, can, reload }) {
  const [added, setAdded] = useState(null);
  const { error, run } = useAction(reload);
  return (
    <section className="mt-11 max-w-3xl">
      <h2 className="section-title mb-3">Groups</h2>
      <div className="panel p-5">
        <p className="flex flex-wrap items-baseline gap-x-3">
          <b className="font-semibold">{us.name}</b>
          <span className="text-sm text-muted">your group</span>
          <Fingerprint value={us.fingerprint} />
        </p>
        <p className="mb-4 mt-2 text-sm text-muted">
          Send your card to the other group, and add theirs. There's nothing
          secret in it.
        </p>
        <CopyButton text={us.card} label="Copy our card" />
      </div>
      {groups.length > 0 && (
        <ul className="panel mt-4">
          {groups.map((group) => (
            <li
              key={group.key}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 first:border-0"
            >
              <span className="min-w-0">
                <b className="mr-3 break-words font-semibold">{group.name}</b>
                <Fingerprint value={group.fingerprint} />
                <span className="block text-sm text-muted">
                  {group.address ? (
                    <>
                      {group.address}
                      {group.seen_at && (
                        <>
                          , last exchange <Time at={group.seen_at} />
                        </>
                      )}
                    </>
                  ) : (
                    "No address, you send each other files"
                  )}
                </span>
              </span>
              {can.manage && (
                <button
                  className="btn-secondary"
                  onClick={() => run(() => blindAPI.removeGroup(group.key))}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Problem text={error} />
      {can.manage && (
        <div className="mt-5">
          <OneField
            label="Add a group"
            hint="Paste the card they sent you."
            placeholder="asch-group:..."
            button="Add"
            onSend={async (card) => {
              setAdded((await blindAPI.addGroup(card)).data);
              reload();
            }}
          />
          {added && (
            <p role="status" className="mt-3">
              Added {added.name}. Call them and read this to each other:{" "}
              <b className="whitespace-nowrap">{added.fingerprint}</b>. If it's
              not the same, someone changed the card on the way.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/* --- the list ------------------------------------------------------------- */

export function BlindChecks() {
  const navigate = useNavigate();
  const { data, error, reload } = useLoad(blindAPI.overview, 15000);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading blind checks" />;
  const { us, groups, checks, can } = data;
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Blind checks</h1>
          <p className="page-subtitle">
            Groups test the same claim without seeing each other's answers
            first.
          </p>
        </div>
        {us.name && can.answer && (
          <div className="flex flex-wrap gap-2">
            <FileButton
              onDone={({ claim }) => navigate(`/network/blind/${claim}`)}
            />
            {groups.length > 0 && (
              <Link to="/network/blind/new" className="btn-primary">
                Make a claim
              </Link>
            )}
          </div>
        )}
      </div>
      {checks.length > 0 ? (
        <ul className="panel overflow-hidden">
          {checks.map((check) => (
            <li key={check.id} className="border-t border-line first:border-0">
              <Link
                to={`/network/blind/${check.id}`}
                className="block px-5 py-4 hover:bg-tint"
              >
                <b className="block break-words font-semibold">{check.title}</b>
                <span
                  className={`mt-1 block text-sm ${check.todo ? "font-semibold text-brass" : "text-muted"}`}
                >
                  {stateText(check)}
                </span>
                <span className="block text-sm text-muted">
                  {check.groups.map((group) => group.name).join(", ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ol className="grid max-w-2xl gap-3">
          {STEPS.map(([name, text], i) => (
            <li key={name} className="flex gap-4">
              <span className="college-number">{i + 1}</span>
              <span>
                <b className="font-semibold">{name}</b>
                <span className="block text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {us.name ? (
        <Groups us={us} groups={groups} can={can} reload={reload} />
      ) : (
        <section className="mt-11 max-w-xl">
          {can.manage ? (
            <OneField
              label="What's your group called?"
              hint="Like your lab, class or university. The other groups see it."
              maxLength={80}
              button="Start"
              onSend={async (name) => {
                await blindAPI.rename(name);
                reload();
              }}
            />
          ) : (
            <p className="text-muted">
              An admin has to give your group a name first.
            </p>
          )}
        </section>
      )}
    </>
  );
}

/* --- a new claim ------------------------------------------------------------ */

export function NewBlindCheck() {
  const navigate = useNavigate();
  const { data, error: loadError } = useLoad(blindAPI.overview);
  const [form, setForm] = useState({ title: "", claim: "", method: "" });
  const [picked, setPicked] = useState([]);
  const { busy, error, run } = useAction(({ id }) =>
    navigate(`/network/blind/${id}`),
  );
  const set = (name) => (event) =>
    setForm((old) => ({ ...old, [name]: event.target.value }));
  if (loadError && !data) return <ErrorState message={loadError} />;
  if (!data) return <LoadingState label="Loading your groups" />;
  return (
    <form
      className="max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => blindAPI.newClaim({ ...form, groups: picked }));
      }}
    >
      <h1 className="page-title mb-2">Make a claim</h1>
      <p className="page-subtitle mb-7">
        You can't change it after you send it, so everyone tests the same thing.
      </p>
      <div className="grid gap-5">
        <Field label="Title">
          <input
            className="field"
            value={form.title}
            onChange={set("title")}
            maxLength={200}
            required
          />
        </Field>
        <Field
          label="The claim"
          hint="One sentence that can be wrong. Say what, how much and compared to what."
        >
          <textarea
            className="field min-h-20 resize-y"
            value={form.claim}
            onChange={set("claim")}
            maxLength={2000}
            placeholder="Basil grows at least 20% taller in three weeks with 12 hours of light a day than with 6."
            required
          />
        </Field>
        <Field
          label="How to test it"
          hint="So exact that another group can do it without asking you. When does the claim hold, and when not?"
        >
          <textarea
            className="field min-h-48 resize-y"
            value={form.method}
            onChange={set("method")}
            maxLength={8000}
            required
          />
        </Field>
        <fieldset>
          <legend className="font-semibold">Who tests it?</legend>
          <p className="mb-2 text-sm text-muted">Your group does too.</p>
          <div className="flex flex-wrap gap-2">
            {data.groups.map(({ key, name }) => (
              <button
                key={key}
                type="button"
                className="college-chip"
                aria-pressed={picked.includes(key)}
                onClick={() =>
                  setPicked((old) =>
                    old.includes(key)
                      ? old.filter((item) => item !== key)
                      : [...old, key],
                  )
                }
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <Problem text={error} />
      <button className="btn-primary mt-8" disabled={busy || !picked.length}>
        Send the claim
      </button>
    </form>
  );
}

/* --- one blind check ------------------------------------------------------ */

const EMPTY = {
  result: "",
  text: "",
  effect: "",
  size: "",
  data: "",
  data_hash: null,
  people: "",
  code: "",
  model: "",
  funding: "",
};

function AnswerForm({ check, reload }) {
  const [form, setForm] = useState(EMPTY);
  const [sure, setSure] = useState(false);
  const [file, setFile] = useState("");
  const { busy, error, run } = useAction(reload);
  const put = (name, value) => setForm((old) => ({ ...old, [name]: value }));
  const text = (name, more) => (
    <input
      className="field"
      value={form[name]}
      onChange={(event) => put(name, event.target.value)}
      {...more}
    />
  );
  return (
    <form
      className="college-turn mt-9"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => blindAPI.lock(check.id, answerFrom(form)));
      }}
    >
      <h2 className="section-title">Your group's answer</h2>
      <p className="mb-5 mt-1 text-muted">
        Test it first. Nobody sees this before every group locked its answer.
      </p>
      <div className="grid gap-5">
        <fieldset>
          <legend className="mb-2 font-semibold">What did you find?</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(RESULTS).map(([id, { label }]) => (
              <label key={id} className="college-chip">
                <input
                  type="radio"
                  name="result"
                  className="sr-only"
                  checked={form.result === id}
                  onChange={() => put("result", id)}
                  required
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          label="What did you do, and what came out?"
          hint="Also what went wrong, and what you did differently."
        >
          <textarea
            className="field min-h-36 resize-y"
            value={form.text}
            onChange={(event) => put("text", event.target.value)}
            maxLength={8000}
            required
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="The number, if there is one">
            {text("effect", {
              maxLength: 300,
              placeholder: "27% taller, 95% CI 15 to 39",
            })}
          </Field>
          <Field label="How many did you measure?">
            {text("size", { type: "number", min: 1, placeholder: "40" })}
          </Field>
        </div>
      </div>
      <h3 className="section-title mt-8">What did you use?</h3>
      <p className="mb-5 mt-1 text-muted">
        Two groups with the same data or people can make the same mistake. So
        Asch compares this, and it's locked too. Be honest: the others can read
        it later.
      </p>
      <div className="grid gap-5">
        <Field
          label="Data"
          hint="If it's your own, put your group's name in it, so it isn't mixed up with another group's. If not, give its name or DOI."
        >
          {text("data", {
            maxLength: 300,
            placeholder: "Plants of Elm group, December 2026",
            required: true,
          })}
        </Field>
        <Field
          label="The data file, if you want"
          hint="It stays on this computer. Asch only notes its fingerprint, so you see if another group used the same file."
        >
          <input
            type="file"
            className="block w-full text-sm"
            onChange={async ({ target }) => {
              const [chosen] = target.files;
              put("data_hash", chosen ? await fileHash(chosen) : null);
              setFile(chosen?.name || "");
            }}
          />
          {file && (
            <span className="mt-1 block text-sm text-muted" role="status">
              {file} has the fingerprint {form.data_hash?.slice(0, 12)}...
            </span>
          )}
        </Field>
        <Field
          label="People"
          hint="Everyone who worked on it, with commas between them. The other groups can read the names."
        >
          {text("people", { maxLength: 3000 })}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Analysis code from someone else">
            {text("code", {
              maxLength: 300,
              placeholder: "Leave empty if none",
            })}
          </Field>
          <Field label="AI model that helped">
            {text("model", {
              maxLength: 120,
              placeholder: "Leave empty if none",
            })}
          </Field>
        </div>
        <Field label="Who paid for it?">
          {text("funding", {
            maxLength: 1000,
            placeholder: "Leave empty if nobody",
          })}
        </Field>
      </div>
      <label className="mt-6 flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1"
          checked={sure}
          onChange={(event) => setSure(event.target.checked)}
        />
        We're done testing. We know we can't change this answer any more.
      </label>
      <Problem text={error} />
      <button className="btn-primary mt-5" disabled={busy || !sure}>
        <Lock size={17} aria-hidden="true" /> Lock our answer
      </button>
    </form>
  );
}

/** As many parts as there are checks, filled as far as they're independent. */
const Meter = ({ value, most }) => (
  <span
    className="blind-meter"
    role="img"
    aria-label={`${checksText(value)} out of ${most}`}
  >
    {Array.from({ length: most }, (_, i) => (
      <i key={i}>
        <b style={{ width: `${Math.min(Math.max(value - i, 0), 1) * 100}%` }} />
      </i>
    ))}
  </span>
);

function Outcome({ check }) {
  const { outcome, groups } = check;
  const counted = groups.filter((group) => group.counts).length;
  if (!counted) return null;
  return (
    <section className="panel mt-8 p-6 sm:p-7">
      {outcome.results.map((item) => (
        <div key={item.result} className="mb-7 last:mb-0">
          <p className="font-display text-2xl leading-snug">
            {resultText(item, counted)}
          </p>
          <p className="mb-3 mt-1 text-muted">
            That counts as {checksText(item.independent)}.
          </p>
          <Meter value={item.independent} most={counted} />
        </div>
      ))}
      {outcome.results.length > 1 && (
        <p className="mt-6">
          They don't agree, and that's worth a lot. Read both answers: what did
          they do differently?
        </p>
      )}
      {outcome.links.length > 0 ? (
        <ul className="mt-6 grid gap-2 border-t border-line pt-5">
          {outcome.links.flatMap(({ groups: pair, shared }) =>
            Object.entries(shared).map(([what, about]) => (
              <li key={pair.join() + what}>
                <b className="font-semibold">{SHARED[what]}:</b>{" "}
                {pair.map((key) => nameOf(check, key)).join(" and ")}{" "}
                <span className="text-muted">({about})</span>
              </li>
            )),
          )}
        </ul>
      ) : (
        counted > 1 && (
          <p className="mt-6 border-t border-line pt-5 text-muted">
            As far as they say, these groups share nothing that matters.
          </p>
        )
      )}
    </section>
  );
}

const Detail = ({ label, children }) =>
  children ? (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  ) : null;

function Answer({ group }) {
  const { answer } = group;
  return (
    <>
      <p className="mt-3 font-semibold">{RESULTS[answer.result].label}</p>
      <Words className="mt-2">{answer.text}</Words>
      <dl className="mt-4 grid gap-3">
        <Detail label="Number">{answer.effect}</Detail>
        <Detail label="Measured">{answer.size}</Detail>
        <Detail label="Data">{answer.data}</Detail>
        <Detail label="People">{answer.people.join(", ")}</Detail>
        <Detail label="Code from someone else">{answer.code}</Detail>
        <Detail label="AI model">{answer.model}</Detail>
        <Detail label="Paid by">{answer.funding.join(", ")}</Detail>
      </dl>
    </>
  );
}

const groupState = (group, ready) => {
  if (group.problem) return group.problem + " It doesn't count.";
  if (group.answer) return "";
  if (group.locked)
    return ready ? "Hasn't opened its answer yet" : "Locked its answer";
  return ready ? "Never answered" : "Still testing";
};

function GroupCard({ group, ready, mine }) {
  const shown = mine && !group.answer ? { ...group, answer: mine } : group;
  const state = groupState(group, ready);
  return (
    <li className="panel min-w-0 p-5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <b className="min-w-0 break-words font-semibold">
          {group.name}
          {group.us && <span className="text-muted"> (you)</span>}
        </b>
        <Fingerprint value={group.fingerprint} />
      </p>
      {state && (
        <p
          className={`mt-2 flex items-center gap-2 ${group.problem ? "text-no" : "text-muted"}`}
        >
          {group.locked && !group.problem && (
            <Lock size={15} aria-hidden="true" />
          )}
          {state}
        </p>
      )}
      {shown.answer && <Answer group={shown} />}
    </li>
  );
}

function ShareForm({ check, reload }) {
  const others = check.groups.filter((group) => !group.us);
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState(others[0].key);
  const [what, setWhat] = useState("data");
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction(() => {
    setOpen(false);
    setNote("");
    reload();
  });
  if (!open)
    return (
      <button className="btn-secondary" onClick={() => setOpen(true)}>
        <Feather size={17} aria-hidden="true" /> We share something
      </button>
    );
  return (
    <form
      className="panel w-full max-w-2xl p-5"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => blindAPI.share(check.id, { other, what, note: note.trim() }));
      }}
    >
      <p className="mb-4 text-muted">
        Did you find something in common that the answers don't say? Write it
        down. It lowers the count, and that makes the rest worth more.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="With">
          <select
            className="field"
            value={other}
            onChange={(event) => setOther(event.target.value)}
          >
            {others.map((group) => (
              <option key={group.key} value={group.key}>
                {group.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What">
          <select
            className="field"
            value={what}
            onChange={(event) => setWhat(event.target.value)}
          >
            {Object.entries(SHARED).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="mt-4">
        <Field label="Explain it">
          <input
            className="field"
            value={note}
            maxLength={1000}
            onChange={(event) => setNote(event.target.value)}
            required
          />
        </Field>
      </div>
      <Problem text={error} />
      <div className="mt-4 flex gap-2">
        <button className="btn-primary" disabled={busy || !note.trim()}>
          Write it down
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

async function download(check) {
  const { data } = await blindAPI.file(check.id);
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  const name = check.title.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40);
  Object.assign(document.createElement("a"), {
    href: url,
    download: `blind-check-${name}.json`,
  }).click();
  URL.revokeObjectURL(url);
}

/** Talk to the other servers now and then while the page is open. */
function useExchange(active, reload) {
  const [problems, setProblems] = useState([]);
  const [busy, setBusy] = useState(false);
  const now = useRef(() => {});
  now.current = async () => {
    setBusy(true);
    try {
      const { data } = await blindAPI.exchange();
      setProblems(data.problems);
      if (data.new) reload();
    } catch {
      setProblems([]); // the page already says when our own server is gone
    }
    setBusy(false);
  };
  useEffect(() => {
    if (!active) return undefined;
    now.current();
    const timer = setInterval(() => now.current(), EXCHANGE_EVERY);
    return () => clearInterval(timer);
  }, [active]);
  return { problems, busy, now: () => now.current() };
}

export function BlindCheck() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(async () => {
    const [check, all] = await Promise.all([
      blindAPI.one(id),
      blindAPI.overview(),
    ]);
    return { data: { check: check.data, ...all.data } };
  }, 10000);
  const addresses = data?.groups.some((group) => group.address);
  const live = useExchange(Boolean(addresses && data?.can.answer), reload);
  // tell the others right away what we did
  const done = () => {
    if (addresses) live.now();
    return reload();
  };
  const closing = useAction(done);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading the blind check" />;
  const { check, can } = data;
  const missing = check.groups.length - check.locked;
  return (
    <article>
      <h1 className="page-title max-w-3xl break-words">{check.title}</h1>
      <p className="page-subtitle" role="status">
        {stateText(check)}. Made by {nameOf(check, check.by)},{" "}
        <Time at={check.at} />
      </p>
      <section className="mt-8 max-w-3xl">
        <Words className="border-l-2 border-line pl-5 font-display text-xl leading-snug">
          {check.claim}
        </Words>
        <details className="mt-5" open={check.todo}>
          <summary className="cursor-pointer font-semibold">
            How to test it
          </summary>
          <Words className="mt-2 text-muted">{check.method}</Words>
        </details>
      </section>

      {check.outcome && <Outcome check={check} />}
      {check.todo && can.answer && <AnswerForm check={check} reload={done} />}

      <h2 className="section-title mb-4 mt-10">The groups</h2>
      <ul className="grid gap-4 md:grid-cols-2">
        {check.groups.map((group) => (
          <GroupCard
            key={group.key}
            group={group}
            ready={check.ready}
            mine={group.us && check.my_answer}
          />
        ))}
      </ul>
      {check.two_closes && (
        <p className="mt-4 text-no">
          {nameOf(check, check.by)} closed this check twice in different ways.
        </p>
      )}

      {can.answer && (
        <section className="mt-10">
          <h2 className="section-title">Send and receive</h2>
          <p className="mb-4 mt-1 max-w-2xl text-muted">
            {addresses
              ? "Asch asks the other servers while this page is open. You can also send each other the file."
              : "Send the other group this file after every step, and open the one they send back."}{" "}
            The file never has an answer that isn't open yet.
          </p>
          <div className="flex flex-wrap items-start gap-2">
            <button className="btn-secondary" onClick={() => download(check)}>
              <Download size={17} aria-hidden="true" />
              {check.ready ? "Save the proof" : "Save the file for them"}
            </button>
            <FileButton onDone={reload} />
            {addresses && (
              <button
                className="btn-secondary"
                disabled={live.busy}
                onClick={live.now}
              >
                <RefreshCw size={17} aria-hidden="true" /> Ask now
              </button>
            )}
            {check.ready && <ShareForm check={check} reload={done} />}
          </div>
          {live.problems.map((text) => (
            <Problem key={text} text={text} />
          ))}
          {check.ours && !check.ready && check.locked > 1 && missing > 0 && (
            <div className="mt-6">
              <button
                className="btn-secondary"
                disabled={closing.busy}
                onClick={() => closing.run(() => blindAPI.close(check.id))}
              >
                Open without the {missing === 1 ? "last group" : "others"}
              </button>
              <Problem text={closing.error} />
            </div>
          )}
        </section>
      )}
    </article>
  );
}
