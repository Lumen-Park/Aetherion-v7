import assert from "node:assert/strict";
import test from "node:test";
import { newlyWaiting, voteAlert } from "../src/lib/alerts.js";

const votes = (...verdicts) => verdicts.map((verdict) => ({ verdict }));
const yes = (n) => Array(n).fill("approve");

test("one judge disagrees", () => {
  assert.deepEqual(voteAlert(votes(...yes(6), "reject")), {
    title: "One judge disagrees",
    body: "Six said yes. One objected. The result waits for you.",
  });
});

test("counts objections and wanted changes", () => {
  const { title, body } = voteAlert(votes(...yes(4), "reject", "revision"));
  assert.equal(title, "Two judges disagree");
  assert.match(body, /Four said yes. One objected. One asked for changes/);
});

test("doesn't invent a disagreement", () => {
  assert.equal(voteAlert(votes(...yes(7))).title, "A task needs your decision");
  assert.equal(voteAlert().body, "The result waits for you.");
});

test("only tells you once", () => {
  const before = new Map([
    ["old", "review"],
    ["a", "running"],
  ]);
  const tasks = ["old", "a", "new"].map((id) => ({
    task_id: id,
    status: "review",
  }));
  assert.deepEqual(
    newlyWaiting(before, tasks).map((task) => task.task_id),
    ["a", "new"],
  );
});
