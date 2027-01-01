// Words for the network pages.
export const ROOM_KINDS = {
  solo: ["Solo", "Only you and Asch."],
  group: ["Duo or squad", "Up to five people you invite."],
  invited: ["Invitation only", "Up to 50 people. Only you can invite."],
  public: ["Public", "Everyone on this server can read and join."],
};
export const PLANNED_ROOMS = [
  ["University", "Needs university logins."],
  ["Partnership", "Needs two servers that talk to each other."],
];

export const RECORD_KINDS = {
  finding: "Finding",
  paper: "Paper",
  dataset: "Dataset",
  method: "Method",
  thesis: "Thesis",
  debate: "Debate",
};

// What was checked. It never says how popular something is.
export const RECORD_STATUS = {
  draft: ["Draft", "Only the authors and their room can see it.", "--muted"],
  shared: ["Shared", "Published, but nobody checked it yet.", "--ink"],
  reviewed: ["Reviewed", "Two people from outside reviewed it.", "--yes"],
  reproduced: ["Reproduced", "Someone else got the same result.", "--yes"],
  disputed: ["Disputed", "A serious objection is open.", "--feather"],
  corrected: ["Corrected", "The authors fixed a problem.", "--maybe"],
  withdrawn: ["Withdrawn", "The authors no longer stand by it.", "--muted"],
};

export const OUTCOMES = {
  open: "Open",
  answered: "Answered",
  upheld: "Upheld",
};

export const MEDALS = {
  changed_my_mind: [
    "Changed my mind",
    "Changed an answer in public, and said why",
  ],
  reproduced: ["Reproduced", "Repeated someone else's result"],
  careful_reviewer: [
    "Careful reviewer",
    "An author and an outsider both found a review useful",
  ],
  bridge: ["Bridge", "Published with people from another country"],
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "12 objections, 9 upheld". Plain counts, never one total score. */
export const trackRecord = (counts) =>
  [
    counts.records && plural(counts.records, "published record"),
    counts.reviews && plural(counts.reviews, "review"),
    counts.objections &&
      `${plural(counts.objections, "objection")}, ${counts.objections_upheld} upheld`,
    counts.attempts &&
      plural(
        counts.attempts,
        "attempt to repeat a result",
        "attempts to repeat a result",
      ),
    counts.corrected &&
      plural(
        counts.corrected,
        "own mistake corrected",
        "own mistakes corrected",
      ),
  ].filter(Boolean);

/** "Student, Physics, Example University". Hidden things are just missing. */
export const about = (person) =>
  [person.position, person.department, person.institution]
    .filter(Boolean)
    .join(", ");

export const listOf = (text) =>
  [...new Set(text.split(",").map((part) => part.trim()))].filter(Boolean);
