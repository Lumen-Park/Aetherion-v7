import assert from "node:assert/strict";
import test from "node:test";
import { newlyWaiting, WAITING } from "../src/lib/alerts.js";

test("the notification doesn't tell how the judges voted", () => {
  assert.doesNotMatch(JSON.stringify(WAITING), /object|disagree|reject|yes/i);
});

test("only tasks that just started waiting", () => {
  assert.deepEqual(newlyWaiting(["b"], ["new", "b", "a"]), ["new", "a"]);
  assert.deepEqual(newlyWaiting(["a"], []), []);
});

test("the first look is quiet", () => {
  assert.deepEqual(newlyWaiting(null, ["a"]), []);
});
