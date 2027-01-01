import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';

// The same keys and signatures as dashboard/src/lib/keys.js and
// core/identity.py. The secret stays in the phone's own safe storage.

const bytes = (text) => new TextEncoder().encode(text);

export const encode = (data) =>
  btoa(String.fromCharCode(...data))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
export const decode = (text) =>
  Uint8Array.from(
    atob(text.replaceAll('-', '+').replaceAll('_', '/')),
    (letter) => letter.charCodeAt(0),
  );

export const publicKey = (secret) =>
  encode(ed25519.getPublicKey(decode(secret)));

/** What a device signs: what it's for, and for which server. */
export const message = (purpose, server, question, key, extra = '') =>
  ['asch', 'v1', purpose, server, question, key, extra].join('\n');

export const sign = (secret, ...parts) =>
  encode(ed25519.sign(bytes(message(...parts)), decode(secret)));

export function isSigned(key, signature, ...parts) {
  try {
    return ed25519.verify(
      decode(signature),
      bytes(message(...parts)),
      decode(key),
    );
  } catch {
    return false;
  }
}

/** The secret key in a recovery code, or "" if it can't be one. */
export function secretFromCode(typed) {
  const code = typed
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replaceAll('O', '0')
    .replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{32}$/.test(code)
    ? encode(sha256(bytes(`asch-recovery-v1\n${code}`)))
    : '';
}
