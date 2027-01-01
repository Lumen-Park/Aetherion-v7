import React, { lazy, Suspense, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useParams } from "react-router-dom";
import { Box, Check } from "lucide-react";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import {
  DECISIONS,
  ENDINGS,
  forRoom,
  HOLDS_UP,
  objectionText,
  stepNumber,
  STEPS,
  whereText,
} from "../../lib/colleges";
import { niceName } from "../../lib/seats";
import { ErrorState, LoadingState } from "../AsyncState";
import SeatArc from "../SeatArc";
import VoteList from "../VoteList";
import {
  Field,
  PersonLine,
  PersonName,
  Problem,
  Time,
  useAction,
  Words,
  WriteBox,
} from "./parts";
import PickPeople from "./PickPeople";

const Chamber = lazy(() => import("../CouncilChamber"));
const JUDGES = [
  "Critic",
  "Security",
  "Alignment",
  "Constraint",
  "Evaluator",
  "Documentation",
  "AschPrime",
];

function Steps({ stage }) {
  const at = stepNumber(stage);
  return (
    <ol className="college-steps">
      {STEPS.map(([name, label, hint], i) => (
        <li
          key={name}
          title={hint}
          aria-current={i === at ? "step" : undefined}
          className={i < at ? "is-done" : ""}
        >
          <span className="college-number">
            {i < at && stage !== "stopped" ? (
              <Check size={15} aria-label="Done" />
            ) : (
              i + 1
            )}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** Radio buttons that look like chips. */
const Choice = ({ legend, options, value, onChange }) => (
  <fieldset>
    <legend className="mb-2 font-semibold">{legend}</legend>
    <div className="flex flex-wrap gap-2">
      {Object.entries(options).map(([id, label]) => (
        <label key={id} className="college-chip">
          <input
            type="radio"
            className="sr-only"
            checked={value === id}
            onChange={() => onChange(id)}
          />
          {label}
        </label>
      ))}
    </div>
  </fieldset>
);

// --- your own step ---------------------------------------------------------
function CheckForm({ college, path, done }) {
  const [form, setForm] = useState({ holds_up: "", text: "", objection: "" });
  const { busy, error, run } = useAction(done);
  const set = (name) => (event) =>
    setForm((old) => ({ ...old, [name]: event.target.value }));
  const send = (event) => {
    event.preventDefault();
    run(() => networkAPI.post(`${path}/check`, { college, ...form }));
  };
  return (
    <form onSubmit={send} className="grid gap-5">
      <div>
        <h2 className="section-title">Your check for {college}</h2>
        <p className="text-muted">
          You see what the other two wrote when all three are done. You can't
          change yours after you send it.
        </p>
      </div>
      <Choice
        legend="Does it hold up?"
        options={Object.fromEntries(
          Object.entries(HOLDS_UP).map(([id, [label]]) => [id, label]),
        )}
        value={form.holds_up}
        onChange={(holds_up) => setForm((old) => ({ ...old, holds_up }))}
      />
      <Field label="What did you check, and what did you find?">
        <textarea
          className="field min-h-28 resize-y"
          value={form.text}
          onChange={set("text")}
          minLength={10}
          maxLength={8000}
          required
        />
      </Field>
      <Field
        label={
          form.holds_up === "no"
            ? "Your objection"
            : "Objection, if you have one"
        }
        hint="Something seriously wrong. Nobody can remove it, and every judge has to answer it."
      >
        <textarea
          className="field min-h-20 resize-y"
          value={form.objection}
          onChange={set("objection")}
          maxLength={4000}
          required={form.holds_up === "no"}
        />
      </Field>
      <Problem text={error} />
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-primary"
          disabled={busy || !form.holds_up || form.text.trim().length < 10}
        >
          Send my check
        </button>
        <button
          type="button"
          className="btn-secondary"
          disabled={busy}
          onClick={() =>
            run(() => networkAPI.post(`${path}/decline`, { college }))
          }
        >
          I can't do this one
        </button>
      </div>
    </form>
  );
}

function SummaryForm({ path, done }) {
  const [form, setForm] = useState({ agree: "", disagree: "" });
  const { busy, error, run } = useAction(done);
  const set = (name) => (event) =>
    setForm((old) => ({ ...old, [name]: event.target.value }));
  const send = (event) => {
    event.preventDefault();
    run(() => networkAPI.post(`${path}/summary`, form));
  };
  return (
    <form onSubmit={send} className="grid gap-5">
      <div>
        <h2 className="section-title">Sum up the checks</h2>
        <p className="text-muted">
          You're the president. The judges get every objection as it was
          written, so you don't have to repeat them.
        </p>
      </div>
      <Field label="What do the colleges agree on?">
        <textarea
          className="field min-h-24 resize-y"
          value={form.agree}
          onChange={set("agree")}
          maxLength={8000}
          required
        />
      </Field>
      <Field
        label="What do they disagree on?"
        hint={'If they don\'t, write "nothing".'}
      >
        <textarea
          className="field min-h-24 resize-y"
          value={form.disagree}
          onChange={set("disagree")}
          maxLength={8000}
          required
        />
      </Field>
      <Problem text={error} />
      <button
        className="btn-primary justify-self-start"
        disabled={busy || !form.agree.trim() || !form.disagree.trim()}
      >
        Send it to the judges
      </button>
    </form>
  );
}

function DecideForm({ path, done, objections }) {
  const [decision, setDecision] = useState("");
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction(done);
  const right = objections.filter(
    (item) => item.answers.filter((answer) => answer.holds).length > 3,
  ).length;
  const send = (event) => {
    event.preventDefault();
    run(() => networkAPI.post(`${path}/decide`, { decision, reason }));
  };
  return (
    <form onSubmit={send} className="grid gap-5">
      <div>
        <h2 className="section-title">You decide</h2>
        <p className="text-muted">
          The judges only give advice. Read the objections first.
          {right > 0 &&
            ` Most judges say ${right === 1 ? "one of them is" : `${right} of them are`} right.`}
        </p>
      </div>
      <Choice
        legend="Your decision"
        options={DECISIONS}
        value={decision}
        onChange={setDecision}
      />
      <Field label="Why?" hint="Everyone in this review can read it.">
        <textarea
          className="field min-h-20 resize-y"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          minLength={3}
          maxLength={4000}
          required
        />
      </Field>
      <Problem text={error} />
      <button
        className="btn-primary justify-self-start"
        disabled={busy || !decision || reason.trim().length < 3}
      >
        Save my decision
      </button>
    </form>
  );
}

function AskJudges({ path, done }) {
  const { busy, error, run } = useAction(done);
  return (
    <>
      <h2 className="section-title">The judges aren't done</h2>
      <p className="mb-4 text-muted">
        They go on where they stopped. What they already said stays.
      </p>
      <button
        className="btn-primary"
        disabled={busy}
        onClick={() => run(() => networkAPI.post(`${path}/judges`))}
      >
        Ask the judges
      </button>
      <Problem text={error} />
    </>
  );
}

function FindPeople({ review, path, done }) {
  const { busy, error, run } = useAction(done);
  return (
    <>
      <h2 className="section-title">Find more reviewers</h2>
      <p className="text-muted">
        Fill the empty places in the list below.{" "}
        {review.ai_reviewer
          ? "An AI can take one place per college. It's always marked as AI."
          : "For an AI reviewer, install qwen3.5:9b in Ollama. It passed our test."}{" "}
        {review.ai_note}
      </p>
      {review.ai_reviewer && (
        <button
          className="btn-secondary mt-4"
          disabled={busy || review.running}
          onClick={() => run(() => networkAPI.post(`${path}/ai`))}
        >
          Let {review.ai_reviewer} take one place per college
        </button>
      )}
      <Problem text={error} />
    </>
  );
}

function YourStep({ step, review, path, done }) {
  const forms = {
    check: <CheckForm college={step.college} path={path} done={done} />,
    president: <SummaryForm path={path} done={done} />,
    judges: <AskJudges path={path} done={done} />,
    decide: (
      <DecideForm path={path} done={done} objections={review.objections} />
    ),
    people: <FindPeople review={review} path={path} done={done} />,
  };
  return <section className="college-turn">{forms[step.step]}</section>;
}

// --- what happened so far --------------------------------------------------
const Who = ({ item }) =>
  item.model ? (
    <span>
      <b className="font-semibold">{item.model}</b>{" "}
      <span className="net-ai">AI reviewer</span>
    </span>
  ) : item.person ? (
    <PersonLine person={item.person} />
  ) : (
    <span className="text-muted">Empty place</span>
  );

function Place({ place, canFill, path, done }) {
  const [open, setOpen] = useState(false);
  const { error, run } = useAction(async () => {
    setOpen(false);
    await done();
  });
  const [label, , color] = HOLDS_UP[place.holds_up] || [];
  const state = place.skipped
    ? "Didn't check it"
    : place.done
      ? label || "Done"
      : place.person && "Not done yet";
  return (
    <li className="border-t border-line py-3.5">
      <div className="flex items-baseline justify-between gap-4">
        <Who item={place} />
        <span className="flex flex-none items-baseline gap-3 text-sm">
          <span
            className={label ? "font-semibold" : "text-muted"}
            style={color && { color: `var(${color})` }}
          >
            {state}
          </span>
          {canFill && !place.done && !place.skipped && (
            <button
              className="underline"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              {place.person ? "Replace" : "Find someone"}
            </button>
          )}
        </span>
      </div>
      {place.note && <p className="mt-1 text-sm text-muted">{place.note}</p>}
      {place.text && <Words className="mt-1">{place.text}</Words>}
      {open && (
        <div className="mt-3">
          <PickPeople
            label="New reviewer"
            picked={[]}
            onChange={([person]) =>
              run(() =>
                networkAPI.put(`${path}/places/${place.id}`, {
                  person: person.id,
                }),
              )
            }
          />
        </div>
      )}
      <Problem text={error} />
    </li>
  );
}

const Part = ({ part }) => (
  <details className="border-t border-line py-3">
    <summary className="cursor-pointer">
      What {niceName(part.agent)} wrote <span className="net-ai">AI agent</span>
    </summary>
    <Words className="mt-2">{part.text}</Words>
  </details>
);

function College({ college, canFill, path, done }) {
  return (
    <section className="panel px-5 pb-2 pt-4" aria-label={college.name}>
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h3 className="text-lg font-semibold">{college.name}</h3>
        {!college.done && (
          <span className="text-sm text-muted">
            {college.places.filter((place) => place.done).length} of 3
          </span>
        )}
      </div>
      {college.parts.map((part, i) => (
        <Part key={i} part={part} />
      ))}
      <ul>
        {college.places.map((place) => (
          <Place
            key={place.id}
            place={place}
            canFill={canFill}
            path={path}
            done={done}
          />
        ))}
      </ul>
    </section>
  );
}

const Work = ({ review }) => (
  <section>
    <h2 className="section-title mb-3">The work</h2>
    <div className="panel net-text p-5">
      <ReactMarkdown>{review.body}</ReactMarkdown>
    </div>
    <p className="mt-2 text-sm text-muted">
      Sent in by <PersonName person={review.owner} />
    </p>
  </section>
);

const Objection = ({ item }) => (
  <li className="net-objection panel p-5">
    <p>
      <Who item={item} />{" "}
      <span className="text-sm text-muted">for {item.college}</span>
    </p>
    <Words className="mt-2">{item.text}</Words>
    {item.answers.length ? (
      <details className="mt-3">
        <summary className="cursor-pointer font-semibold">
          {objectionText(item)}
        </summary>
        <ul className="mt-2">
          {item.answers.map((answer) => (
            <li key={answer.judge} className="border-t border-line py-3">
              <b className="font-semibold">{niceName(answer.judge)}</b>{" "}
              <span className="text-muted">
                says it's {answer.holds ? "right" : "wrong"} ({answer.model})
              </span>
              <Words>{answer.text}</Words>
            </li>
          ))}
        </ul>
      </details>
    ) : (
      <p className="mt-3 text-muted">{objectionText(item)}</p>
    )}
  </li>
);

function Owner({ review, path, done }) {
  const { busy, error, run } = useAction(done);
  const [choosing, setChoosing] = useState(false);
  if (!review.mine || review.stage in ENDINGS) return null;
  const early = ["checking", "president"].includes(review.stage);
  return (
    <section>
      <h2 className="section-title mb-3">Your review</h2>
      <div className="flex flex-wrap items-start gap-2">
        {review.can_go_on && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => run(() => networkAPI.post(`${path}/go-on`))}
          >
            Go on without the missing checks
          </button>
        )}
        {early && !choosing && (
          <button className="btn-secondary" onClick={() => setChoosing(true)}>
            Change the president
          </button>
        )}
        <WriteBox
          button="Stop this review"
          label="Why do you stop it?"
          hint="Everyone in it can read this. You can't undo it."
          minLength={3}
          send="Stop it"
          onSend={async (reason) => {
            await networkAPI.post(`${path}/stop`, { reason });
            done();
          }}
        />
      </div>
      {choosing && early && (
        <div className="mt-4 max-w-xl">
          <PickPeople
            label="New president"
            picked={[]}
            onChange={([person]) =>
              run(async () => {
                await networkAPI.put(`${path}/president`, {
                  person: person.id,
                });
                setChoosing(false);
              })
            }
          />
        </div>
      )}
      <Problem text={error} />
    </section>
  );
}

export default function CollegeReview() {
  const { id } = useParams();
  const path = `/colleges/${id}`;
  const {
    data: review,
    error,
    reload,
  } = useLoad(
    () => networkAPI.get(path),
    (latest) => (latest?.stage in ENDINGS ? 0 : latest?.running ? 2000 : 6000),
  );
  const [room, setRoom] = useState(false);
  const [seat, setSeat] = useState(0);

  if (error && !review) return <ErrorState message={error} onRetry={reload} />;
  if (!review) return <LoadingState label="Loading the review" />;
  const votes = review.votes.map((vote) => ({ ...vote, agent: vote.judge }));
  const judging = review.stage === "judges" && review.running;
  const ending = ENDINGS[review.stage];
  // a reviewer needs the work first, everyone else has read it already
  const checking = review.todo.some((step) => step.step === "check");
  return (
    <article className="grid grid-cols-[minmax(0,1fr)] gap-9">
      <header>
        <h1 className="page-title break-words">{review.title}</h1>
        <p className="page-subtitle break-words">{review.question}</p>
        <Steps stage={review.stage} />
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <p role="status" className="text-lg font-semibold">
            {whereText(review)}
          </p>
          <button
            className="btn-secondary"
            aria-pressed={room}
            onClick={() => setRoom(!room)}
          >
            <Box size={16} aria-hidden="true" />
            {room ? "Close the 3D room" : "See it in 3D"}
          </button>
        </div>
        {ending && <Words className="mt-2">{review.reason}</Words>}
        <Problem text={review.judges_error} />
      </header>

      {room && (
        <Suspense fallback={<LoadingState label="Opening the room" />}>
          <div>
            <Chamber
              review={forRoom(review, JUDGES)}
              selected={seat}
              onSelect={setSeat}
            />
            <p className="mt-3 text-center text-muted">
              {niceName(JUDGES[seat])}:{" "}
              {review.votes.find((vote) => vote.judge === JUDGES[seat])
                ?.reasoning || "no vote yet"}
            </p>
            {review.colleges.length > 6 && (
              <p className="mt-2 text-center text-sm text-muted">
                {review.colleges
                  .map((college, i) => `${i + 1} ${college.name}`)
                  .join(", ")}
              </p>
            )}
          </div>
        </Suspense>
      )}

      {checking && <Work review={review} />}
      {review.todo.map((step) => (
        <YourStep
          key={`${step.step} ${step.college}`}
          step={step}
          review={review}
          path={path}
          done={reload}
        />
      ))}

      {review.objections.length > 0 && (
        <section>
          <h2 className="section-title mb-3">Objections</h2>
          <ul className="grid gap-3">
            {review.objections.map((item) => (
              <Objection key={item.id} item={item} />
            ))}
          </ul>
        </section>
      )}

      {(votes.length > 0 || judging) && (
        <section>
          <h2 className="section-title mb-1">The judges</h2>
          <p className="mb-4 text-muted">
            These are AI. They can all be wrong together.
          </p>
          <SeatArc
            judges={JUDGES}
            votes={votes}
            live={judging}
            className="mx-auto mb-4 max-w-xs"
          />
          <VoteList judges={JUDGES} votes={votes} live={judging} />
        </section>
      )}

      <section>
        <h2 className="section-title mb-1">President</h2>
        <PersonLine person={review.president} />
        {review.agree && (
          <dl className="mt-3 grid gap-3">
            <div>
              <dt className="font-semibold">They agree</dt>
              <dd>
                <Words>{review.agree}</Words>
              </dd>
            </div>
            <div>
              <dt className="font-semibold">They disagree</dt>
              <dd>
                <Words>{review.disagree}</Words>
              </dd>
            </div>
          </dl>
        )}
      </section>

      <section>
        <h2 className="section-title mb-3">Colleges</h2>
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {review.colleges.map((college) => (
            <College
              key={college.name}
              college={college}
              canFill={review.mine && review.stage === "checking"}
              path={path}
              done={reload}
            />
          ))}
        </div>
        {review.other_parts.map((part, i) => (
          <Part key={i} part={part} />
        ))}
      </section>

      {!checking && <Work review={review} />}

      <Owner review={review} path={path} done={reload} />

      <details>
        <summary className="section-title cursor-pointer">
          The clerk's log
        </summary>
        {!review.intact && (
          <p role="alert" className="mt-2 text-no">
            Someone changed this log in the database.
          </p>
        )}
        <ol className="mt-3">
          {review.log.map((line, i) => (
            <li
              key={i}
              className="flex items-baseline justify-between gap-4 border-t border-line py-2.5"
            >
              <span className="min-w-0 break-words">
                {line.person && <PersonName person={line.person} />} {line.text}
              </span>
              <Time at={line.at} />
            </li>
          ))}
        </ol>
      </details>
    </article>
  );
}
