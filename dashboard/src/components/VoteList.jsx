import React from "react";
import { niceName, VERDICTS } from "../lib/seats";

/** Every judge with their vote and why, in seat order. */
export default function VoteList({ judges = [], votes = [], live = false }) {
  return (
    <ul>
      {judges.map((judge, i) => {
        const vote = votes.find((v) => v.agent === judge);
        const verdict = VERDICTS[vote?.verdict];
        return (
          <li
            key={judge}
            className="border-t border-line py-3.5 first:border-0"
          >
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-semibold">{niceName(judge)}</span>
              <span
                style={{ color: verdict?.color }}
                className={vote ? "font-semibold" : "text-muted"}
              >
                {vote
                  ? `${verdict?.label || vote.verdict}${vote.score == null ? "" : `, ${vote.score.toFixed(1)}`}`
                  : live && i === votes.length
                    ? "Reading"
                    : "Not voted"}
              </span>
            </div>
            {vote?.reasoning && (
              <p className="mt-1 break-words text-muted">{vote.reasoning}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
