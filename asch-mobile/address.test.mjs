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

test('the code from the dashboard', async () => {
  const { serverFromCode } = await load('./src/api/address.js');
  const { phoneLink } = await load('../dashboard/src/lib/phone.js');
  const server = 'http://192.168.1.5:8000';
  assert.equal(serverFromCode(phoneLink(server)), server);
  for (const other of [
    null,
    '',
    'https://evil.example',
    'asch://connect?server=javascript%3Aalert(1)',
    'asch://connect?server=%',
  ])
    assert.equal(serverFromCode(other), '', other);
});

test('votes are hidden the same way as on the dashboard', async () => {
  const phone = await load('./src/view.js');
  const web = await load('../dashboard/src/lib/view.js');
  assert.deepEqual(phone.VIEWS, web.VIEWS);
  for (const view of [null, 'looked', ...Object.keys(web.VIEWS)]) {
    assert.equal(phone.viewText(view), web.viewText(view));
    assert.equal(phone.withView(view, ' ok '), web.withView(view, ' ok '));
    for (const status of ['queued', 'running', 'review', 'approved', 'failed'])
      assert.equal(
        phone.hidesVotes(status, view),
        web.hidesVotes(status, view),
      );
    for (const verdict of [null, {}])
      for (const waiting of [undefined, [], ['a']]) {
        const session = { task_id: 'a', verdict };
        assert.equal(
          phone.hidesSession(session, waiting, view),
          web.hidesSession(session, waiting, view),
        );
      }
  }
});

test('a notification only for tasks you have not seen', async () => {
  const { freshOnes, shortList } = await load('./src/waiting.js');
  const ids = ['11111111-a', '22222222-b'];
  assert.deepEqual(freshOnes(null, ids), []);
  assert.deepEqual(freshOnes('', ids), ids);
  assert.deepEqual(freshOnes(shortList(ids.slice(1)), ids), ids.slice(0, 1));
  const many = Array.from({ length: 300 }, (_, i) => `${i}`.padStart(36, '0'));
  assert.ok(shortList(many).length < 2048);
});

test('the logo is the same as on the dashboard', async () => {
  const phone = await load('./src/seats.js');
  const web = await load('../dashboard/src/lib/seats.js');
  for (const name of ['SEATS', 'VIEW_BOX', 'LAYERS'])
    assert.deepEqual(phone[name], web[name]);
  for (const count of [1, 2, 3, 4, 5, 6, 7])
    assert.deepEqual(phone.places(count), web.places(count));
});
