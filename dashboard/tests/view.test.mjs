import assert from "node:assert/strict";
import test from "node:test";
import {
  canHaveKeys,
  inviteLink,
  phoneLink,
  phoneNeeds,
  serverForPhone,
} from "../src/lib/phone.js";
import {
  hidesSession,
  hidesVotes,
  readView,
  saveView,
  showsScore,
  viewText,
  withView,
} from "../src/lib/view.js";

const memory = () => {
  const data = {};
  return {
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => (data[key] = value),
  };
};

test("votes are hidden until you said what you think", () => {
  for (const status of ["queued", "running", "review"]) {
    assert.ok(hidesVotes(status, null));
    assert.ok(!hidesVotes(status, "right"));
    assert.ok(!hidesVotes(status, "looked"));
  }
  for (const status of ["approved", "rejected", "failed"])
    assert.ok(!hidesVotes(status, null));
});

test("the newest vote is hidden while its task needs you", () => {
  const session = { task_id: "a", verdict: {} };
  assert.ok(hidesSession(session, ["a"], null));
  assert.ok(hidesSession(session, undefined, null), "before the list is here");
  assert.ok(!hidesSession(session, ["b"], null));
  assert.ok(!hidesSession(session, ["a"], "problem"));
  assert.ok(hidesSession({ task_id: "a", verdict: null }, [], null));
  assert.equal(hidesSession(null, [], null), false);
});

test("the score doesn't give the votes away", () => {
  assert.ok(!showsScore({ score: 6.9, status: "review" }));
  assert.ok(showsScore({ score: 6.9, status: "approved" }));
  assert.ok(!showsScore({ score: null, status: "failed" }));
});

test("views are remembered, but not forever", () => {
  const storage = memory();
  for (let i = 0; i < 205; i++) saveView(`t${i}`, "right", storage);
  saveView("t204", "problem", storage);
  assert.equal(readView("t204", storage), "problem");
  assert.equal(readView("t0", storage), null);
  storage.setItem("asch.views", "broken");
  assert.equal(readView("t204", storage), null);
});

test("the audit log gets your first view and your reason", () => {
  assert.equal(
    withView("problem", " The sample is small. "),
    "Before seeing the votes: I see a problem. The sample is small.",
  );
  assert.equal(withView("looked", "ok"), "Looked at the votes first. ok");
  assert.equal(withView(null, "ok"), "ok");
  assert.equal(viewText("unsure"), "You said: I'm not sure.");
  assert.equal(viewText(null), "");
});

test("the code has an address the phone can reach", () => {
  const at = (hostname) => ({ hostname, origin: `http://${hostname}:8000` });
  assert.equal(
    serverForPhone(at("localhost"), "http://10.0.0.2:8000"),
    "http://10.0.0.2:8000",
  );
  assert.equal(serverForPhone(at("127.0.0.1"), ""), "");
  assert.equal(
    serverForPhone(at("192.168.1.5"), ""),
    "http://192.168.1.5:8000",
  );
  const secure = "https://pc.tail1.ts.net";
  assert.equal(serverForPhone(at("192.168.1.5"), secure), secure);
  assert.match(phoneNeeds(secure), /Tailscale/);
  assert.match(phoneNeeds("http://192.168.1.5:8000"), /same wifi/);
  assert.equal(
    phoneLink("http://10.0.0.2:8000"),
    "asch://connect?server=http%3A%2F%2F10.0.0.2%3A8000",
  );
  assert.equal(
    phoneLink("https://a.ts.net", { key: "K", code: "C", minutes: 10 }),
    "asch://connect?server=https%3A%2F%2Fa.ts.net&key=K&code=C",
  );
  assert.equal(
    inviteLink(at("localhost"), secure, "abc"),
    "https://pc.tail1.ts.net/#join=abc",
  );
  assert.equal(
    inviteLink(at("localhost"), "", "abc"),
    "http://localhost:8000/#join=abc",
  );
  // browsers only make keys on https or on the computer itself
  for (const [link, fine] of [
    ["https://pc.tail1.ts.net/#join=abc", true],
    ["http://localhost:8000/#join=abc", true],
    ["http://192.168.1.5:8000/#join=abc", false],
  ])
    assert.equal(canHaveKeys(link), fine, link);
});
