import assert from "node:assert/strict";
import test from "node:test";
import {
  answerFrom,
  checksText,
  fileHash,
  resultText,
  stateText,
} from "../src/lib/blind.js";

test("what happens next", () => {
  const groups = [{ key: "a" }, { key: "b" }];
  const check = { groups, locked: 1, ready: false, todo: true };
  assert.equal(stateText(check), "Your answer is missing");
  assert.equal(stateText({ ...check, todo: false }), "1 of 2 answers locked");
  const open = { ...check, todo: false, ready: true };
  const outcome = { waiting: ["b"], independent: 1, results: [1] };
  assert.equal(stateText({ ...open, outcome }), "Waiting for one answer");
  assert.equal(
    stateText({
      ...open,
      outcome: { waiting: [], independent: 1.05, results: [1] },
    }),
    "Counts as 1.1 independent checks",
  );
});

test("a disagreement comes before any number", () => {
  const outcome = { waiting: [], independent: 1.3, results: [1, 2] };
  const check = { groups: [], ready: true, outcome };
  assert.equal(stateText(check), "The groups don't agree");
});

test("numbers and results in words", () => {
  assert.equal(checksText(1), "1 independent check");
  assert.equal(checksText(1.03), "1 independent check");
  assert.equal(checksText(2), "2 independent checks");
  const two = { result: "holds", groups: ["a", "b"] };
  assert.equal(resultText(two, 2), "Both groups say the claim holds.");
  assert.equal(resultText(two, 3), "2 of 3 groups say the claim holds.");
  assert.equal(
    resultText({ result: "fails", groups: ["a"] }, 2),
    "One group says the claim doesn't hold.",
  );
});

test("the form becomes an answer", () => {
  const form = { size: "", people: "Oliver, Emma\n", funding: " " };
  assert.deepEqual(answerFrom(form), {
    size: null,
    people: ["Oliver", "Emma"],
    funding: [],
  });
  assert.equal(answerFrom({ ...form, size: "40" }).size, 40);
});

test("a file's number", async () => {
  assert.equal(
    await fileHash(new Blob(["abc"])),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});
