import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';

// run the app's own files in node: these three only exist on a phone
const saved = new Map();
globalThis.saved = saved;
const FAKE = {
  'react-native':
    'export const Platform = { OS: "android", select: (o) => o.android ?? o.default };',
  'expo-crypto':
    'export const getRandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));',
  './storage': `
    export const load = async (key) => saved.get(key) ?? null;
    export const save = async (key, value) => void saved.set(key, value);
    export const remove = async (key) => void saved.delete(key);`,
};
registerHooks({
  resolve(name, context, next) {
    if (FAKE[name])
      return {
        url: `data:text/javascript,${encodeURIComponent(FAKE[name])}`,
        shortCircuit: true,
      };
    const ours = /^\.\.?\//.test(name) && !/\.\w+$/.test(name.split('?')[0]);
    return next(ours ? `${name}.js` : name, context);
  },
});
const { encode, message, secretFromCode, sign, publicKey } =
  await import('./src/keys.js');

// a fresh copy every time, like when the app starts
let count = 0;
const start = () => import(`./src/api/client.js?${count++}`);

const HOME = 'http://192.168.1.5:8000';
const SAFE = 'https://pc.tail1.ts.net';
const seedOf = (name) => sha256(new TextEncoder().encode(name));
const verify = (key, signature, ...parts) =>
  ed25519.verify(
    Buffer.from(signature, 'base64url'),
    new TextEncoder().encode(message(...parts)),
    Buffer.from(key, 'base64url'),
  );

/** A small server that checks everything like the real one. */
function makeComputer(name) {
  const seed = seedOf(name);
  const id = encode(ed25519.getPublicKey(seed));
  const secret = encode(seed);
  const all = { devices: [], papers: [], codes: ['paircode'], keys: ['key'] };
  const state = { ...all, id, tokens: ['first'], count: 0, off: false };
  const enter = () => {
    state.tokens = [`token${++state.count}`];
    return [200, { access_token: state.tokens[0] }];
  };
  const no = (status) => [status, { detail: 'no' }];
  state.answer = (path, body, token) => {
    if (path === '/api/auth/providers')
      return [200, { auth_required: !state.off, server: state.off ? '' : id }];
    if (path === '/api/auth/login')
      return state.off || state.keys.includes(body.api_key) ? enter() : no(401);
    if (state.off && path.startsWith('/api/identity')) return no(409);
    if (path === '/api/identity/hello')
      return [
        200,
        {
          server: state.says || id,
          signature: sign(secret, 'server', id, body.nonce, id),
        },
      ];
    if (path === '/api/identity/question')
      return [200, { question: 'q', server: 'not checked' }];
    if (path === '/api/identity/code')
      return [200, { new: body.code === 'invitecode' }];
    if (path === '/api/identity/knock') {
      if (!verify(body.key, body.signature, 'knock', id, 'q', body.key, 'Emma'))
        return no(401);
      state.door = body.key;
      return [200, { number: '0042', minutes: 5 }];
    }
    if (path === '/api/identity/knock/waiting')
      return [200, { waiting: state.door === body.key }];
    if (path === '/api/identity/join') {
      if (!state.codes.includes(body.code)) return no(410);
      if (!verify(body.key, body.signature, 'join', id, 'q', body.key))
        return no(401);
      state.codes = [];
      state.devices.push(body.key);
      return enter();
    }
    if (path === '/api/identity/login') {
      if (!verify(body.key, body.signature, 'login', id, 'q', body.key))
        return no(401);
      return state.devices.includes(body.key) ? enter() : no(410);
    }
    if (path === '/api/identity/recover') {
      const { recovery: from, key: to } = body;
      const good =
        verify(from, body.signature, 'recover', id, 'q', from, to) &&
        verify(to, body.proof, 'recover', id, 'q', to, from);
      if (!good || !state.papers.includes(from)) return no(401);
      state.devices.push(to);
      return enter();
    }
    if (!state.tokens.includes(token)) return no(401);
    if (path.startsWith('/api/identity/devices/'))
      state.devices = state.devices.filter((key) => !path.endsWith(key));
    return [200, { counts: {} }];
  };
  return state;
}

let calls;
let computer; // what answers on the address right now

beforeEach(() => {
  saved.clear();
  calls = [];
  computer = makeComputer('mine');
  globalThis.fetch = async (url, { headers, body }) => {
    const path = new URL(url).pathname;
    const token = headers.Authorization?.replace('Bearer ', '');
    calls.push({ path, secret: Boolean(token) || /api_key/.test(body) });
    const [status, data] = computer.answer(
      path,
      body && JSON.parse(body),
      token,
    );
    return { ok: status < 400, status, json: async () => data };
  };
});

const restart = async () => {
  calls = [];
  const client = await start();
  assert.ok(await client.restore());
  return client;
};
const signedIn = async (server = HOME) => {
  await (await start()).signIn(server, 'key');
  return restart();
};
const scanned = async (server = HOME) => {
  const code = { server, key: computer.id, code: 'paircode' };
  await (await start()).joinWithCode(code);
  return restart();
};

test('the same signature as the server and the website', () => {
  const secret = encode(Uint8Array.from({ length: 32 }, (_, i) => i));
  const key = publicKey(secret);
  assert.equal(key, 'A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg');
  assert.equal(
    sign(secret, 'login', 'server', 'question', key, 'extra'),
    'QS53aJV9Vn7Ejsq4fvxsZAr6xL9hHQk21e5hIyHlTiHBX0G1w0KABDe2n70_bGTKAIid6_6-Ck_rd_Ex_Gj_Cg',
  );
});

test('scanning signs you in, and the phone signs in again by itself', async () => {
  const { api } = await scanned();
  assert.equal(computer.devices.length, 1);
  assert.ok(!saved.get('asch_key'), 'no access key on the phone');
  computer.tokens = [];
  assert.ok(await api.overview());
  assert.equal(saved.get('asch_token'), computer.tokens[0]);
});

test('the secret key never leaves the phone', async () => {
  const sent = [];
  const { fetch } = globalThis;
  globalThis.fetch = (url, options) => {
    sent.push(url + JSON.stringify(options));
    return fetch(url, options);
  };
  const { api } = await scanned();
  computer.tokens = [];
  await api.overview();
  const secret = saved.get('asch_secret');
  assert.equal(secret.length, 43);
  assert.ok(sent.length > 5 && !sent.join().includes(secret));
});

test('a code from one server does not work on another', async () => {
  const { joinWithCode } = await start();
  const code = { server: HOME, key: computer.id, code: 'paircode' };
  computer = makeComputer('theirs');
  await assert.rejects(joinWithCode(code), /not the server/);
  assert.ok(!calls.some(({ path }) => /join|code/.test(path)));
  // it can copy the public key, but not sign with it
  computer.says = code.key;
  await assert.rejects(joinWithCode(code), /couldn't show/);
});

test('another computer on the same address never gets your login', async () => {
  for (const begin of [signedIn, scanned]) {
    computer = makeComputer('mine');
    const mine = computer;
    const { api } = await begin();
    computer = makeComputer('theirs');
    await assert.rejects(api.overview(), /Another computer answers/);
    computer.says = mine.id;
    await assert.rejects(api.overview(), /couldn't show/);
    computer.off = true;
    await assert.rejects(api.overview(), /Another computer answers/);
    assert.ok(calls.length && calls.every((call) => !call.secret));
    computer = mine;
    assert.ok(await api.overview());
  }
});

test('a phone you removed is signed out', async () => {
  const client = await scanned();
  let out = false;
  client.whenSignedOut(() => (out = true));
  computer.devices = [];
  computer.tokens = [];
  await assert.rejects(client.api.overview());
  assert.ok(out && !saved.has('asch_secret') && !saved.has('asch_token'));
});

test('signing out takes the phone off your list', async () => {
  const client = await scanned();
  await client.signOut();
  assert.deepEqual(computer.devices, []);
  assert.ok(!saved.has('asch_secret'));
});

test('signing out also works when the server is off', async () => {
  const client = await scanned();
  globalThis.fetch = async () => {
    throw new Error('offline');
  };
  await client.signOut();
  assert.ok(!saved.has('asch_secret'));
});

test('the recovery code from paper', async () => {
  const code = '7K3M-0000-1111-ABCD-EFGH-JKMN-PQRS-TVWX';
  const paper = secretFromCode(code);
  assert.equal(
    secretFromCode('7k3m oooo liil abcd efgh jkmn pqrs tvwx'),
    paper,
  );
  assert.equal(secretFromCode('7K3M'), '');
  computer.papers = [publicKey(paper)];
  const { recover } = await start();
  await recover(HOME, code);
  assert.equal(computer.devices.length, 1);
  await assert.rejects(recover(HOME, code.replace('7', '8')));
});

test('an access key still works and renews its login', async () => {
  const { api } = await signedIn();
  computer.tokens = [];
  assert.ok(await api.overview());
  assert.equal(calls.filter((c) => c.path === '/api/auth/login').length, 1);
});

test('a key that was taken away signs you out', async () => {
  const client = await signedIn();
  computer.tokens = [];
  computer.keys = [];
  await assert.rejects(client.api.overview());
  assert.ok(!saved.has('asch_key') && !saved.has('asch_token'));
});

test('no internet address without encryption', async () => {
  const client = await start();
  const bad = 'http://asch.example';
  await assert.rejects(client.signIn(bad, 'key'), /encrypted/);
  await assert.rejects(
    client.joinWithCode({ server: bad, code: 'paircode' }),
    /encrypted/,
  );
  // also not with a login from an older version of the app
  saved.set('asch_server', bad).set('asch_token', 'first');
  await client.restore();
  await assert.rejects(client.api.overview(), /encrypted/);
  assert.equal(calls.length, 0);
});

test('https already proves who the server is', async () => {
  const { api } = await signedIn(SAFE);
  await api.overview();
  assert.deepEqual(
    calls.map((call) => call.path),
    ['/api/overview'],
  );
});

test('a server without login', async () => {
  computer.off = true;
  await (await start()).signIn(HOME);
  const { api } = await restart();
  assert.ok(await api.overview());
});

test('knocking: in as soon as someone types the number', async () => {
  const { knock, api } = await start();
  const visit = await knock(HOME, 'Emma');
  assert.equal(visit.number, '0042');
  assert.equal(await visit.enter(), false);
  assert.ok(!saved.get('asch_token'), 'nothing saved before we are in');
  computer.devices.push(computer.door);
  computer.door = '';
  assert.equal(await visit.enter(), true);
  assert.ok(await api.overview());
  assert.equal(saved.get('asch_server_key'), computer.id);
});

test('knocking: nobody opens', async () => {
  const visit = await (await start()).knock(HOME, 'Emma');
  computer.door = ''; // they said no, or it took too long
  await assert.rejects(visit.enter(), (error) => error.status === 410);
  assert.ok(!saved.get('asch_secret'));
});

test('no knocking on the internet without https', async () => {
  await assert.rejects(
    (await start()).knock('http://8.8.8.8', 'Emma'),
    /encrypted/,
  );
  assert.equal(calls.length, 0);
});
