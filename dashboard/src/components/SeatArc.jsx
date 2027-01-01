import React, { useId } from "react";
import blue from "../brand/vote-blue.webp";
import dipped from "../brand/vote-dipped.webp";
import frame from "../brand/vote-frame.webp";
import heart from "../brand/vote-heart.webp";
import silver from "../brand/vote-silver.webp";
import {
  countObjections,
  LAYERS,
  niceName,
  places,
  SEATS,
  VERDICTS,
  VIEW_BOX,
} from "../lib/seats";

const PICTURES = { silver, blue, dipped };

const Picture = (props) => <image width="800" height="954" {...props} />;

/**
 * The judge panel as the Asch emblem. Silver agrees, a blue tip wants changes
 * and blue rejects. The heart turns gold when the panel is done.
 * votes: [{ agent, verdict, score, reasoning }]
 */
export default function SeatArc({
  judges = [],
  votes = [],
  verdict,
  live = false,
  label,
  className = "",
}) {
  const id = useId();
  const seats = places(judges.length || SEATS.length);
  const objections = countObjections(votes);
  const text = label
    ? label
    : judges.length
      ? `${votes.length} of ${judges.length} judges voted, ${objections} object`
      : "No votes yet";

  return (
    <svg
      viewBox={VIEW_BOX}
      role="img"
      aria-label={text}
      className={`seat-arc ${className}`}
    >
      <Picture href={frame} />
      {SEATS.map((points, seat) => {
        const i = seats.indexOf(seat);
        const judge = judges[i];
        const vote = judge && votes.find((v) => v.agent === judge);
        const picture = PICTURES[LAYERS[vote?.verdict]];
        const next = live && judge && i === votes.length;
        return (
          <g key={seat} clipPath={`url(#${id}-${seat})`}>
            <clipPath id={`${id}-${seat}`}>
              <polygon points={points} />
            </clipPath>
            {!picture && (
              <Picture
                href={silver}
                className={next ? "seat-empty seat-next" : "seat-empty"}
              />
            )}
            {picture && (
              <Picture
                href={picture}
                className={`seat-voted seat-${vote.verdict}`}
                // one after the other when you see them all at once
                style={live ? undefined : { animationDelay: `${i * 0.14}s` }}
              />
            )}
            {judge && (
              <title>
                {niceName(judge)}
                {vote
                  ? `: ${VERDICTS[vote.verdict]?.label || vote.verdict}`
                  : ""}
              </title>
            )}
          </g>
        );
      })}
      {verdict && <Picture href={heart} className="seat-voted" />}
    </svg>
  );
}
