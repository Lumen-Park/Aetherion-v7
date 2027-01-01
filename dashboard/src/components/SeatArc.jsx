import React from "react";
import { niceName, seatPaths, VERDICTS, VIEW_BOX, YOU } from "../lib/seats";

/**
 * The council as seats around you. A seat is empty until its judge voted.
 * votes: [{ agent, verdict, score, reasoning }]
 */
export default function SeatArc({
  judges = [],
  votes = [],
  verdict,
  live = false,
  className = "",
}) {
  const seats = seatPaths(judges.length || 7);
  const next = live ? votes.length : -1;
  const text = judges.length
    ? `${votes.length} of ${judges.length} judges voted`
    : "No council session yet";

  return (
    <svg
      viewBox={VIEW_BOX}
      role="img"
      aria-label={text}
      className={`seat-arc ${className}`}
    >
      {seats.map((path, i) => {
        const vote = votes.find((v) => v.agent === judges[i]);
        return (
          <path
            key={judges[i] || i}
            d={path}
            className={`seat ${vote ? "seat-voted" : ""} ${i === next ? "seat-next" : ""}`}
            style={vote && { fill: VERDICTS[vote.verdict]?.color }}
          >
            {judges[i] && (
              <title>
                {niceName(judges[i])}
                {vote
                  ? `: ${VERDICTS[vote.verdict]?.label || vote.verdict}`
                  : ""}
              </title>
            )}
          </path>
        );
      })}
      <circle
        {...YOU}
        className={verdict ? "seat-you seat-you-ready" : "seat-you"}
      />
    </svg>
  );
}
