import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as web from "../src/lib/colleges.js";

const phoneFile = new URL("../../asch-mobile/src/words.js", import.meta.url);
const phone = await import(
  `data:text/javascript,${encodeURIComponent(readFileSync(phoneFile, "utf8"))}`
);
const people = (...names) => names.map((name) => ({ name }));

test("says who everyone is waiting for", () => {
  const review = { stage: "checking", waiting_for: people("Ben", "Eve") };
  assert.equal(web.whereText(review), "Waiting for Ben and Eve");
  review.waiting_for = people("Ben", "Cleo", "Eve");
  assert.equal(web.whereText(review), "Waiting for Ben, Cleo and Eve");
  const judging = { stage: "judges", running: true, waiting_for: [] };
  assert.equal(web.whereText(judging), "The judges are reading it");
  assert.equal(web.whereText({ stage: "stopped", waiting_for: [] }), "Stopped");
});

test("counts what the judges say about an objection", () => {
  const answers = [{ holds: true }, { holds: false }, { holds: true }];
  assert.equal(web.objectionText({ answers }), "2 of 3 judges say it's right");
  assert.equal(
    web.objectionText({ answers: [] }),
    "The judges have to answer it",
  );
});

test("the steps are in order and end after the last one", () => {
  assert.equal(web.stepNumber("checking"), 0);
  assert.equal(web.stepNumber("decision"), 4);
  assert.equal(web.stepNumber("accepted"), 5);
});

test("the phone app uses the same words", () => {
  assert.deepEqual(
    web.STEPS.map(([stage, name]) => [stage, name]),
    phone.REVIEW_STEPS,
  );
  assert.deepEqual(web.ENDINGS, phone.ENDINGS);
  assert.deepEqual(web.DECISIONS, phone.DECISIONS);
  assert.deepEqual(
    Object.values(web.HOLDS_UP).map(([label]) => label),
    Object.values(phone.HOLDS_UP).map(({ label }) => label),
  );
});

test("the 3D room shows votes, colleges and objections", () => {
  const room = web.forRoom(
    {
      stage: "judges",
      checks: 3,
      places: 3,
      votes: [{ judge: "B", verdict: "approve" }],
      colleges: [{ name: "Engineering", done: true }],
      objections: [{ college: "Engineering" }],
    },
    ["A", "B"],
  );
  assert.deepEqual(room.votes, [{ seat: "2", verdict: "accept" }]);
  assert.deepEqual(room.colleges, [
    { name: "Engineering", done: true, objected: true },
  ]);
  assert.deepEqual(room.screen, ["Judges", "3 of 3 checks, 1 of 7 judges"]);
});

test("gives everyone only one college", () => {
  const [ben, eve, zoe] = ["ben", "eve", "zoe"].map((id) => ({ id }));
  const chosen = { Engineering: [ben, eve] };
  assert.deepEqual(web.withPeople(chosen, "Health", [ben, zoe]), {
    Engineering: [eve],
    Health: [ben, zoe],
  });
  assert.deepEqual(web.notPicked(chosen, [ben, zoe]), [zoe]);
  assert.deepEqual(web.notPicked(chosen), []);
});
