import React, { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useOutletContext,
  useSearchParams,
} from "react-router-dom";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { STEPS, notPicked, whereText, withPeople } from "../../lib/colleges";
import { niceName } from "../../lib/seats";
import { ErrorState, LoadingState } from "../AsyncState";
import { Field, Problem, useAction } from "./parts";
import PickPeople from "./PickPeople";

const ReviewRow = ({ review }) => (
  <li className="border-t border-line first:border-0">
    <Link
      to={`/network/colleges/${review.id}`}
      className="block px-5 py-4 hover:bg-tint"
    >
      <span className="flex items-baseline justify-between gap-4">
        <b className="min-w-0 break-words font-semibold">{review.title}</b>
        {review.todo.length > 0 && (
          <span className="flex-none text-sm font-semibold text-brass">
            Your turn
          </span>
        )}
      </span>
      <span className="mt-1 block text-sm text-muted">
        {whereText(review)}. {review.checks} of {review.places} checks done,{" "}
        {review.colleges.join(", ")}
      </span>
    </Link>
  </li>
);

export function CollegeReviews() {
  const { data, error, reload } = useLoad(
    () => networkAPI.get("/colleges"),
    10000,
  );
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">College reviews</h1>
        <Link to="/network/colleges/new" className="btn-primary">
          Start a review
        </Link>
      </div>
      {error && !data && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <LoadingState label="Loading reviews" />}
      {data?.reviews.length > 0 && (
        <ul className="panel overflow-hidden">
          {data.reviews.map((review) => (
            <ReviewRow key={review.id} review={review} />
          ))}
        </ul>
      )}
      {data && !data.reviews.length && (
        <>
          <p className="mb-5 max-w-2xl">
            Let people from different fields check your work before you trust
            it. It goes like this:
          </p>
          <ol className="grid max-w-2xl gap-3">
            {STEPS.map(([stage, name, text], i) => (
              <li key={stage} className="flex gap-4">
                <span className="college-number">{i + 1}</span>
                <span>
                  <b className="font-semibold">{name}</b>
                  <span className="block text-muted">{text}</span>
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
    </>
  );
}

const EMPTY = { title: "", question: "", body: "" };

export function NewCollegeReview() {
  const { me } = useOutletContext();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: options, error: loadError } = useLoad(() =>
    networkAPI.get("/colleges/options"),
  );
  // what it's about: "" is pasted text, else "chat/document" or "record"
  const [from, setFrom] = useState(
    params.get("chat") ? `${params.get("chat")}/${params.get("document")}` : "",
  );
  const [work, setWork] = useState(EMPTY);
  const [parts, setParts] = useState([]);
  const [chosen, setChosen] = useState({}); // college -> people
  const [president, setPresident] = useState([]);
  const known = useRef({}); // people who know each field
  const touched = useRef(false); // don't change what they picked
  const newest = useRef(0);
  const loading = useAction();
  const sending = useAction((review) =>
    navigate(`/network/colleges/${review.id}`),
  );

  const source = (value = from) => {
    if (!value) return {};
    const [chat, document] = value.split("/");
    return document ? { chat, document } : { record: value };
  };

  const suggest = async (value, { title, question, body }) => {
    const text = [title, question, body].join(" ").trim().slice(0, 70000);
    if (!text) return;
    const turn = ++newest.current;
    const { data } = await networkAPI.post("/colleges/fit", {
      ...source(value),
      text,
    });
    if (turn !== newest.current) return; // a newer answer is on its way
    known.current = data.people;
    if (!touched.current)
      setChosen(
        Object.fromEntries(
          data.colleges.map((name) => [name, data.people[name]]),
        ),
      );
  };

  const load = (value) => {
    setFrom(value);
    setParts([]);
    loading.run(async () => {
      if (!value) return;
      const { data } = await networkAPI.post("/colleges/work", source(value));
      const { title, question, body } = data;
      setWork({ title, question: question.slice(0, 4000), body });
      setParts(data.parts || []);
      await suggest(value, data);
    });
  };
  useEffect(() => {
    if (from) load(from);
    // only once, when you come from a chat
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (name) => (event) =>
    setWork((old) => ({ ...old, [name]: event.target.value }));
  const suggestNow = () => loading.run(() => suggest(from, work));
  const toggle = (name) => {
    touched.current = true;
    setChosen(({ [name]: people, ...rest }) =>
      people ? rest : { ...rest, [name]: notPicked(rest, known.current[name]) },
    );
  };
  const names = Object.keys(chosen);
  const places = names.length * 3;
  const filled = Object.values(chosen).flat().length;

  const start = (event) => {
    event.preventDefault();
    sending.run(() =>
      networkAPI.post("/colleges", {
        ...work,
        ...source(),
        colleges: names.map((name) => ({
          name,
          people: chosen[name].map((person) => person.id),
        })),
        president: president[0]?.id,
      }),
    );
  };

  if (loadError && !options) return <ErrorState message={loadError} />;
  if (!options) return <LoadingState label="Loading your work" />;
  return (
    <form onSubmit={start} className="max-w-3xl">
      <h1 className="page-title mb-6">Start a college review</h1>
      {me.alone && (
        <p className="mb-6 text-maybe">
          You need other people for this. Nobody can check their own work.
        </p>
      )}
      <div className="grid gap-5">
        <Field label="What should they check?">
          <select
            className="field"
            value={from}
            onChange={(event) => load(event.target.value)}
          >
            <option value="">Text I write here</option>
            {options.documents.length > 0 && (
              <optgroup label="From your chats">
                {options.documents.map((item) => (
                  <option key={item.id} value={`${item.chat}/${item.id}`}>
                    {item.chat_title}: {item.title}
                  </option>
                ))}
              </optgroup>
            )}
            {options.records.length > 0 && (
              <optgroup label="Your records">
                {options.records.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        <Field label="Title">
          <input
            className="field"
            value={work.title}
            onChange={set("title")}
            maxLength={240}
            required
          />
        </Field>
        <Field label="Question" hint="What does the work try to answer?">
          <textarea
            className="field min-h-20 resize-y"
            value={work.question}
            onChange={set("question")}
            onBlur={suggestNow}
            maxLength={4000}
            required
          />
        </Field>
        <Field
          label="The work"
          hint="You can't change it after you start, so everyone reads the same."
        >
          <textarea
            className="field min-h-48 resize-y"
            value={work.body}
            onChange={set("body")}
            onBlur={suggestNow}
            maxLength={60000}
            required
          />
        </Field>
        {parts.length > 0 && (
          <p className="text-muted">
            {parts.map((part) => niceName(part.agent)).join(", ")} worked on
            this. Asch adds what they wrote.
          </p>
        )}
        <Problem text={loading.error} />
      </div>

      <fieldset className="mt-9">
        <legend className="section-title">Colleges</legend>
        <p className="mb-3 text-muted">
          Asch picks the ones that fit your text. Change them if you want.
        </p>
        <div className="flex flex-wrap gap-2">
          {options.colleges.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={name in chosen}
              className="college-chip"
              onClick={() => toggle(name)}
            >
              {name}
            </button>
          ))}
        </div>
      </fieldset>

      {names.length > 0 && (
        <>
          <h2 className="section-title mt-9">Reviewers</h2>
          <p className="mb-4 text-muted">
            Three per college, {filled} of {places} found. You can also find
            someone later.
          </p>
          <div className="panel divide-y divide-line">
            {names.map((name) => (
              <section key={name} className="p-5" aria-label={name}>
                <h3 className="mb-2 font-semibold">{name}</h3>
                <PickPeople
                  label="Add a reviewer"
                  picked={chosen[name]}
                  onChange={(people) => {
                    touched.current = true;
                    setChosen((old) => withPeople(old, name, people));
                  }}
                  most={3}
                />
              </section>
            ))}
          </div>
          <h2 className="section-title mt-9">President</h2>
          <p className="mb-3 text-muted">
            Sums up what the colleges say. It's you if you pick nobody, but
            someone else is fairer.
          </p>
          <PickPeople
            label="Pick a president"
            picked={president}
            onChange={setPresident}
          />
        </>
      )}
      <Problem text={sending.error} />
      <button
        className="btn-primary mt-8"
        disabled={
          sending.busy || loading.busy || !names.length || !work.body.trim()
        }
      >
        Start the review
      </button>
    </form>
  );
}
