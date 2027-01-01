import assert from "node:assert/strict";
import test from "node:test";
import { moveOldNames } from "../src/lib/oldNames.js";
import { niceName } from "../src/lib/seats.js";

class FakeStorage {
  getItem(key) {
    return Object.hasOwn(this, key) ? this[key] : null;
  }
  setItem(key, value) {
    this[key] = value;
  }
  removeItem(key) {
    delete this[key];
  }
}

test("things saved under the old name are kept", () => {
  const storage = new FakeStorage();
  storage.setItem("aetherion_token", "abc");
  storage.setItem("aetherion_operator_profile", '["Aetherion Prime"]');
  storage.setItem("aetherion_workspace", "old");
  storage.setItem("asch_workspace", "new");
  storage.setItem("other", "1");
  moveOldNames(storage);
  assert.deepEqual(
    { ...storage },
    {
      asch_token: "abc",
      asch_operator_profile: '["Asch Prime"]',
      asch_workspace: "new",
      other: "1",
    },
  );
});

test("old votes show the new judge name", () => {
  assert.equal(niceName("AetherionPrime"), "Asch Prime");
  assert.equal(niceName("PhysicistAgent"), "Physicist");
});
