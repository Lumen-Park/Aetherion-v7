import { countObjections, VERDICTS } from "./seats.js";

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

/** The different models in a list, without the unknown ones. */
export const usedModels = (models) => [...new Set(models.filter(Boolean))];

/** The one model everybody used, or "" if they didn't all use the same. */
export function onlyModel(votes = [], judges = []) {
  const models = usedModels(votes.map((vote) => vote.model));
  const everybody = judges.length > 1 && votes.length === judges.length;
  const known = votes.every((vote) => vote.model);
  return everybody && known && models.length === 1 ? models[0] : "";
}

/** "2 judges object", or null while nobody does. */
export function objectionText(session) {
  const count = countObjections(session?.votes);
  if (!count) return session?.verdict ? "Nobody objects" : null;
  return count === 1 ? "1 judge objects" : `${count} judges object`;
}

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
