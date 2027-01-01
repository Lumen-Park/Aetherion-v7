import assert from "node:assert";
import { test } from "node:test";
import { countVotes, onlyModel, sessionText } from "../src/lib/council.js";
import { seatPaths } from "../src/lib/seats.js";
import { isActive, stepText } from "../src/lib/tasks.js";

test("there is one seat per judge", () => {
  for (const count of [1, 3, 7]) {
    const seats = seatPaths(count);
    assert.equal(new Set(seats).size, count);
    assert.ok(seats.every((path) => !path.includes("NaN")));
  }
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
});
