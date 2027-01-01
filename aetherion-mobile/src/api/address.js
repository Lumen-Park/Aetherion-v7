/** "192.168.1.5:8000" -> "http://192.168.1.5:8000", or "" if it's no address. */
export function cleanAddress(text) {
  const value = text.trim().replace(/\/+$/, '');
  const match = /^(https?:\/\/)?([\w.-]+|\[[\da-f:]+\])(:\d{1,5})?$/i.exec(
    value,
  );
  if (!match) return '';
  return `${(match[1] || 'http://').toLowerCase()}${match[2]}${match[3] || ''}`;
}
