import React from "react";
import { onlyModel } from "../lib/council";
import { niceName, VERDICTS } from "../lib/seats";

/** Every judge with their vote and why, in seat order. */
export default function VoteList({ judges = [], votes = [], live = false }) {
  const model = onlyModel(votes, judges);
  const list = (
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
              <span>
                <b className="font-semibold">{niceName(judge)}</b>
                {vote?.model && (
                  <span className="ml-2 break-all text-sm text-muted">
                    {vote.model}
                  </span>
                )}
              </span>
              <span
                style={{ color: verdict?.color }}
                className={`flex-none ${vote ? "font-semibold" : "text-muted"}`}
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
  return (
    <div>
      {list}
      {model && (
        <p className="mt-3 border-l-[3px] border-line pl-3 text-sm text-muted">
          Every judge used {model}, so they can all miss the same mistake. An
          admin can change that in the chat's settings.
        </p>
      )}
    </div>
  );
}
