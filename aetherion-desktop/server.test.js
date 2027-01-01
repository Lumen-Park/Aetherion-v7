const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const {
  cleanAddress,
  isRunning,
  readSettings,
  saveSettings,
} = require('./server');

test('addresses can be written the lazy way', () => {
  assert.equal(cleanAddress(' 192.168.1.5:8000 '), 'http://192.168.1.5:8000');
  assert.equal(cleanAddress('localhost:8000/tasks'), 'http://localhost:8000');
  assert.equal(cleanAddress('https://a.example/'), 'https://a.example');
  for (const bad of ['', 'file:///etc/passwd', 'a b', null])
    assert.throws(() => cleanAddress(bad), String(bad));
});

test('only an Aetherion server counts as running', async () => {
  let answer = { status: 'alive' };
  const app = http.createServer((_, res) => res.end(JSON.stringify(answer)));
  await new Promise((done) => app.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${app.address().port}`;
  assert.equal(await isRunning(url), true);
  answer = { hello: 'another app' };
  assert.equal(await isRunning(url), false);
  app.close();
  app.closeAllConnections();
  assert.equal(await isRunning(url), false);
});

test('saving one setting keeps the others', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'aetherion-'));
  const file = path.join(folder, 'settings.json');
  assert.deepEqual(readSettings(file), {});
  saveSettings(file, { server: 'http://a' });
  saveSettings(file, { bounds: { x: 1 } });
  assert.deepEqual(readSettings(file), { server: 'http://a', bounds: { x: 1 } });
  fs.rmSync(folder, { recursive: true });
});
