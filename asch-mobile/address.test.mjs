import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// these are plain functions, but node can't import the app's .js files as is
const load = (file) =>
  import(
    `data:text/javascript,${encodeURIComponent(readFileSync(new URL(file, import.meta.url), 'utf8'))}`
  );

test('server addresses', async () => {
  const { cleanAddress } = await load('./src/api/address.js');
  assert.equal(cleanAddress(' 192.168.1.5:8000/ '), 'http://192.168.1.5:8000');
  assert.equal(cleanAddress('HTTPS://a.example'), 'https://a.example');
  for (const bad of ['', 'two words', 'ftp://a', 'a.example/path'])
    assert.equal(cleanAddress(bad), '', bad);
});

test('the logo is the same as on the dashboard', async () => {
  const phone = await load('./src/seats.js');
  const web = await load('../dashboard/src/lib/seats.js');
  for (const name of ['SEATS', 'VIEW_BOX', 'LAYERS'])
    assert.deepEqual(phone[name], web[name]);
  for (const count of [1, 2, 3, 4, 5, 6, 7])
    assert.deepEqual(phone.places(count), web.places(count));
});
