import test from "node:test";
import assert from "node:assert/strict";
import { localMoment } from "../src/lib/experience.js";

test("greetings follow local timezone across midnight and daylight-saving transitions", () => {
  const date = new Date("2026-09-12T00:30:00Z");
  assert.equal(
    localMoment(date, "en-US", "Asia/Tokyo").greeting,
    "Good morning",
  );
  assert.equal(
    localMoment(date, "en-US", "America/Los_Angeles").greeting,
    "Good evening",
  );
  assert.equal(
    localMoment(new Date("2026-09-12T07:00:00Z"), "en-US", "Asia/Kolkata")
      .greeting,
    "Good afternoon",
  );
  assert.equal(
    localMoment(
      new Date("2026-03-08T10:30:00Z"),
      "en-US",
      "America/Los_Angeles",
    ).time,
    "03:30 AM",
  );
});
