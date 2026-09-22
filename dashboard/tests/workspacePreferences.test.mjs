import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultPreferences,
  normalizePreferences,
  readPreferences,
} from "../src/lib/workspacePreferences.js";
test("device preferences reject malformed and unsupported settings", () => {
  for (const value of [
    null,
    false,
    [],
    "broken",
    {
      appearance: "unknown",
      speechRate: 100,
      motion: "false",
      speechLanguage: "bad",
    },
  ])
    assert.deepEqual(normalizePreferences(value), defaultPreferences);
});
test("device preferences preserve supported accessibility and speech choices", () => {
  const choices = {
    appearance: "contrast",
    textSize: "large",
    motion: false,
    speechRate: 0.8,
    speechLanguage: "hi-IN",
    memoryEnabled: true,
  };
  assert.deepEqual(normalizePreferences(choices), choices);
  assert.deepEqual(
    readPreferences({ getItem: () => JSON.stringify(choices) }),
    choices,
  );
});
test("blocked and corrupt browser storage use usable defaults", () => {
  assert.deepEqual(
    readPreferences({
      getItem: () => {
        throw new Error("blocked");
      },
    }),
    defaultPreferences,
  );
  assert.deepEqual(readPreferences({ getItem: () => "{" }), defaultPreferences);
});
