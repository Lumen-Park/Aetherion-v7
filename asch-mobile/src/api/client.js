import { Platform } from 'react-native';
import { isSigned, publicKey, secretFromCode, sign } from '../keys';
import { isEncrypted, safety, usesTailscale } from './address';
import { random } from './random';
import { load, remove, save } from './storage';

// The same workspace the dashboard uses, so rules and agents are shared.
const WORKSPACE = 'personal';
const TIMEOUT = 15000;

export const NOT_SAFE =
  "This address isn't encrypted, so others could read your key on the way. Use an address that starts with https://";

// A strange wifi can have another computer on your server's address. So on plain
// http we first check that it's really your server, and again every minute.
const TRUST = 60000;

let server = '';
let token = '';
// logins end after a day, with one of these we get a new one
let secret = ''; // this phone's own key, never leaves it
let key = ''; // or an access key
let serverKey = '';
let checked = 0;
let onSignedOut = () => {};

export const getServer = () => server;
export const whenSignedOut = (callback) => {
  onSignedOut = callback;
};

/** Read the saved login. True if there is one. */
export async function restore() {
  [server, token, secret, key, serverKey] = await Promise.all(
    ['server', 'token', 'secret', 'key', 'server_key'].map(
      async (name) => (await load(`asch_${name}`)) || '',
    ),
  );
  return Boolean(server && token);
}

async function forget() {
  token = '';
  secret = '';
  key = '';
  await Promise.all(
    ['token', 'secret', 'key'].map((name) => remove(`asch_${name}`)),
  );
  onSignedOut();
}

export async function signOut() {
  // also take this phone off your list, if the server can be reached
  if (secret)
    await request(`/identity/devices/${publicKey(secret)}`, {
      method: 'DELETE',
      again: true,
    }).catch(() => {});
  await forget();
}

async function keep(values) {
  ({ server, token, serverKey } = values);
  secret = values.secret || '';
  key = values.key || '';
  checked = Date.now();
  await save('asch_server', server);
  await save('asch_token', token);
  await save('asch_secret', secret);
  await save('asch_key', key);
  await save('asch_server_key', serverKey);
}

/**
 * The server's public key, after it showed that it has the secret half. Another
 * computer can copy everything else, but not that. "" if login is off there.
 */
async function prove(base) {
  const nonce = random();
  let answer;
  try {
    answer = await request('/identity/hello', {
      base,
      method: 'POST',
      body: { nonce },
    });
  } catch (error) {
    if (error.status === 409 || error.status === 404) return '';
    throw error;
  }
  const { server: id, signature } = answer;
  if (!isSigned(id, signature, 'server', id, nonce, id))
    throw new Error(`${base} couldn't show that it's an Asch server.`);
  return id;
}

async function checkServer() {
  if (safety(server) === 'open') throw new Error(NOT_SAFE);
  if (isEncrypted(server) || Date.now() - checked < TRUST) return;
  const id = await prove(server);
  if (!serverKey && id) {
    serverKey = id;
    await save('asch_server_key', id);
  } else if (id !== serverKey)
    throw new Error(
      `Another computer answers at ${server}, so Asch didn't send your login. Are you on your own wifi? If you changed the login on your server, sign out and connect again.`,
    );
  checked = Date.now();
}

/** A new login. False if this phone isn't allowed in any more. */
async function renew() {
  if (!secret && !key) return false;
  try {
    checked = 0;
    await checkServer();
    if (secret) await signInWithPhone();
    else await signIn(server, key);
    return true;
  } catch (error) {
    if (error.status === (secret ? 410 : 401)) return false;
    throw error;
  }
}

async function request(path, options = {}) {
  const { method = 'GET', body, headers, base, again } = options;
  if (!base) await checkServer();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  let response;
  try {
    response = await fetch(`${base || server}/api${path}`, {
      method,
      signal: stop.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token && !base && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error(
      `Can't reach ${base || server}. Is the server running, and ${usesTailscale(base || server) ? 'is Tailscale on' : 'is your phone on the same wifi'}?`,
    );
  } finally {
    clearTimeout(timer);
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && !base) {
    if (!again && (await renew()))
      return request(path, { ...options, again: true });
    await forget();
  }
  const error = new Error(
    typeof data.detail === 'string'
      ? data.detail
      : `The server answered with error ${response.status}`,
  );
  error.status = response.status;
  throw error;
}

/** "open", "knock" or "key". Also tells us if the server is there at all. */
export async function howToEnter(base) {
  const answer = await request('/auth/providers', { base });
  if (answer.auth_required === false) return 'open';
  return answer.knock ? 'knock' : 'key';
}

/** With an access key, or without one if login is off. */
export async function signIn(base, newKey) {
  if (safety(base) === 'open') throw new Error(NOT_SAFE);
  const id = await prove(base);
  const data = await request('/auth/login', {
    base,
    method: 'POST',
    body: newKey ? { api_key: newKey } : {},
  });
  await keep({
    server: base,
    serverKey: id,
    token: data.access_token,
    key: newKey,
  });
}

/* --- this phone's own key ------------------------------------------------- */

const ask = (base) =>
  request('/identity/question', { base, method: 'POST', body: {} });
const phoneName = () =>
  Platform.select({
    ios: 'iPhone',
    android: 'Android phone',
    default: 'Phone',
  });

/** `id` and not what the answer says: this is the server we joined. */
async function phoneLogin(base, id, mine) {
  const { question } = await ask(base);
  const key = publicKey(mine);
  return request('/identity/login', {
    base,
    method: 'POST',
    body: {
      key,
      question,
      signature: sign(mine, 'login', id, question, key),
    },
  });
}

async function signInWithPhone() {
  const data = await phoneLogin(server, serverKey, secret);
  token = data.access_token;
  await save('asch_token', token);
}

/** The server in a code has to have the key that's in the code. */
async function meet(base, expected) {
  if (safety(base) === 'open') throw new Error(NOT_SAFE);
  const id = await prove(base);
  if (!id) throw new Error('Login is off on that server.');
  if (expected && id !== expected)
    throw new Error(
      "That's not the server that made this code. Are you on the right wifi?",
    );
  return id;
}

/** Scanned on the computer: this phone becomes one of your devices. */
export async function joinWithCode({ server: base, key: expected, code }) {
  const id = await meet(base, expected);
  const found = await request('/identity/code', {
    base,
    method: 'POST',
    body: { code },
  });
  if (found.new)
    throw new Error(
      'This is an invite. Open it in a browser first, then connect your phone under Account.',
    );
  const mine = random();
  const { question } = await ask(base);
  const data = await request('/identity/join', {
    base,
    method: 'POST',
    body: {
      code,
      key: publicKey(mine),
      device: phoneName(),
      question,
      signature: sign(mine, 'join', id, question, publicKey(mine)),
    },
  });
  await keep({
    server: base,
    serverKey: id,
    token: data.access_token,
    secret: mine,
  });
}

/**
 * Without any key or code: someone who's in types the number that this phone
 * shows. Gives back { number, minutes, enter }, and `enter` is true once we're in.
 */
export async function knock(base, name) {
  const id = await meet(base);
  const mine = random();
  const { question } = await ask(base);
  const { number, minutes } = await request('/identity/knock', {
    base,
    method: 'POST',
    body: {
      key: publicKey(mine),
      device: phoneName(),
      name,
      question,
      signature: sign(mine, 'knock', id, question, publicKey(mine), name),
    },
  });
  const enter = async () => {
    const { waiting } = await request('/identity/knock/waiting', {
      base,
      method: 'POST',
      body: { key: publicKey(mine) },
    });
    if (waiting) return false;
    const data = await phoneLogin(base, id, mine);
    await keep({
      server: base,
      serverKey: id,
      token: data.access_token,
      secret: mine,
    });
    return true;
  };
  return { number, minutes, enter };
}

/** With the recovery code from paper. */
export async function recover(base, typed) {
  const paper = secretFromCode(typed);
  if (!paper) throw new Error('A recovery code has 32 letters and numbers.');
  const id = await meet(base);
  const mine = random();
  const { question } = await ask(base);
  const [from, to] = [publicKey(paper), publicKey(mine)];
  const data = await request('/identity/recover', {
    base,
    method: 'POST',
    body: {
      recovery: from,
      key: to,
      device: phoneName(),
      question,
      signature: sign(paper, 'recover', id, question, from, to),
      proof: sign(mine, 'recover', id, question, to, from),
    },
  });
  await keep({
    server: base,
    serverKey: id,
    token: data.access_token,
    secret: mine,
  });
}

const randomKey = () =>
  Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join('');

export const api = {
  overview: () => request('/overview'),
  tasks: () => request('/tasks'),
  task: (id) => request(`/tasks/${id}`),
  launch: (goal, mode) =>
    request('/tasks/pipeline', {
      method: 'POST',
      body: { goal, mode, workspace_id: WORKSPACE },
      headers: { 'Idempotency-Key': randomKey() },
    }),
  decide: (id, decision, reason) =>
    request(
      `/tasks/override/${id}?decision=${decision}&reason=${encodeURIComponent(reason)}`,
      { method: 'POST' },
    ),
  // admins can switch agents, everyone else gets the plain list
  agents: async () => {
    try {
      const { agents } = await request(`/agent-catalog/${WORKSPACE}`);
      return { agents, canEdit: true };
    } catch (error) {
      if (error.status !== 403) throw error;
      const { agents } = await request('/agents');
      return { agents, canEdit: false };
    }
  },
  me: async () => (await request('/network/me')).person,
  saveMe: (profile) => request('/network/me', { method: 'PUT', body: profile }),
  // college reviews. null means they have no profile on the network yet.
  reviews: async () => {
    return (await api.me())
      ? (await request('/network/colleges')).reviews
      : null;
  },
  review: (id) => request(`/network/colleges/${id}`),
  reviewStep: (id, step, body = {}) =>
    request(`/network/colleges/${id}/${step}`, { method: 'POST', body }),
  saveAgents: (agents) =>
    request(`/agent-catalog/${WORKSPACE}`, { method: 'PUT', body: { agents } }),
};

/** Live judge panel votes. Returns a function that stops it. */
export function followCouncil(onSession, onStatus) {
  let socket;
  let retry;
  let stopped = false;
  const wait = () => {
    if (stopped) return;
    onStatus('offline');
    retry = setTimeout(connect, 3000);
  };
  const connect = async () => {
    try {
      await checkServer();
    } catch {
      wait();
      return;
    }
    if (stopped) return;
    socket = new WebSocket(
      `${server.replace(/^http/, 'ws')}/api/ws/deliberation`,
    );
    socket.onopen = () => socket.send(JSON.stringify({ token }));
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      onStatus('live');
      if (message.type === 'session') onSession(message.session);
    };
    socket.onclose = (event) => {
      if (event.code !== 4401) wait();
      // the login ended, get a new one
      else renew().then((renewed) => renewed && wait(), wait);
    };
  };
  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    socket?.close();
  };
}
