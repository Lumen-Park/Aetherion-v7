// The secret key of this browser. It's made here and the browser doesn't give it
// out again, not even to our own code: we can only ask it to sign something.
// On plain http browsers refuse to do that. Then lib/softKeys.js makes the key,
// it also stays here, but it isn't locked away as well.
// The same signatures as core/identity.py on the server.

const ED25519 = { name: "Ed25519" };
const text = (value) => new TextEncoder().encode(value);

export const encode = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

/** What a device signs: what it's for, and for which server. */
export const message = (purpose, server, question, key, extra = "") =>
  ["asch", "v1", purpose, server, question, key, extra].join("\n");

const soft = () => import("./softKeys.js");
const isSoft = (device) => device.secret instanceof Uint8Array;

export const sign = async (device, ...parts) => {
  const data = text(message(...parts));
  return encode(
    isSoft(device)
      ? (await soft()).sign(device.secret, data)
      : await crypto.subtle.sign(ED25519, device.secret, data),
  );
};

async function browserKey() {
  try {
    return await crypto.subtle.generateKey(ED25519, false, ["sign", "verify"]);
  } catch {
    return null; // plain http, or an old browser
  }
}

export async function newDevice() {
  const pair = await browserKey();
  if (!pair) return deviceFromSeed(crypto.getRandomValues(new Uint8Array(32)));
  const key = encode(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { key, secret: pair.privateKey };
}

/* --- recovery code ------------------------------------------------------- */

// no I, L, O or U, they look like other letters
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 32; // 5 bits each, 160 in total

/** "7K3M-..." for on paper. Only the key we make from it goes to the server. */
export const newRecoveryCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(LENGTH)),
    (byte) => LETTERS[byte % 32],
  )
    .join("")
    .match(/.{4}/g)
    .join("-");

/** What someone typed, without the small mistakes. "" if it can't be a code. */
export function cleanRecoveryCode(typed) {
  const code = typed
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replaceAll("O", "0")
    .replace(/[IL]/g, "1");
  return code.length === LENGTH && [...code].every((c) => LETTERS.includes(c))
    ? code
    : "";
}

export async function deviceFromSeed(seed) {
  const secret = new Uint8Array(seed);
  return { key: encode((await soft()).publicKey(secret)), secret };
}

export async function deviceFromCode(typed) {
  const code = cleanRecoveryCode(typed);
  if (!code) throw Error("A recovery code has 32 letters and numbers.");
  return deviceFromSeed(
    (await soft()).sha256(text(`asch-recovery-v1\n${code}`)),
  );
}
