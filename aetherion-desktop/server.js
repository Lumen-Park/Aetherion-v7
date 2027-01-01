// Everything about "which server" that doesn't need Electron.
const fs = require('fs');

const DEFAULT_SERVER = 'http://localhost:8000';

/** "192.168.1.5:8000" -> "http://192.168.1.5:8000". Throws if it's no address. */
function cleanAddress(text) {
  const value = String(text || '').trim();
  const url = new URL(value.includes('://') ? value : `http://${value}`);
  if (!/^https?:$/.test(url.protocol)) throw new Error('not a web address');
  return url.origin;
}

/** Is there really an Aetherion server at this address? */
async function isRunning(server) {
  try {
    const response = await fetch(`${server}/health/live`, {
      signal: AbortSignal.timeout(3000),
    });
    return (await response.json()).status === 'alive';
  } catch {
    return false;
  }
}

function readSettings(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {}; // first start
  }
}

function saveSettings(file, changes) {
  const settings = { ...readSettings(file), ...changes };
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
}

module.exports = {
  DEFAULT_SERVER,
  cleanAddress,
  isRunning,
  readSettings,
  saveSettings,
};
