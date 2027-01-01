const NAMES = [
  // no dot, like "my-pc". Not a number: 134744072 is the same as 8.8.8.8
  /^[a-z][a-z\d_-]*$/,
  /\.local$/,
  /^\[(::1|fe80:|f[cd])/,
];

// "192.168.1.5" -> [192, 168, 1, 5]. "192.168.1.5.example.com" is no number.
const numbers = (host) =>
  /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ? host.split('.').map(Number) : [];

const isNearby = (host) => {
  const [a, b] = numbers(host);
  return (
    a === 10 ||
    a === 127 ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 169 && b === 254) ||
    NAMES.some((pattern) => pattern.test(host))
  );
};
// Tailscale encrypts everything between your own devices, also plain http
const isTailscale = (host) => {
  const [a, b] = numbers(host);
  return (a === 100 && b >= 64 && b < 128) || host.endsWith('.ts.net');
};

const hostOf = (server) =>
  server
    .replace(/^https?:\/\//, '')
    .replace(/:\d+$/, '')
    .toLowerCase();

export const isEncrypted = (server) => server.startsWith('https://');
export const usesTailscale = (server) => isTailscale(hostOf(server));

/** "encrypted", "wifi" (only all right at home), or "open": never send a key. */
export function safety(server) {
  if (isEncrypted(server) || usesTailscale(server)) return 'encrypted';
  return isNearby(hostOf(server)) ? 'wifi' : 'open';
}

/**
 * "192.168.1.5:8000" -> "http://192.168.1.5:8000", or "" if it's no address.
 * Addresses on the internet get https.
 */
export function cleanAddress(text) {
  const value = text.trim().replace(/\/+$/, '');
  const match = /^(https?:\/\/)?([\w.-]+|\[[\da-f:]+\])(:\d{1,5})?$/i.exec(
    value,
  );
  if (!match) return '';
  const [, scheme, host, port = ''] = match;
  const plain = numbers(host).length || isNearby(host.toLowerCase());
  return `${(scheme || (plain ? 'http://' : 'https://')).toLowerCase()}${host}${port}`;
}

/**
 * What's in a code from the dashboard: { server, key, code }, or null if it's
 * some other code. `key` is the server's public key.
 */
export function readCode(text) {
  const match = /^asch:\/\/connect\/?\?([\w.~%&=-]+)$/i.exec(text?.trim());
  if (!match) return null;
  const parts = Object.fromEntries(
    match[1].split('&').map((part) => part.split('=')),
  );
  try {
    const server = cleanAddress(decodeURIComponent(parts.server || ''));
    if (!server) return null;
    return { server, key: parts.key || '', code: parts.code || '' };
  } catch {
    return null;
  }
}
