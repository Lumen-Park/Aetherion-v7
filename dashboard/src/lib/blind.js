// Blind checks, the same words as network/blind.py.

export const RESULTS = {
  holds: { label: "The claim holds", says: "says the claim holds" },
  fails: {
    label: "The claim doesn't hold",
    says: "says the claim doesn't hold",
  },
  unclear: { label: "It's not clear", says: "says it's not clear" },
};

export const SHARED = {
  data: "The same data",
  people: "The same people",
  code: "The same analysis code",
  model: "The same AI model",
  funding: "The same funding",
};

export const STEPS = [
  ["A claim", "One group writes what it claims and how to test it."],
  ["Everyone tests it", "With their own data, which stays with them."],
  [
    "Lock the answers",
    "Nobody sees another answer, and nobody can change their own.",
  ],
  [
    "Open together",
    "Asch counts how many independent checks they're really worth.",
  ],
];

const number = (n) => String(Number(n.toFixed(1)));

/** "1.9 independent checks" */
export const checksText = (n) =>
  `${number(n)} independent ${number(n) === "1" ? "check" : "checks"}`;

/** What happens next, in one line. */
export function stateText(check) {
  const { groups, locked, ready, todo, outcome } = check;
  if (todo) return "Your answer is missing";
  if (!ready) return `${locked} of ${groups.length} answers locked`;
  const left = outcome?.waiting.length;
  if (left) return `Waiting for ${left === 1 ? "one answer" : "the answers"}`;
  if (outcome?.results.length > 1) return "The groups don't agree";
  return outcome ? `Counts as ${checksText(outcome.independent)}` : "Closed";
}

/** One sentence per result: "Both groups say the claim holds." */
export function resultText({ result, groups }, all) {
  const says = RESULTS[result].says;
  const many = says.replace(/^says/, "say");
  if (groups.length === 1) return `One group ${says}.`;
  if (groups.length === all)
    return `${all === 2 ? "Both" : `All ${all}`} groups ${many}.`;
  return `${groups.length} of ${all} groups ${many}.`;
}

export const nameOf = (check, key) =>
  check.groups.find((group) => group.key === key)?.name || "Someone";

const lines = (text) =>
  text
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

/** The form, as the server wants it. */
export const answerFrom = (form) => ({
  ...form,
  size: form.size ? Number(form.size) : null,
  people: lines(form.people),
  funding: lines(form.funding),
});

/** The file stays here. Only this number leaves, and it says nothing. */
export async function fileHash(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  // browsers can't do this on plain http
  const hash = crypto.subtle
    ? await crypto.subtle.digest("SHA-256", data)
    : (await import("./softKeys.js")).sha256(data);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
