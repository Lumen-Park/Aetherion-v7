export const MODES = {
  pipeline: {
    label: "Build something",
    hint: "Writes code, tests it in a sandbox, then the judge panel votes.",
  },
  lab: {
    label: "Research a question",
    hint: "Experts look into it and the judge panel checks their answer.",
  },
  invent: {
    label: "Work out an invention",
    hint: "Turns a rough idea into a theory, a design and a blueprint.",
  },
};

export const STATUS = {
  queued: { label: "Waiting for a worker", color: "var(--muted)" },
  running: { label: "Working", color: "var(--ink)" },
  review: { label: "Needs your decision", color: "var(--brass)" },
  approved: { label: "Accepted", color: "var(--yes)" },
  rejected: { label: "Rejected", color: "var(--no)" },
  failed: { label: "Failed", color: "var(--no)" },
};

const STEPS = {
  QUEUED: "Waiting for a worker",
  REFINING: "Making the goal clearer",
  CURATING: "Picking experts",
  RESEARCHING: "Experts are researching",
  DEVELOPING: "Writing a first version",
  REVIEWING: "A partner reviews it",
  TESTING: "Running the tests",
  SANITIZING: "Cleaning up",
  FORENSICS: "Looking for problems",
  EDGE_CASES: "Checking edge cases",
  EVALUATING: "Scoring the result",
  COUNCIL: "The judge panel is voting",
};

/** What the task is doing right now, in normal words. */
export const stepText = (task) =>
  task.status === "running"
    ? STEPS[task.state] || STATUS.running.label
    : STATUS[task.status]?.label || task.status;

export const isActive = (task) =>
  task?.status === "queued" || task?.status === "running";

export function timeAgo(seconds, now = Date.now()) {
  const minutes = Math.round((now / 1000 - seconds) / 60);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Ask again? The result is saved a moment after the judges are done. */
export const isLoading = (task) =>
  !task || isActive(task) || (task.status === "review" && !task.result);
