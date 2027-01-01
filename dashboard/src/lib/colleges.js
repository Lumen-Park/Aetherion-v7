// Words for college reviews. The phone app has a copy in its words.js.

// the steps in order: [stage on the server, name, what happens]
export const STEPS = [
  ["checking", "Checks", "Three people per college check it alone."],
  ["president", "President", "One person sums up the checks."],
  ["clerk", "Clerk", "Asch gives every judge the same version."],
  ["judges", "Judges", "Seven AI judges answer the objections and vote."],
  ["decision", "Owner", "The owner has the last word."],
];

export const ENDINGS = {
  accepted: "Accepted",
  changes: "Needs changes",
  rejected: "Rejected",
  stopped: "Stopped",
};

export const HOLDS_UP = {
  yes: ["Yes", "It holds up", "--yes"],
  changes: ["With changes", "It needs changes", "--maybe"],
  no: ["No", "It doesn't hold up", "--no"],
};

export const DECISIONS = {
  accepted: "Accept it",
  changes: "Ask for changes",
  rejected: "Reject it",
};

/** Which step is it at? After the end it's one past the last step. */
export const stepNumber = (stage) =>
  stage in ENDINGS ? STEPS.length : STEPS.findIndex(([name]) => name === stage);

const names = (people) => {
  const list = people.map((person) => person.name);
  const last = list.pop();
  return list.length ? `${list.join(", ")} and ${last}` : last;
};

/** "Waiting for Ben and Eve" */
export function whereText({ stage, running, waiting_for: people }) {
  if (stage in ENDINGS) return ENDINGS[stage];
  if (running)
    return stage === "judges"
      ? "The judges are reading it"
      : "An AI reviewer is reading it";
  if (stage === "judges") return "The judges haven't finished";
  return people.length ? `Waiting for ${names(people)}` : "Waiting";
}

/** "2 of 7 judges say it's right" */
export const objectionText = ({ answers }) =>
  answers.length
    ? `${answers.filter((answer) => answer.holds).length} of ${answers.length} judges say it's right`
    : "The judges have to answer it";

/** The same review for the 3D room. */
export const forRoom = (review, judges) => ({
  status: review.stage === "accepted" ? "APPROVED" : "REVIEW",
  screen: [
    ENDINGS[review.stage] || STEPS.find(([stage]) => stage === review.stage)[1],
    `${review.checks} of ${review.places} checks, ${review.votes.length} of 7 judges`,
  ],
  pack: {
    seats: judges.map((role, i) => ({ id: String(i + 1), role })),
  },
  votes: review.votes.map((vote) => ({
    seat: String(judges.indexOf(vote.judge) + 1),
    verdict: vote.verdict === "approve" ? "accept" : vote.verdict,
  })),
  colleges: review.colleges.map(({ name, done }) => ({
    name,
    done,
    objected: review.objections.some((item) => item.college === name),
  })),
});

/** Put people in a college. They leave their old one, everyone checks once. */
export const withPeople = (chosen, name, people) => {
  const here = people.map((person) => person.id);
  const others = Object.entries(chosen).map(([college, list]) => [
    college,
    list.filter((person) => !here.includes(person.id)),
  ]);
  return { ...Object.fromEntries(others), [name]: people };
};

/** The people who don't have a college yet. */
export const notPicked = (chosen, people = []) => {
  const taken = Object.values(chosen)
    .flat()
    .map((person) => person.id);
  return people.filter((person) => !taken.includes(person.id));
};
