// The judge panel is the Asch emblem: three feathers in each wing and the one
// in the middle make seven judges. Their outlines fit the vote-*.webp pictures.
const LEFT_WING = [
  // bottom, middle, top
  "23,435 17,455 25,490 42,530 68,562 87,580 110,591 140,600 170,614 204,642 230,672 241,684 244,660 246,625 241,598 226,573 201,553 170,538 130,517 88,493 60,472 37,448 29,436",
  "43,283 30,310 25,345 28,387 43,427 64,457 88,478 130,508 170,532 210,555 235,577 250,602 254,608 262,592 270,562 270,540 264,518 246,493 216,467 181,442 146,415 103,377 92,363 74,336 57,303 49,285",
  "121,139 100,168 80,205 71,250 75,292 88,327 104,357 125,383 146,406 170,432 210,464 245,492 264,515 274,540 277,557 316,560 353,574 353,550 346,510 328,470 292,423 247,373 207,328 182,300 168,287 150,246 138,215 131,190 127.5,165 126,146",
];
const FEATHER =
  "330,70 468,70 468,460 445,495 412,510 410,585 388,585 386,510 352,495 330,460";

const mirror = (points) =>
  points
    .split(" ")
    .map((point) => {
      const [x, y] = point.split(",").map(Number);
      return `${799 - x},${y}`;
    })
    .join(" ");

/** The outline of every seat, left to right, in the VIEW_BOX. */
export const SEATS = [
  ...LEFT_WING,
  FEATHER,
  ...LEFT_WING.map(mirror).reverse(),
];
export const VIEW_BOX = "0 0 800 954";

// which seats are used when somebody switched judges off
const PLACES = [
  [],
  [3],
  [2, 4],
  [2, 3, 4],
  [1, 2, 4, 5],
  [1, 2, 3, 4, 5],
  [0, 1, 2, 4, 5, 6],
];

/** The seat of every judge, as indexes of SEATS. */
export const places = (count) => PLACES[count] || SEATS.map((_, i) => i);

/** The picture for a vote, a seat without one stays dark. */
export const LAYERS = {
  approve: "silver",
  abstain: "silver",
  revision: "dipped",
  reject: "blue",
};

/** How many judges reject or want changes. */
export const countObjections = (votes = []) =>
  votes.filter(({ verdict }) => verdict === "reject" || verdict === "revision")
    .length;

/** Text and colour for every verdict the judge panel can give. */
export const VERDICTS = {
  approve: { label: "Approve", color: "var(--ink)" },
  revision: { label: "Needs changes", color: "var(--feather)" },
  reject: { label: "Reject", color: "var(--feather)" },
  abstain: { label: "No opinion", color: "var(--empty)" },
  APPROVED: { label: "Approved", color: "var(--ink)" },
  REVISION_REQUIRED: { label: "Needs changes", color: "var(--feather)" },
  REJECTED: { label: "Rejected", color: "var(--feather)" },
};

/** AschPrime -> Asch Prime, PhysicistAgent -> Physicist */
export const niceName = (name = "") =>
  name
    .replace(/^Aetherion/, "Asch") // votes from before the rename
    .replace(/Agent$/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
