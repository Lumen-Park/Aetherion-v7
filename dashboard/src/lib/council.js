import { VERDICTS } from "./seats.js";

const WORDS = {
  approve: "approve",
  revision: "want changes",
  reject: "reject",
  abstain: "no opinion",
};

/** "5 approve, 2 want changes" */
export const countVotes = (votes = []) =>
  Object.entries(WORDS)
    .map(([name, text]) => [
      votes.filter((vote) => vote.verdict === name).length,
      text,
    ])
    .filter(([count]) => count)
    .map(([count, text]) => `${count} ${text}`)
    .join(", ");

/** One sentence about where a judge panel session is right now. */
export function sessionText(session) {
  if (!session) return "The judge panel hasn't met yet.";
  const { judges, votes, verdict } = session;
  if (verdict) {
    const label = VERDICTS[verdict.verdict]?.label || verdict.verdict;
    return verdict.score == null
      ? label
      : `${label} with ${verdict.score.toFixed(1)} out of 10`;
  }
  return `${votes.length} of ${judges.length} judges voted`;
}
