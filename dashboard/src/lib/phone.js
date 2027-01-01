const LOCAL = /^(localhost|127\.|\[?::1\]?$|0\.0\.0\.0$)/;

/**
 * The address a phone can use. If you opened Asch with a real address, that one
 * works. On the computer itself it's "localhost", so we ask the server.
 */
export const serverForPhone = ({ hostname, origin }, address) =>
  LOCAL.test(hostname) ? address || "" : origin;

/** What's in the code. The phone app reads it in src/api/address.js. */
export const phoneLink = (server) =>
  `asch://connect?server=${encodeURIComponent(server)}`;
