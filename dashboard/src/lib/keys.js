// The secret key of this browser. It's made here and the browser doesn't give it
// out again, not even to our own code: we can only ask it to sign something.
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

export const sign = async (device, ...parts) =>
  encode(
    await crypto.subtle.sign(ED25519, device.secret, text(message(...parts))),
  );

/** Browsers only allow keys on https or on the computer itself. */
export async function canUseKeys() {
  try {
    await crypto.subtle.generateKey(ED25519, false, ["sign", "verify"]);
    return true;
  } catch {
    return false;
  }
}

export async function newDevice() {
  if (!crypto.subtle)
    throw Error(
      "This connection isn't encrypted, so your browser can't keep a key here. Use https, or open Asch on the computer itself.",
    );
  const pair = await crypto.subtle.generateKey(ED25519, false, [
    "sign",
    "verify",
  ]);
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

// how browsers want a secret Ed25519 key: this, then the 32 bytes (RFC 8410)
const PKCS8 = [
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04,
  0x22, 0x04, 0x20,
];

export async function deviceFromSeed(seed) {
  const secret = await crypto.subtle.importKey(
    "pkcs8",
    new Uint8Array([...PKCS8, ...new Uint8Array(seed)]),
    ED25519,
    true,
    ["sign"],
  );
  const { x } = await crypto.subtle.exportKey("jwk", secret);
  return { key: x, secret };
}

export async function deviceFromCode(typed) {
  const code = cleanRecoveryCode(typed);
  if (!code) throw Error("A recovery code has 32 letters and numbers.");
  if (!crypto.subtle)
    throw Error("Recovery codes only work on https or on the computer itself.");
  return deviceFromSeed(
    await crypto.subtle.digest("SHA-256", text(`asch-recovery-v1\n${code}`)),
  );
}
