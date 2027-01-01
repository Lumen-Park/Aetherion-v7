// What the server calls things, in words for people. The colours are names
// from theme.js.
export const VERDICTS = {
  approve: { label: 'Approve', color: 'ink' },
  revision: { label: 'Needs changes', color: 'feather' },
  reject: { label: 'Reject', color: 'feather' },
  abstain: { label: 'No opinion', color: 'empty' },
  APPROVED: { label: 'Approved' },
  REVISION_REQUIRED: { label: 'Needs changes' },
  REJECTED: { label: 'Rejected' },
};

export const MODES = {
  pipeline: 'Build something',
  lab: 'Research a question',
  invent: 'Work out an invention',
};

export const STATUS = {
  queued: { label: 'Waiting for a worker', color: 'muted' },
  running: { label: 'Working', color: 'ink' },
  review: { label: 'Needs your decision', color: 'brass' },
  approved: { label: 'Accepted', color: 'yes' },
  rejected: { label: 'Rejected', color: 'no' },
  failed: { label: 'Failed', color: 'no' },
};

const STEPS = {
  REFINING: 'Making the goal clearer',
  CURATING: 'Picking experts',
  RESEARCHING: 'Experts are researching',
  DEVELOPING: 'Writing a first version',
  REVIEWING: 'A partner reviews it',
  TESTING: 'Running the tests',
  SANITIZING: 'Cleaning up',
  FORENSICS: 'Looking for problems',
  EDGE_CASES: 'Checking edge cases',
  EVALUATING: 'Scoring the result',
  COUNCIL: 'The judge panel is voting',
};

export const isActive = (task) =>
  task?.status === 'queued' || task?.status === 'running';

export const stepText = (task) =>
  (task.status === 'running' && STEPS[task.state]) ||
  STATUS[task.status]?.label ||
  task.status;

export const niceName = (name) =>
  name
    .replace(/^Aetherion/, 'Asch') // votes from before the rename
    .replace(/Agent$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2');

/** How many judges reject or want changes. */
export const countObjections = (votes = []) =>
  votes.filter(({ verdict }) => verdict === 'reject' || verdict === 'revision')
    .length;

/** "2 judges object", or null while nobody does. */
export function whoObjects(session) {
  const count = countObjections(session?.votes);
  if (!count) return session?.verdict ? 'Nobody objects' : null;
  return count === 1 ? '1 judge objects' : `${count} judges object`;
}

export function sessionText(session) {
  if (!session) return "The judge panel hasn't met yet";
  const { judges, votes, verdict } = session;
  if (!verdict) return `${votes.length} of ${judges.length} judges voted`;
  const label = VERDICTS[verdict.verdict]?.label || verdict.verdict;
  return verdict.score == null
    ? label
    : `${label} with ${verdict.score.toFixed(1)} out of 10`;
}

/** The one model everybody used, or '' if they didn't all use the same. */
export function onlyModel(votes, judges) {
  const [first, ...others] = new Set(votes.map((vote) => vote.model));
  const everybody = judges.length > 1 && votes.length === judges.length;
  return first && everybody && !others.length ? first : '';
}

// College reviews, the same words as dashboard/src/lib/colleges.js.
export const REVIEW_STEPS = [
  ['checking', 'Checks'],
  ['president', 'President'],
  ['clerk', 'Clerk'],
  ['judges', 'Judges'],
  ['decision', 'Owner'],
];

export const ENDINGS = {
  accepted: 'Accepted',
  changes: 'Needs changes',
  rejected: 'Rejected',
  stopped: 'Stopped',
};

export const HOLDS_UP = {
  yes: { label: 'Yes', color: 'yes' },
  changes: { label: 'With changes', color: 'maybe' },
  no: { label: 'No', color: 'no' },
};

export const DECISIONS = {
  accepted: 'Accept it',
  changes: 'Ask for changes',
  rejected: 'Reject it',
};

export const stepNumber = (stage) =>
  stage in ENDINGS
    ? REVIEW_STEPS.length
    : REVIEW_STEPS.findIndex(([name]) => name === stage);

const names = (people) => {
  const list = people.map((person) => person.name);
  const last = list.pop();
  return list.length ? `${list.join(', ')} and ${last}` : last;
};

/** "Waiting for Ben and Eve" */
export function whereText({ stage, running, waiting_for: people }) {
  if (stage in ENDINGS) return ENDINGS[stage];
  if (running)
    return stage === 'judges'
      ? 'The judges are reading it'
      : 'An AI reviewer is reading it';
  if (stage === 'judges') return "The judges haven't finished";
  return people.length ? `Waiting for ${names(people)}` : 'Waiting';
}

/** "2 of 7 judges say it's right" */
export const objectionText = ({ answers }) =>
  answers.length
    ? `${answers.filter((answer) => answer.holds).length} of ${answers.length} judges say it's right`
    : 'The judges have to answer it';

/** Ask again? The result is saved a moment after the judges are done. */
export const isLoading = (task) =>
  !task || isActive(task) || (task.status === 'review' && !task.result);
