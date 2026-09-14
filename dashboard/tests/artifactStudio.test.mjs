import test from "node:test";
import assert from "node:assert/strict";
import {
  compareArtifact,
  createArtifactDrafts,
  savedArtifactDraft,
  artifactFilename,
} from "../src/lib/artifactStudio.js";

test("comparison preserves both documents, including empty lines and repeated text", () => {
  for (const [before, after] of [
    ["", "First line"],
    ["Last line", ""],
    [
      "# Brief\n\nOld outcome\n\nScope\nKeep\n",
      "# Brief\n\nNew outcome\n\nScope\nKeep\nNext\n",
    ],
    ["one\none\ntwo\none", "one\ntwo\none\ntwo"],
    ["a\r\nb\r\n", "a\nb\n"],
  ]) {
    const rows = compareArtifact(before, after);
    assert.equal(
      rows
        .filter((row) => row.type !== "added")
        .map((row) => row.text)
        .join("\n"),
      before,
    );
    assert.equal(
      rows
        .filter((row) => row.type !== "removed")
        .map((row) => row.text)
        .join("\n"),
      after,
    );
  }
  assert.deepEqual(compareArtifact("Unchanged", "Unchanged"), []);
  assert.deepEqual(
    compareArtifact("a\nb\nc", "a\nB\nc").map((row) => row.type),
    ["same", "removed", "added", "same"],
  );
});

test("large comparisons use bounded alignment work without losing the content", () => {
  const before = Array.from({ length: 1000 }, (_, i) => `Before ${i}`).join(
    "\n",
  );
  const after = Array.from({ length: 1000 }, (_, i) => `After ${i}`).join("\n");
  const rows = compareArtifact(before, after);
  assert.equal(rows.length, 2000);
  assert.equal(
    rows
      .filter((row) => row.type === "removed")
      .map((row) => row.text)
      .join("\n"),
    before,
  );
  assert.equal(
    rows
      .filter((row) => row.type === "added")
      .map((row) => row.text)
      .join("\n"),
    after,
  );
});

test("account-scoped drafts survive panel changes and retain the unload warning until all are saved", () => {
  const listeners = new Map();
  const drafts = createArtifactDrafts({
    addEventListener: (key, value) => listeners.set(key, value),
    removeEventListener: (key) => listeners.delete(key),
  });
  drafts.keep("alice:doc", {
    content: "Alice's unsaved edit",
    base: { revision: 1 },
  });
  drafts.keep("bob:doc", { content: "Bob's edit", base: { revision: 2 } });
  assert.equal(drafts.get("alice:doc").content, "Alice's unsaved edit");
  assert.equal(drafts.get("bob:doc").content, "Bob's edit");
  const event = {
    preventDefault() {
      this.prevented = true;
    },
  };
  listeners.get("beforeunload")(event);
  assert.equal(event.prevented, true);
  drafts.forget("alice:doc");
  assert.equal(drafts.get("alice:doc"), undefined);
  assert.equal(listeners.has("beforeunload"), true);
  drafts.forget("bob:doc");
  assert.equal(listeners.size, 0);
});

test("save completion preserves typing that happened while the request was in flight", () => {
  const saved = { content: "Sent to server", revision: 2 };
  assert.equal(
    savedArtifactDraft("Sent to server", "Sent to server", saved),
    saved.content,
  );
  assert.equal(
    savedArtifactDraft("More edits since send", "Sent to server", saved),
    "More edits since send",
  );
  assert.equal(savedArtifactDraft("", "Sent to server", saved), "");
});

test("export names strip path separators and keep a useful document title", () => {
  assert.equal(artifactFilename("Launch brief"), "Launch brief.md");
  assert.equal(
    artifactFilename("../../report\\notes"),
    "..-..-report-notes.md",
  );
  assert.equal(artifactFilename(""), "aetherion-document.md");
});
