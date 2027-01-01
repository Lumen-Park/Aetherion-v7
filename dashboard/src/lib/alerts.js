const NUMBERS = "No One Two Three Four Five Six Seven".split(" ");
const number = (n) => NUMBERS[n] || String(n);

/** What the notification says when a task needs your decision. */
export function voteAlert(votes = []) {
  const count = (name) => votes.filter((v) => v.verdict === name).length;
  const yes = count("approve");
  const no = count("reject");
  const changes = count("revision");
  const against = no + changes;
  const title = !against
    ? "A task needs your decision"
    : `${number(against)} ${against === 1 ? "judge disagrees" : "judges disagree"}`;
  const body = [
    yes && `${number(yes)} said yes.`,
    no && `${number(no)} objected.`,
    changes && `${number(changes)} asked for changes.`,
    "The result waits for you.",
  ];
  return { title, body: body.filter(Boolean).join(" ") };
}

/** Tasks that started waiting for you since the last look. The first look
 * (`before` is null) doesn't count. */
export const newlyWaiting = (before, now) =>
  before ? now.filter((id) => !before.includes(id)) : [];
