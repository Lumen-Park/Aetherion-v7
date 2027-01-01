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

test('only encrypted addresses leave your wifi', async () => {
  const { cleanAddress, safety } = await load('./src/api/address.js');
  const cases = {
    'http://192.168.1.5:8000': 'wifi',
    'http://10.0.0.7': 'wifi',
    'http://172.20.1.1:8000': 'wifi',
    'http://my-pc:8000': 'wifi',
    'http://pc.local:8000': 'wifi',
    'http://[fd00::1]:8000': 'wifi',
    'https://asch.example': 'encrypted',
    'https://pc.tail1.ts.net': 'encrypted',
    'http://100.101.1.2:8000': 'encrypted',
    'http://asch.example': 'open',
    'http://172.32.0.1': 'open',
    'http://100.128.0.1': 'open',
    'http://8.8.8.8:8000': 'open',
    'http://134744072': 'open',
    'http://0x08080808': 'open',
    'http://localhost:8000': 'wifi',
    'http://192.168.1.5.evil.example': 'open',
    'http://ts.net.evil.example': 'open',
    'http://[2001:db8::1]:8000': 'open',
  };
  for (const [server, answer] of Object.entries(cases))
    assert.equal(safety(server), answer, server);
  assert.equal(cleanAddress('pc.tail1.ts.net'), 'https://pc.tail1.ts.net');
  assert.equal(cleanAddress('asch.example'), 'https://asch.example');
  assert.equal(cleanAddress('my-pc:8000'), 'http://my-pc:8000');
});

test('the code from the dashboard', async () => {
  const { readCode } = await load('./src/api/address.js');
  const { phoneLink } = await load('../dashboard/src/lib/phone.js');
  const server = 'http://192.168.1.5:8000';
  assert.deepEqual(readCode(phoneLink(server)), { server, key: '', code: '' });
  assert.deepEqual(readCode(phoneLink(server, { key: 'K-_', code: 'C' })), {
    server,
    key: 'K-_',
    code: 'C',
  });
  for (const other of [
    null,
    '',
    'https://evil.example',
    'asch://connect?code=C',
    'asch://connect?server=javascript%3Aalert(1)',
    'asch://connect?server=%',
  ])
    assert.equal(readCode(other), null, other);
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
