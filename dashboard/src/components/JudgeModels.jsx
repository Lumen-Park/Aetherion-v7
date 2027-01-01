import React, { useEffect, useState } from "react";
import { usedModels } from "../lib/council";
import { niceName } from "../lib/seats";

/** Settings: which model each judge uses. */
export default function JudgeModels({ local, request }) {
  const [data, setData] = useState(null);
  const [judges, setJudges] = useState({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (options) => {
    setBusy(true);
    try {
      const answer = await request("/council/models", options);
      const latest = await answer.json();
      setData(latest);
      setJudges(latest.judges);
      setMessage(options ? "Saved. New votes use these models." : "");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!local) load();
  }, []);

  if (local)
    return (
      <section aria-label="Judge settings">
        <h3>A model for each judge</h3>
        <p>
          This is the preview, so there are no real models here. On your own
          server you can give every judge a different one.
        </p>
      </section>
    );
  if (!data)
    return (
      <section aria-label="Judge settings">
        <h3>A model for each judge</h3>
        <p role="status">{message || "Loading the models"}</p>
      </section>
    );

  const { default: normal, chat_default: chat, passed } = data;
  const canEdit = data.can_edit;
  const installed = data.installed || [];
  const edited = Object.keys(judges).some((j) => judges[j] !== data.judges[j]);
  // the one model all seven use, in tasks or in the chat
  const same = [normal, chat]
    .map((usual) => usedModels(Object.values(judges).map((m) => m || usual)))
    .find((models) => models.length === 1)?.[0];
  const choices = (current) =>
    !current || installed.includes(current)
      ? installed
      : [current, ...installed];
  const label = (model) => {
    if (data.installed && !installed.includes(model))
      return `${model} (not installed)`;
    return model in passed ? `${model} (passed our test)` : model;
  };

  return (
    <section aria-label="Judge settings" className="ae-settings-models">
      <h3>A model for each judge</h3>
      <p>
        Everyone on this server shares this, for tasks, chats and the network.
        Each model you add makes a vote slower, because Ollama has to load it.
      </p>
      {chat !== normal && (
        <p>
          Judges on {normal} (normal) use {chat} in the chat.
        </p>
      )}
      {same && (
        <p className="ae-settings-warning" role="status">
          All seven judges use {same}, so they can all miss the same mistake.
          Give at least one of them a model from another family.
        </p>
      )}
      {!data.installed && (
        <p role="alert">
          Ollama isn't running, so I can't see which models you have.
        </p>
      )}
      {Object.entries(judges).map(([judge, model]) => (
        <label className="ae-settings-row" key={judge}>
          <span>
            <b>{niceName(judge)}</b>
            {passed[model] && <small>{passed[model]}</small>}
          </span>
          <select
            value={model}
            disabled={!canEdit || busy}
            onChange={(event) => {
              setJudges({ ...judges, [judge]: event.target.value });
              setMessage("");
            }}
          >
            <option value="">{normal} (normal)</option>
            {choices(model).map((name) => (
              <option key={name} value={name}>
                {label(name)}
              </option>
            ))}
          </select>
        </label>
      ))}
      {canEdit ? (
        <div className="ae-settings-save">
          <button
            className="ae-settings-primary"
            disabled={!edited || busy}
            onClick={() =>
              load({ method: "PUT", body: JSON.stringify({ judges }) })
            }
          >
            Save models
          </button>
          <span role="status">{message}</span>
        </div>
      ) : (
        <p>Only an admin can change this.</p>
      )}
    </section>
  );
}
