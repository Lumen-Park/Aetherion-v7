// What you think of a result, before you see how the judges voted. People
// follow a group easily, so the votes stay hidden until you have your own view.

export const VIEWS = {
  right: "It looks right",
  problem: "I see a problem",
  unsure: "I'm not sure",
};
// you can always look first, it's just written down
const LOOKED = "looked";

const KEY = "asch.views";
const KEEP = 200;

const readAll = (storage) => {
  try {
    return JSON.parse(storage.getItem(KEY)) || {};
  } catch {
    return {};
  }
};

export const readView = (id, storage = localStorage) =>
  readAll(storage)[id] || null;

export function saveView(id, view, storage = localStorage) {
  const { [id]: old, ...rest } = readAll(storage);
  const newest = [...Object.entries(rest), [id, view]].slice(-KEEP);
  storage.setItem(KEY, JSON.stringify(Object.fromEntries(newest)));
}

/** Votes are only hidden while you still have something to decide. */
export const hidesVotes = (status, view) =>
  !view && ["queued", "running", "review"].includes(status);

/** "You said: I see a problem." */
export const viewText = (view) => {
  if (view === LOOKED) return "You looked at the votes first.";
  return VIEWS[view] ? `You said: ${VIEWS[view]}.` : "";
};

/** Your view goes in the audit log together with your reason. */
export const withView = (view, reason) =>
  [
    view === LOOKED && "Looked at the votes first.",
    VIEWS[view] && `Before seeing the votes: ${VIEWS[view]}.`,
    reason.trim(),
  ]
    .filter(Boolean)
    .join(" ");

/**
 * The same for the newest vote, where we don't know the status of its task.
 * `waiting` are the tasks that need your decision.
 */
export const hidesSession = (session, waiting, view) =>
  Boolean(session) &&
  !view &&
  (!session.verdict || !waiting || waiting.includes(session.task_id));

/** The judges' score would give their votes away, so it comes after yours. */
export const showsScore = ({ score, status }) =>
  score != null && status !== "review";
