// What you think of a result, before you see how the judges voted. The same as
// dashboard/src/lib/view.js, because the phone app is built on its own.

export const VIEWS = {
  right: 'It looks right',
  problem: 'I see a problem',
  unsure: "I'm not sure",
};

/** Votes are only hidden while you still have something to decide. */
export const hidesVotes = (status, view) =>
  !view && ['queued', 'running', 'review'].includes(status);

/** The same for the newest vote. `waiting` are tasks that need your decision. */
export const hidesSession = (session, waiting, view) =>
  Boolean(session) &&
  !view &&
  (!session.verdict || !waiting || waiting.includes(session.task_id));

/** "You said: I see a problem." */
export const viewText = (view) => {
  if (view === 'looked') return 'You looked at the votes first.';
  return VIEWS[view] ? `You said: ${VIEWS[view]}.` : '';
};

/** Your view goes in the audit log together with your reason. */
export const withView = (view, reason) =>
  [
    view === 'looked' && 'Looked at the votes first.',
    VIEWS[view] && `Before seeing the votes: ${VIEWS[view]}.`,
    reason.trim(),
  ]
    .filter(Boolean)
    .join(' ');

/** The judges' score would give their votes away, so it comes after yours. */
export const showsScore = ({ score, status }) =>
  score != null && status !== 'review';
