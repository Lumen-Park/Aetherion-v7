import React, { useState } from "react";
import { Link } from "react-router-dom";
import { councilAPI, errorText } from "../api/client";
import useLoad from "../hooks/useLoad";
import { niceName } from "../lib/seats";
import { ErrorState, LoadingState } from "./AsyncState";

// Why these rules can't be saved yet, or "" if they're fine.
export function rulesProblem({ judges, thresholds }) {
  if (!Object.values(judges).some((judge) => judge.enabled))
    return "Keep at least one judge switched on.";
  if (thresholds.revision > thresholds.approved)
    return "The approval score has to be above the revision score.";
  return "";
}

function Judge({ name, judge, onChange }) {
  const id = `judge-${name}`;
  return (
    <li className="border-t border-line py-6 first:border-0">
      <div className="flex items-center justify-between gap-4">
        <h3
          className={`text-lg font-semibold ${judge.enabled ? "" : "text-muted"}`}
        >
          {niceName(name)}
        </h3>
        <button
          type="button"
          role="switch"
          aria-checked={judge.enabled}
          aria-label={`${niceName(name)} votes`}
          className="switch"
          onClick={() => onChange({ enabled: !judge.enabled })}
        />
      </div>
      {judge.enabled && (
        <div className="mt-3 grid gap-5 sm:grid-cols-[minmax(0,1fr)_180px]">
          <label className="block text-sm text-muted" htmlFor={id}>
            What this judge looks for
            <textarea
              id={id}
              className="field mt-1.5 min-h-20 resize-y text-[15px]"
              value={judge.prompt}
              onChange={(event) => onChange({ prompt: event.target.value })}
            />
          </label>
          <label className="block text-sm text-muted">
            Vote counts {judge.weight.toFixed(1)}×
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.1"
              value={judge.weight}
              className="mt-4 w-full accent-[var(--ink)]"
              onChange={(event) =>
                onChange({ weight: Number(event.target.value) })
              }
            />
          </label>
        </div>
      )}
    </li>
  );
}

export default function Constitution() {
  const { data, error, reload } = useLoad(councilAPI.rules);
  const [edited, setEdited] = useState(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading the rules" />;

  const rules = edited || data.constitution;
  const problem = rulesProblem(rules);
  const change = (update) => {
    setEdited({ ...rules, ...update });
    setMessage("");
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await councilAPI.saveRules(rules);
      await reload();
      setEdited(null);
      setMessage("Saved. New tasks use these rules.");
    } catch (failed) {
      setMessage(`Not saved. ${errorText(failed)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save}>
      <h1 className="page-title">Rules</h1>
      <p className="page-subtitle">
        Who sits on the judge panel, what each judge looks for, and the score a
        result needs. Every new task follows this.
      </p>

      <section className="mt-9 grid max-w-xl gap-5 sm:grid-cols-2">
        {[
          ["approved", "Approved from", "Out of 10."],
          ["revision", "Needs changes from", "Anything lower is rejected."],
        ].map(([key, label, hint]) => (
          <label key={key} className="block">
            {label}
            <input
              type="number"
              min="0"
              max="10"
              step="0.1"
              required
              className="field mt-1.5"
              value={rules.thresholds[key]}
              onChange={(event) =>
                change({
                  thresholds: {
                    ...rules.thresholds,
                    [key]:
                      event.target.value === ""
                        ? ""
                        : Number(event.target.value),
                  },
                })
              }
            />
            <span className="mt-1 block text-sm text-muted">{hint}</span>
          </label>
        ))}
      </section>

      <h2 className="section-title mt-10">Judges</h2>
      <p className="text-muted">
        You can also give each judge{" "}
        <Link className="underline" to="/workspace?settings=judges">
          a different model
        </Link>
        .
      </p>
      <ul>
        {Object.entries(rules.judges).map(([name, judge]) => (
          <Judge
            key={name}
            name={name}
            judge={judge}
            onChange={(update) =>
              change({
                judges: { ...rules.judges, [name]: { ...judge, ...update } },
              })
            }
          />
        ))}
      </ul>

      <div className="sticky bottom-[var(--tabs)] mt-4 flex flex-wrap items-center gap-4 border-t border-line bg-table py-4">
        <button
          className="btn-primary"
          disabled={!edited || saving || Boolean(problem)}
        >
          {saving ? "Saving" : "Save rules"}
        </button>
        {edited && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setEdited(null)}
          >
            Undo changes
          </button>
        )}
        <span role="status" className={problem ? "text-no" : "text-muted"}>
          {problem || message}
        </span>
      </div>
    </form>
  );
}
