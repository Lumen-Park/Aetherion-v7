import { ed25519 } from "@noble/curves/ed25519.js";

export { sha256 } from "@noble/hashes/sha2.js";
export const publicKey = (secret) => ed25519.getPublicKey(secret);
export const sign = (secret, data) => ed25519.sign(data, secret);
