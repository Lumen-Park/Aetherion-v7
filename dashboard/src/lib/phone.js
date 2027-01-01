const LOCAL = /^(localhost|127\.|\[?::1\]?$|0\.0\.0\.0$)/;

/**
 * The address a phone can use. An encrypted one is always best. If you opened
 * Asch with a real address, that one works too. On the computer itself it's
 * "localhost", so we ask the server.
 */
export const serverForPhone = ({ hostname, origin }, address) =>
  address?.startsWith("https://") || LOCAL.test(hostname)
    ? address || ""
    : origin;

/** What's in the code. The phone app reads it in src/api/address.js. `key` is
 * the server's public key, and `code` connects the phone to your account. */
export const phoneLink = (server, { key, code } = {}) =>
  [
    `asch://connect?server=${encodeURIComponent(server)}`,
    key && `key=${key}`,
    code && `code=${code}`,
  ]
    .filter(Boolean)
    .join("&");

/** After the # so it never shows up in the logs of a server or a proxy. */
export const inviteLink = (location, address, code) =>
  `${serverForPhone(location, address) || location.origin}/#join=${code}`;

/** Browsers only make keys on https or on the computer itself. */
export const canHaveKeys = (link) => {
  const { protocol, hostname } = new URL(link);
  return protocol === "https:" || LOCAL.test(hostname);
};

/** What the phone needs to reach this address. */
export function phoneNeeds(server) {
  if (/\.ts\.net(:\d+)?$/.test(server))
    return "Turn on Tailscale on your phone first. The connection is encrypted, so it works everywhere.";
  if (server.startsWith("https://"))
    return "The connection is encrypted, so it works everywhere.";
  return "Your phone has to be on the same wifi. This connection isn't encrypted, so only use it at home.";
}
