import assert from "node:assert/strict";
import test from "node:test";
import { about, listOf, trackRecord } from "../src/lib/network.js";

test("splits a list and drops the empty parts", () => {
  assert.deepEqual(listOf("physics, , optics ,"), ["physics", "optics"]);
});

test("describes a person without inventing an institution", () => {
  assert.equal(about({ name: "A", position: "Nurse" }), "Nurse");
  assert.equal(about({ name: "A" }), "");
});

test("only counts things that happened", () => {
  assert.deepEqual(trackRecord({}), []);
});
