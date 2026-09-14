// Development-only fixture. Vite's production entry does not include this page.
import React, { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import ArtifactStudio from "../src/components/ArtifactStudio";
import "../src/components/workspace-premium.css";

function Fixture() {
  const server = useRef({
    title: "Studio interaction fixture",
    content: "# Original document",
    revision: 1,
  });
  const revisions = useRef([server.current]);
  const pending = useRef(null);
  const [open, setOpen] = useState(true);
  const [held, setHeld] = useState(false);
  const [fail, setFail] = useState(false);
  const [status, setStatus] = useState("Fixture ready");
  async function save(update) {
    if (held) {
      setStatus("Save held for testing");
      await new Promise((resolve) => {
        pending.current = resolve;
      });
    }
    if (fail) throw new Error("Simulated connection failure");
    if (update.revision !== server.current.revision)
      throw Object.assign(new Error("Conflict"), {
        status: 409,
        detail: server.current,
      });
    server.current = {
      ...server.current,
      ...update,
      revision: server.current.revision + 1,
    };
    revisions.current = [server.current, ...revisions.current];
    return server.current;
  }
  return (
    <div className={`aw ${open ? "aw-with-panel" : ""}`}>
      <main style={{ gridColumn: "1 / 3", padding: 32, color: "#dae5f7" }}>
        <h1>Artifact Studio interaction fixture</h1>
        <p>Explicit test data. No live account or model calls.</p>
        <button onClick={() => setOpen(true)}>Open test document</button>{" "}
        <button
          onClick={() => {
            server.current = {
              ...server.current,
              content: "# Workspace revision",
              revision: server.current.revision + 1,
            };
            revisions.current = [server.current, ...revisions.current];
            setStatus("Workspace revision changed");
          }}
        >
          Simulate concurrent revision
        </button>
        <p>
          <label>
            <input
              type="checkbox"
              checked={held}
              onChange={(event) => setHeld(event.target.checked)}
            />{" "}
            Hold saves
          </label>
        </p>
        <p>
          <label>
            <input
              type="checkbox"
              checked={fail}
              onChange={(event) => setFail(event.target.checked)}
            />{" "}
            Fail saves
          </label>
        </p>
        <button
          onClick={() => {
            pending.current?.();
            pending.current = null;
          }}
        >
          Release pending save
        </button>
        <p role="status">{status}</p>
      </main>
      {open && (
        <ArtifactStudio
          artifact={{ title: server.current.title }}
          cacheKey="fixture:document"
          load={async () => ({
            ...server.current,
            versions: revisions.current,
          })}
          onSave={save}
          loadVersion={async (revision) =>
            revisions.current.find((item) => item.revision === revision)
          }
          onClose={() => setOpen(false)}
          onNotice={setStatus}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Fixture />
  </StrictMode>,
);
