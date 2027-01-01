import React, { useEffect, useState } from "react";
import {
  useNavigate,
  useOutletContext,
  useSearchParams,
} from "react-router-dom";
import { networkAPI } from "../../api/client";
import { RECORD_KINDS } from "../../lib/network";
import { Field, Problem, useAction } from "./parts";

export default function RecordForm() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const roomId = params.get("room");
  const { me } = useOutletContext();
  const [room, setRoom] = useState(null);
  const [authors, setAuthors] = useState([]);
  const [form, setForm] = useState({
    kind: "finding",
    title: "",
    question: "",
    field: "",
    licence: me.licences[0],
    body: "",
    evidence: "",
  });
  const loading = useAction();
  const { busy, error, run } = useAction(({ id }) =>
    navigate(`/network/records/${id}`),
  );
  const set = (name) => (event) =>
    setForm((old) => ({ ...old, [name]: event.target.value }));

  useEffect(() => {
    if (roomId)
      loading.run(
        () => networkAPI.get(`/rooms/${roomId}`),
        (found) => {
          setRoom(found);
          setForm((old) => ({
            ...old,
            question: found.question,
            field: found.field,
          }));
        },
      );
  }, [roomId]);

  const others = room?.people.filter((person) => person.id !== me.person.id);
  return (
    <form
      className="max-w-3xl"
      onSubmit={(event) => {
        event.preventDefault();
        run(() =>
          networkAPI.post("/records", { ...form, room: roomId, authors }),
        );
      }}
    >
      <h1 className="page-title mb-2">Write a draft</h1>
      <p className="page-subtitle mb-7">
        {room
          ? `The people in ${room.title} can read it. It's only public after every author agrees.`
          : "Only you can read it until you publish it."}
      </p>
      <Problem text={loading.error} />
      <div className="grid gap-5">
        <Field label="Title">
          <input
            className="field"
            value={form.title}
            onChange={set("title")}
            maxLength={240}
            required
          />
        </Field>
        <Field
          label="Which question does it answer?"
          hint="The judges solve this question themselves before they read your draft."
        >
          <textarea
            className="field min-h-20 resize-y"
            value={form.question}
            onChange={set("question")}
            maxLength={2000}
            required
          />
        </Field>
        <Field
          label="Your work"
          hint="Markdown works here. Keep patient data out."
        >
          <textarea
            className="field min-h-64 resize-y"
            value={form.body}
            onChange={set("body")}
            maxLength={60000}
            required
          />
        </Field>
        <Field
          label="Evidence"
          hint="Links to data, code or sources, one per line."
        >
          <textarea
            className="field min-h-20 resize-y"
            value={form.evidence}
            onChange={set("evidence")}
            maxLength={8000}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Kind">
            <select className="field" value={form.kind} onChange={set("kind")}>
              {me.kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {RECORD_KINDS[kind]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Field">
            <input
              className="field"
              value={form.field}
              onChange={set("field")}
              maxLength={60}
              required
            />
          </Field>
          <Field label="Licence">
            <select
              className="field"
              value={form.licence}
              onChange={set("licence")}
            >
              {me.licences.map((licence) => (
                <option key={licence}>{licence}</option>
              ))}
            </select>
          </Field>
        </div>
        {others?.length > 0 && (
          <fieldset>
            <legend className="font-semibold">Other authors</legend>
            <p className="mb-2 text-sm text-muted">
              Everyone you pick has to agree before it's published.
            </p>
            {others.map((person) => (
              <label key={person.id} className="flex items-center gap-2.5 py-1">
                <input
                  type="checkbox"
                  checked={authors.includes(person.id)}
                  onChange={(event) =>
                    setAuthors((old) =>
                      event.target.checked
                        ? [...old, person.id]
                        : old.filter((other) => other !== person.id),
                    )
                  }
                />
                {person.name}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <Problem text={error} />
      <button className="btn-primary mt-6" disabled={busy || (roomId && !room)}>
        Save draft
      </button>
    </form>
  );
}
