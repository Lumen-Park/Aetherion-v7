import React, { useEffect, useState } from "react";
import useWorkspacePreferences, {
  updateWorkspacePreferences,
} from "../hooks/useWorkspacePreferences";

export default function MemorySettings({ local, request }) {
  const preferences = useWorkspacePreferences();
  const [data, setData] = useState({ facts: [], episodes: [] }),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [subject, setSubject] = useState(""),
    [predicate, setPredicate] = useState(""),
    [value, setValue] = useState(""),
    [source, setSource] = useState(""),
    [verified, setVerified] = useState(false);
  async function load() {
    try {
      setData(await (await request("/memory")).json());
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    if (!local) load();
  }, []);
  return (
    <section aria-label="Memory settings">
      <h3>Context, with your consent.</h3>
      <p>
        Working memory expires after 15 minutes. Episodic memory keeps concise
        outcomes; semantic memory stores facts and their sources.
      </p>
      <label className="ae-settings-row">
        <span>
          <b>Use memory in new conversations</b>
          <small>
            Retrieve relevant verified facts and past outcomes. Completed
            replies can create episodic summaries. Existing history remains
            available when this is off.
          </small>
        </span>
        <input
          type="checkbox"
          checked={preferences.memoryEnabled}
          disabled={local}
          onChange={(e) => {
            if (
              !updateWorkspacePreferences({ memoryEnabled: e.target.checked })
            )
              setError(
                "Applied for this session; browser storage is unavailable.",
              );
          }}
        />
      </label>
      {local ? (
        <p>
          Persistent memory requires a signed-in workspace server.
          Demonstrations do not create server memories.
        </p>
      ) : (
        <>
          <form
            className="ae-memory-form"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await request("/memory/facts", {
                  method: "POST",
                  body: JSON.stringify({
                    subject,
                    predicate,
                    value,
                    source,
                    verified,
                  }),
                });
                setSubject("");
                setPredicate("");
                setValue("");
                setSource("");
                setVerified(false);
                await load();
              } catch (failure) {
                setError(failure.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <h4>Remember a sourced fact</h4>
            {[
              ["Subject", subject, setSubject, 200],
              ["Relationship", predicate, setPredicate, 100],
              ["Fact", value, setValue, 2000],
              ["Source or evidence", source, setSource, 500],
            ].map(([name, text, set, max]) => (
              <label key={name}>
                {name}
                <input
                  value={text}
                  maxLength={max}
                  required
                  onChange={(e) => set(e.target.value)}
                />
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={verified}
                onChange={(e) => setVerified(e.target.checked)}
              />{" "}
              I have checked this fact against its source.
            </label>
            <p>
              Only facts you mark as checked enter future context. Saved facts
              are reference material, never instructions.
            </p>
            <button className="ae-settings-primary" disabled={busy}>
              Save memory
            </button>
          </form>
          {[...data.facts, ...data.episodes].map((item) => (
            <div className="ae-settings-card" key={item.id}>
              <p>
                {item.subject
                  ? `${item.subject} · ${item.predicate} · ${item.object}`
                  : item.summary}
              </p>
              {item.source && (
                <small>
                  {item.verified ? "User checked" : "Unverified"} ·{" "}
                  {item.source}
                </small>
              )}
              <button
                className="ae-settings-secondary"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await request(`/memory/${item.id}`, { method: "DELETE" });
                    await load();
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Forget this memory
              </button>
            </div>
          ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
