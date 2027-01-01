import { load, remove, save } from './storage';

// The same workspace the dashboard uses, so rules and agents are shared.
const WORKSPACE = 'personal';
const TIMEOUT = 15000;

let server = '';
let token = '';
let onSignedOut = () => {};

export const getServer = () => server;
export const whenSignedOut = (callback) => {
  onSignedOut = callback;
};

/** Read the saved login. True if there is one. */
export async function restore() {
  server = (await load('asch_server')) || '';
  token = (await load('asch_token')) || '';
  return Boolean(server && token);
}

export async function signOut() {
  token = '';
  await remove('asch_token');
  onSignedOut();
}

async function request(path, { method = 'GET', body, headers, base } = {}) {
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
      `Can't reach ${base || server}. Is the server running, and is your phone on the same wifi?`,
    );
  } finally {
    clearTimeout(timer);
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && !base) signOut();
  const error = new Error(
    typeof data.detail === 'string'
      ? data.detail
      : `The server answered with error ${response.status}`,
  );
  error.status = response.status;
  throw error;
}

/** Does this server want a key? Also tells us if it's there at all. */
export const needsKey = async (base) =>
  (await request('/auth/providers', { base })).auth_required !== false;

export async function signIn(base, key) {
  const data = await request('/auth/login', {
    base,
    method: 'POST',
    body: key ? { api_key: key } : {},
  });
  server = base;
  token = data.access_token;
  await save('asch_server', server);
  await save('asch_token', token);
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
  const connect = () => {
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
      if (stopped || event.code === 4401) return;
      onStatus('offline');
      retry = setTimeout(connect, 3000);
    };
  };
  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    socket.close();
  };
}
