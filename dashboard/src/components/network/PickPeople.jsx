import React, { useState } from "react";
import { X } from "lucide-react";
import { networkAPI } from "../../api/client";
import { about } from "../../lib/network";
import { Field, Problem, useAction } from "./parts";

const CODE = /^[0-9a-f]{32}$/;

/** Search the directory, or paste someone's code. */
export default function PickPeople({ picked, onChange, most = 1 }) {
  const [search, setSearch] = useState("");
  const [found, setFound] = useState(null);
  const { busy, error, run } = useAction();

  const look = () => {
    const text = search.trim();
    if (!text) return;
    if (CODE.test(text))
      run(
        () => networkAPI.get(`/people/${text}`),
        (person) => setFound([person]),
      );
    else
      run(
        () => networkAPI.get("/people", { search: text }),
        (data) => setFound(data.people),
      );
  };
  const add = (person) => {
    onChange([...picked, person]);
    setSearch("");
    setFound(null);
  };
  const choices = found?.filter(
    (person) => !person.me && !picked.some((other) => other.id === person.id),
  );

  return (
    <div>
      {picked.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2">
          {picked.map((person) => (
            <li
              key={person.id}
              className="flex items-center gap-1 rounded-md border border-line pl-3"
            >
              {person.name}
              <button
                type="button"
                className="grid h-9 w-9 place-items-center"
                aria-label={`Remove ${person.name}`}
                onClick={() =>
                  onChange(picked.filter((other) => other.id !== person.id))
                }
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked.length < most && (
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Field
              label="Invite someone"
              hint="Search a name, or paste their code."
            >
              <input
                className="field"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  look();
                }}
              />
            </Field>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={look}
            disabled={busy || !search.trim()}
          >
            Search
          </button>
        </div>
      )}
      <Problem text={error} />
      {choices && !choices.length && (
        <p className="mt-2 text-muted">Nobody with that name.</p>
      )}
      {choices?.length > 0 && (
        <ul className="panel mt-2">
          {choices.slice(0, 8).map((person) => (
            <li key={person.id}>
              <button
                type="button"
                className="w-full px-4 py-2.5 text-left hover:bg-white/5"
                onClick={() => add(person)}
              >
                <b className="font-semibold">{person.name}</b>{" "}
                <span className="text-sm text-muted">{about(person)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
