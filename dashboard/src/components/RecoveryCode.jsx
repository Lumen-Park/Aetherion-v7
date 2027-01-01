import React, { useState } from "react";
import { Check, Copy, Printer } from "lucide-react";

/** Shows a new recovery code. It's the only time anyone sees it. */
export default function RecoveryCode({ code, name, onDone }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
  };
  return (
    <section>
      <h2 className="section-title">Your recovery code</h2>
      <p className="mt-2 text-muted">
        Print it or write it down, and keep it somewhere safe. If you lose all
        your devices, this is the only way back in. Nobody can send you a new
        one, and we never see it.
      </p>
      <p className="recovery-code" aria-label="Recovery code">
        <b className="recovery-title">Asch recovery code for {name}</b>
        {code.split("-").map((part, i) => (
          <span key={i}>{part}</span>
        ))}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={() => window.print()}>
          <Printer size={17} aria-hidden="true" /> Print
        </button>
        {/* browsers have no clipboard on plain http */}
        {navigator.clipboard && (
          <button className="btn-secondary" onClick={copy}>
            {copied ? <Check size={17} /> : <Copy size={17} />}
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>
      <label className="mt-6 flex items-center gap-3">
        <input
          type="checkbox"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />
        I kept it somewhere safe
      </label>
      <button
        className="btn-primary mt-5 w-full"
        disabled={!saved}
        onClick={onDone}
      >
        Continue
      </button>
    </section>
  );
}
