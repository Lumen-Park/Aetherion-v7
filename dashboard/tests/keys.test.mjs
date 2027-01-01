import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanRecoveryCode,
  deviceFromCode,
  deviceFromSeed,
  message,
  newDevice,
  newRecoveryCode,
  sign,
} from "../src/lib/keys.js";

test("the same signature as the server and the phone", async () => {
  const device = await deviceFromSeed(
    Uint8Array.from({ length: 32 }, (_, i) => i),
  );
  assert.equal(device.key, "A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg");
  assert.equal(
    await sign(device, "login", "server", "question", device.key, "extra"),
    "QS53aJV9Vn7Ejsq4fvxsZAr6xL9hHQk21e5hIyHlTiHBX0G1w0KABDe2n70_bGTKAIid6_6-Ck_rd_Ex_Gj_Cg",
  );
});

test("the browser never gives the secret key out", async () => {
  const device = await newDevice();
  assert.match(device.key, /^[\w-]{43}$/);
  assert.equal(device.secret.extractable, false);
  await assert.rejects(crypto.subtle.exportKey("pkcs8", device.secret));
});

test("recovery codes forgive typing mistakes, but not wrong codes", async () => {
  const code = newRecoveryCode();
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.notEqual(code, newRecoveryCode());
  const { key } = await deviceFromCode(code);
  const sloppy = ` ${code.toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l")} `;
  assert.equal((await deviceFromCode(sloppy)).key, key);
  const wrong = (code[0] === "A" ? "B" : "A") + code.slice(1);
  assert.notEqual((await deviceFromCode(wrong)).key, key);
  for (const bad of ["", "ABCD", code + "A", "U".repeat(32)])
    assert.equal(cleanRecoveryCode(bad), "");
});

test("a message says what it's for", () => {
  assert.equal(message("a", "b", "c", "d"), "asch\nv1\na\nb\nc\nd\n");
});

test("a browser on plain http can have a key too", async (t) => {
  t.mock.method(crypto.subtle, "generateKey", async () => {
    throw new TypeError("only on https");
  });
  const device = await newDevice();
  assert.match(device.key, /^[\w-]{43}$/);
  assert.notEqual(device.key, (await newDevice()).key);
  const parts = ["login", "server", "question", device.key];
  const signature = await sign(device, ...parts);
  const publicKey = await crypto.subtle.importKey(
    "raw",
    Buffer.from(device.key, "base64url"),
    "Ed25519",
    false,
    ["verify"],
  );
  assert.ok(
    await crypto.subtle.verify(
      "Ed25519",
      publicKey,
      Buffer.from(signature, "base64url"),
      new TextEncoder().encode(message(...parts)),
    ),
  );
});
