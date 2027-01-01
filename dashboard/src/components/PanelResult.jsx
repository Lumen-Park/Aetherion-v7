import React from "react";
import { objectionText, sessionText } from "../lib/council";
import SeatArc from "./SeatArc";

/** The emblem with the vote, or a dark one while the votes are hidden. */
export default function PanelResult({ session, live, hidden, size, children }) {
  const voted = session?.votes?.length || 0;
  const all = session?.judges?.length || 0;
  const [title, text] = hidden
    ? [
        session?.verdict ? "The judges have voted" : "The judges are voting",
        session?.verdict
          ? "You see their votes after you say what you think."
          : `${voted} of ${all} are done. Their votes stay hidden until you say what you think.`,
      ]
    : [objectionText(session), sessionText(session)];
  return (
    <div className="text-center" aria-live="polite">
      <SeatArc
        {...(hidden ? { label: title } : session)}
        live={live && !hidden}
        className={`mx-auto ${size}`}
      />
      {title && (
        <p className="mt-5 font-display text-2xl leading-snug">{title}</p>
      )}
      <p
        className={`mx-auto max-w-sm ${title ? "mt-1 text-muted" : "mt-5 font-display text-2xl leading-snug"}`}
      >
        {text}
      </p>
      {children}
    </div>
  );
}
