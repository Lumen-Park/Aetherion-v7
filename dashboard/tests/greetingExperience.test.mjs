import test from "node:test";
import assert from "node:assert/strict";
import {
  GREETING_STORAGE_KEY,
  createGreeting,
  createGreetingStore,
  localDaypart,
  readPresence,
  returnKind,
} from "../src/lib/greetingExperience.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const instant = Date.parse("2026-09-13T12:30:00Z");

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    values,
  };
}

function pageFixture(storage = memoryStorage(), initiallyHidden = false) {
  let clock = instant;
  const page = new EventTarget();
  const doc = new EventTarget();
  doc.hidden = initiallyHidden;
  const timers = new Map();
  let timerId = 0;
  const store = createGreetingStore({
    window: page,
    document: doc,
    storage,
    now: () => clock,
    timeZone: "UTC",
    setInterval(callback) {
      const id = ++timerId;
      timers.set(id, callback);
      return id;
    },
    clearInterval: (id) => timers.delete(id),
  });
  return {
    store,
    storage,
    timers,
    advance: (duration) => (clock += duration),
    visibility(hidden) {
      doc.hidden = hidden;
      doc.dispatchEvent(new Event("visibilitychange"));
    },
    pageEvent: (name) => page.dispatchEvent(new Event(name)),
    now: () => clock,
  };
}

test("first greetings follow the user's local daypart, including midnight and DST", () => {
  const now = Date.parse("2026-09-13T00:30:00Z");
  assert.equal(localDaypart(now, "Asia/Kolkata"), "dawn");
  assert.equal(localDaypart(now, "Asia/Tokyo"), "morning");
  assert.equal(localDaypart(now, "America/Los_Angeles"), "evening");
  assert.equal(localDaypart(now, "UTC"), "night");
  assert.equal(
    createGreeting({ now, timeZone: "Asia/Kolkata" }).greeting,
    "Good morning",
  );
  assert.equal(
    createGreeting({ now: instant, timeZone: "UTC" }).greeting,
    "Good afternoon",
  );
  assert.equal(
    localDaypart(Date.parse("2026-03-08T10:30:00Z"), "America/Los_Angeles"),
    "night",
  );
  assert.doesNotThrow(() => localDaypart(now, "Not/A_Timezone"));
});

test("short breaks, minutes, hours and days have distinct return copy", () => {
  for (const [absence, kind] of [
    [0, "brief"],
    [MINUTE - 1, "brief"],
    [MINUTE, "minutes"],
    [HOUR - 1, "minutes"],
    [HOUR, "hours"],
    [24 * HOUR - 1, "hours"],
    [24 * HOUR, "days"],
  ])
    assert.equal(returnKind(instant, instant - absence), kind);
  const prompts = [10_000, 2 * MINUTE, 2 * HOUR, 2 * 24 * HOUR].map(
    (absence) =>
      createGreeting({
        now: instant,
        previousSeenAt: instant - absence,
        timeZone: "UTC",
      }).prompt,
  );
  assert.equal(new Set(prompts).size, 4);
  assert.equal(returnKind(instant, instant + 1), "first");
  assert.equal(returnKind(instant, null), "first");
});

test("copy rotates on consecutive visits without ignoring the current local time", () => {
  const options = {
    now: instant,
    previousSeenAt: instant - 3 * MINUTE,
    timeZone: "UTC",
  };
  const copies = [1, 2, 3].map((sequence) =>
    createGreeting({ ...options, sequence }),
  );
  assert.equal(new Set(copies.map((copy) => copy.prompt)).size, 3);
  assert.ok(copies.every((copy) => copy.prompt.includes("afternoon")));
  assert.match(
    createGreeting({ ...options, timeZone: "Asia/Tokyo" }).prompt,
    /evening/,
  );
});

test("a new background tab first greets the user when it becomes visible", () => {
  const fixture = pageFixture(memoryStorage(), true);
  fixture.store.subscribe(() => {});
  assert.equal(fixture.storage.getItem(GREETING_STORAGE_KEY), null);
  assert.equal(fixture.timers.size, 0);
  fixture.advance(6 * HOUR);
  fixture.visibility(false);
  assert.equal(fixture.store.getSnapshot().kind, "first");
  assert.equal(fixture.store.getSnapshot().greeting, "Good evening");
  assert.equal(fixture.timers.size, 1);
  fixture.store.dispose();
});

test("component remounts and heartbeat updates do not change the displayed invitation", () => {
  const fixture = pageFixture();
  let updates = 0;
  const unsubscribe = fixture.store.subscribe(() => updates++);
  const first = fixture.store.getSnapshot();
  assert.equal(first.kind, "first");
  unsubscribe();
  fixture.advance(2 * HOUR);
  for (const callback of fixture.timers.values()) callback();
  fixture.store.subscribe(() => updates++);
  assert.strictEqual(fixture.store.getSnapshot(), first);
  assert.equal(updates, 0);
  assert.equal(fixture.timers.size, 1);
  fixture.store.dispose();
  assert.equal(fixture.timers.size, 0);
});

test("actual returns refresh once, preserve total time away, and work between subscribed views", () => {
  const fixture = pageFixture();
  let updates = 0;
  const unsubscribe = fixture.store.subscribe(() => updates++);
  fixture.visibility(true);
  fixture.advance(2 * MINUTE);
  fixture.pageEvent("pagehide");
  fixture.visibility(false);
  fixture.pageEvent("pageshow");
  assert.equal(updates, 1);
  assert.equal(fixture.store.getSnapshot().kind, "minutes");
  const minuteCopy = fixture.store.getSnapshot();
  unsubscribe();
  fixture.visibility(true);
  fixture.advance(2 * HOUR);
  fixture.visibility(false);
  fixture.store.subscribe(() => updates++);
  assert.equal(fixture.store.getSnapshot().kind, "hours");
  assert.notEqual(fixture.store.getSnapshot().prompt, minuteCopy.prompt);
  fixture.store.dispose();
});

test("a reload restores the recorded absence while storing no identity or user content", () => {
  const fixture = pageFixture();
  fixture.store.subscribe(() => {});
  fixture.pageEvent("pagehide");
  fixture.store.dispose();
  const record = JSON.parse(fixture.storage.getItem(GREETING_STORAGE_KEY));
  assert.deepEqual(Object.keys(record).sort(), [
    "lastSeenAt",
    "leftAt",
    "sequence",
    "version",
  ]);
  const newPage = new EventTarget();
  const newDocument = new EventTarget();
  newDocument.hidden = false;
  const restored = createGreetingStore({
    window: newPage,
    document: newDocument,
    storage: fixture.storage,
    now: () => fixture.now() + 3 * HOUR,
    timeZone: "UTC",
  });
  assert.equal(restored.getSnapshot().kind, "hours");
  assert.equal(readPresence(fixture.storage, instant).lastSeenAt, instant);
  restored.dispose();
});

test("corrupt, future-dated and denied storage fall back to a functioning first visit", () => {
  const storage = memoryStorage();
  for (const value of [
    "broken JSON",
    "null",
    JSON.stringify({ version: 1, lastSeenAt: instant + HOUR }),
    JSON.stringify({
      version: 1,
      lastSeenAt: instant,
      leftAt: null,
      sequence: -1,
    }),
  ]) {
    storage.setItem(GREETING_STORAGE_KEY, value);
    assert.equal(readPresence(storage, instant), null);
  }
  const fixture = pageFixture({
    getItem() {
      throw Error("denied");
    },
    setItem() {
      throw Error("denied");
    },
  });
  fixture.store.subscribe(() => {});
  assert.equal(fixture.store.getSnapshot().kind, "first");
  fixture.visibility(true);
  fixture.advance(MINUTE);
  fixture.visibility(false);
  assert.equal(fixture.store.getSnapshot().kind, "minutes");
  fixture.store.dispose();
});
