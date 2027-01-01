import assert from "node:assert";
import { test } from "node:test";
import {
  countVotes,
  objectionText,
  onlyModel,
  sessionText,
} from "../src/lib/council.js";
import { countObjections, places, SEATS } from "../src/lib/seats.js";
import { isActive, isLoading, stepText } from "../src/lib/tasks.js";

test("every judge gets their own feather of the emblem", () => {
  assert.equal(new Set(SEATS).size, 7);
  assert.ok(SEATS.every((points) => !points.includes("NaN")));
  for (const count of [1, 2, 3, 4, 5, 6, 7]) {
    const seats = places(count);
    assert.equal(new Set(seats).size, count);
    assert.ok(seats.every((seat) => SEATS[seat]));
  }
});

test("objections are counted, also when the panel approved", () => {
  const votes = ["approve", "reject", "revision", "abstain"].map((verdict) => ({
    verdict,
  }));
  assert.equal(countObjections(votes), 2);
  assert.equal(objectionText({ votes }), "2 judges object");
  assert.equal(objectionText({ votes: [votes[1]] }), "1 judge objects");
  assert.equal(objectionText({ votes: [], verdict: null }), null);
  assert.equal(objectionText({ votes: [], verdict: {} }), "Nobody objects");
  assert.equal(objectionText(null), null);
});

test("the verdict is a normal word, not REVISION_REQUIRED", () => {
  const verdict = { verdict: "REVISION_REQUIRED", score: 6.86 };
  const session = { judges: ["A"], votes: [{}], verdict };
  assert.equal(sessionText(session), "Needs changes with 6.9 out of 10");
});

test("votes are counted in words", () => {
  const votes = ["approve", "revision", "approve"].map((verdict) => ({
    verdict,
  }));
  assert.equal(countVotes(votes), "2 approve, 1 want changes");
  assert.equal(countVotes([]), "");
});

test("it says when all judges used the same model", () => {
  const judges = ["A", "B"];
  const votes = [{ model: "llama3" }, { model: "llama3" }];
  assert.equal(onlyModel(votes, judges), "llama3");
  assert.equal(onlyModel(votes.slice(1), judges), ""); // still voting
  assert.equal(onlyModel([votes[0], { model: "qwen3.5:9b" }], judges), "");
  assert.equal(onlyModel([votes[0], {}], judges), ""); // an older vote
  assert.equal(onlyModel([{}, {}], judges), "");
});

test("the judge panel text follows the session", () => {
  const session = { judges: ["A", "B"], votes: [{}], verdict: null };
  assert.equal(sessionText(null), "The judge panel hasn't met yet.");
  assert.equal(sessionText(session), "1 of 2 judges voted");
  session.verdict = { verdict: "APPROVED", score: 8.55 };
  assert.match(sessionText(session), /^Approved with 8\.\d out of 10$/);
  session.verdict.verdict = "REVISION_REQUIRED"; // the name the backend uses
  assert.match(sessionText(session), /^Needs changes with/);
});

test("task steps are normal words, even for unknown steps", () => {
  assert.equal(
    stepText({ status: "running", state: "TESTING" }),
    "Running the tests",
  );
  assert.equal(stepText({ status: "running", state: "NEW_STEP" }), "Working");
  assert.ok(isActive({ status: "queued" }));
  assert.ok(!isActive({ status: "review" }) && !isActive(undefined));
  assert.ok(isLoading(null) && isLoading({ status: "review", result: null }));
  assert.ok(!isLoading({ status: "review", result: "done" }));
  assert.ok(!isLoading({ status: "approved", result: null }));
});
