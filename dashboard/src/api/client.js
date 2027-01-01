import axios from "axios";
import { clearToken, getToken, getWorkspace } from "./session";

const ORIGIN = (import.meta.env.VITE_API_ORIGIN || "").replace(/\/$/, "");

export const apiClient = axios.create({
  baseURL: `${ORIGIN}/api`,
  headers: { "Content-Type": "application/json" },
});

apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token && !config.headers.Authorization)
    config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// What to tell the user when a request fails.
export const errorText = (error) => {
  const detail = error.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail
      .map((item) => item.msg?.replace("Value error, ", ""))
      .join(". ");
  if (error.message && !error.isAxiosError) return error.message;
  return "The server isn't answering. Check that run.py is still running.";
};

export const authAPI = {
  login: (credentials) => apiClient.post("/auth/login", credentials),
  providers: () => apiClient.get("/auth/providers"),
};

export const tasksAPI = {
  overview: () => apiClient.get("/overview"),
  list: () => apiClient.get("/tasks"),
  get: (id) => apiClient.get(`/tasks/${id}`),
  launch: (goal, mode) =>
    apiClient.post(
      "/tasks/pipeline",
      { goal, mode, workspace_id: getWorkspace() },
      { headers: { "Idempotency-Key": newKey() } },
    ),
  decide: (id, decision, reason) =>
    apiClient.post(`/tasks/override/${id}`, null, {
      params: { decision, reason },
    }),
};

// crypto.randomUUID is missing on plain http, like a phone on your wifi
const newKey = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

export const agentsAPI = {
  list: () => apiClient.get("/agents"),
  catalog: () => apiClient.get(`/agent-catalog/${getWorkspace()}`),
  saveCatalog: (agents) =>
    apiClient.put(`/agent-catalog/${getWorkspace()}`, { agents }),
};

// everything under /network; see api/routers/network.py for the list
export const networkAPI = {
  get: (path, params) => apiClient.get(`/network${path}`, { params }),
  post: (path, body = {}) => apiClient.post(`/network${path}`, body),
  put: (path, body = {}) => apiClient.put(`/network${path}`, body),
  delete: (path) => apiClient.delete(`/network${path}`),
};

// tests between groups, see api/routers/blind.py
export const blindAPI = {
  overview: () => apiClient.get("/blind"),
  rename: (name) => apiClient.put("/blind/name", { name }),
  addGroup: (card) => apiClient.post("/blind/groups", { card }),
  removeGroup: (key) => apiClient.delete(`/blind/groups/${key}`),
  newClaim: (claim) => apiClient.post("/blind/claims", claim),
  one: (id) => apiClient.get(`/blind/claims/${id}`),
  lock: (id, answer) => apiClient.post(`/blind/claims/${id}/lock`, answer),
  close: (id) => apiClient.post(`/blind/claims/${id}/close`),
  share: (id, what) => apiClient.post(`/blind/claims/${id}/share`, what),
  file: (id) => apiClient.get(`/blind/claims/${id}/file`),
  takeFile: (data) => apiClient.post("/blind/file", data),
  exchange: () => apiClient.post("/blind/exchange"),
};

// where the phone app can reach this server
export const phoneAPI = { address: () => apiClient.get("/phone") };

export const councilAPI = {
  stats: () => apiClient.get("/council/stats"),
  rules: () => apiClient.get(`/constitution/${getWorkspace()}`),
  saveRules: (rules) => apiClient.put(`/constitution/${getWorkspace()}`, rules),
};

/**
 * Follow the judge panel live. onSession gets the whole session after every vote,
 * onStatus gets "live", "offline" or "signed-out". Returns a stop function.
 */
export function followCouncil(onSession, onStatus) {
  let socket;
  let retry;
  let stopped = false;
  const base = (ORIGIN || window.location.origin).replace(/^http/, "ws");

  const connect = () => {
    socket = new WebSocket(`${base}/api/ws/deliberation`);
    socket.onopen = () => socket.send(JSON.stringify({ token: getToken() }));
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      onStatus("live");
      if (message.type === "session") onSession(message.session);
    };
    socket.onclose = (event) => {
      if (stopped) return;
      if (event.code === 4401) return onStatus("signed-out");
      onStatus("offline");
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

// An old login (or a server with new secrets): back to the sign-in page.
apiClient.interceptors.response.use(undefined, (error) => {
  const signingIn = error.config?.url?.startsWith("/auth");
  if (error.response?.status === 401 && getToken() && !signingIn) {
    clearToken();
    window.dispatchEvent(new Event("asch:signed-out"));
  }
  return Promise.reject(error);
});

export default apiClient;
