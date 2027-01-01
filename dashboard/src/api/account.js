import { apiClient } from "./client";
import { deviceFromCode, newDevice, newRecoveryCode, sign } from "../lib/keys";
import { loadDevice, saveDevice } from "../lib/keyStore";

const post = async (path, body = {}, config) =>
  (await apiClient.post(`/identity/${path}`, body, config)).data;

const ask = () => post("question");

/** With this login, and not the saved one. */
const as = (token) =>
  token && { headers: { Authorization: `Bearer ${token}` } };

async function signed(device, purpose, extra = "") {
  const { question, server } = await ask();
  return {
    question,
    signature: await sign(device, purpose, server, question, device.key, extra),
  };
}

/** "Firefox on Linux", so you recognise it in the list. */
export function deviceName(agent = navigator.userAgent) {
  const find = (names) => names.find(([, test]) => test.test(agent))?.[0];
  const browser = find([
    ["Asch", /Electron/],
    ["Edge", /Edg/],
    ["Firefox", /Firefox/],
    ["Chrome", /Chrome/],
    ["Safari", /Safari/],
  ]);
  const system = find([
    ["Android", /Android/],
    ["iPhone", /iPhone/],
    ["iPad", /iPad/],
    ["Windows", /Windows/],
    ["Mac", /Mac OS/],
    ["Linux", /Linux/],
  ]);
  return `${browser || "Browser"} on ${system || "a computer"}`;
}

export const keyLogin = async (device) =>
  post("login", { key: device.key, ...(await signed(device, "login")) });

const keep = async (device, answer) => {
  await saveDevice({ ...device, name: answer.name });
  return answer;
};

/** After an access key: this browser gets its own key, you stay you. There's
 * only a recovery code the first time, after that you already have one. */
export async function firstDevice(name, token) {
  const device = await newDevice();
  const code = newRecoveryCode();
  const recovery = await deviceFromCode(code);
  const answer = await post(
    "devices",
    {
      key: device.key,
      device: deviceName(),
      name,
      recovery: recovery.key,
      ...(await signed(device, "join", recovery.key)),
    },
    as(token),
  );
  await keep(device, answer);
  return { ...answer, code: answer.new ? code : "" };
}

/** Ask to come in. Someone who's in types the number this browser shows. */
export async function knock(name) {
  const device = await newDevice();
  const { number, minutes } = await post("knock", {
    key: device.key,
    device: deviceName(),
    name,
    ...(await signed(device, "knock", name)),
  });
  return { device, number, minutes };
}
export const stillWaiting = async (device) =>
  (await post("knock/waiting", { key: device.key })).waiting;
export const comeIn = async (device) => keep(device, await keyLogin(device));

export const lookAtCode = (code) => post("code", { code });

/** With an invite (give a name) or a code from another device of yours. */
export async function join(invite, name) {
  const device = await newDevice();
  const code = name && newRecoveryCode();
  const recovery = code ? (await deviceFromCode(code)).key : "";
  const answer = await post("join", {
    code: invite,
    key: device.key,
    device: deviceName(),
    name: name || "",
    recovery,
    ...(await signed(device, "join", recovery)),
  });
  await keep(device, answer);
  return { ...answer, code };
}

export async function recover(typed) {
  const paper = await deviceFromCode(typed);
  const device = await newDevice();
  const { question, server } = await ask();
  const parts = ["recover", server, question];
  const answer = await post("recover", {
    recovery: paper.key,
    key: device.key,
    device: deviceName(),
    question,
    signature: await sign(paper, ...parts, paper.key, device.key),
    proof: await sign(device, ...parts, device.key, paper.key),
  });
  return keep(device, answer);
}

// Things a stolen login token isn't enough for, so this device signs them. If
// you signed in with an access key there's nothing to sign with.
const confirmed = async (purpose, extra) => {
  const { device: mine } = await me();
  if (!mine) return {};
  const device = await loadDevice();
  if (device?.key !== mine)
    throw Error("This browser's key is gone. Sign out and sign in again.");
  return signed(device, purpose, extra);
};

export const me = async (token) =>
  (await apiClient.get("/identity/me", as(token))).data;
export const pairingCode = async () => post("pair", await confirmed("pair"));
/** Who's at the door, or null if that's not for you to decide. */
export const atTheDoor = async () => {
  try {
    const { data } = await apiClient.get("/identity/knocks");
    return data.open ? data.waiting : null;
  } catch (error) {
    if ([403, 404, 409].includes(error.response?.status)) return null;
    throw error;
  }
};
export const letIn = async (number, mine) =>
  post("knocks/let-in", {
    number,
    mine,
    ...(await confirmed("let-in", `${number} ${mine ? "mine" : "viewer"}`)),
  });
export const sendAway = (key) => post("knocks/send-away", { key });
export const invite = async (role) =>
  post("invites", { role, ...(await confirmed("invite", role)) });
export async function renewRecoveryCode() {
  const code = newRecoveryCode();
  const { key } = await deviceFromCode(code);
  await apiClient.put("/identity/recovery", {
    key,
    ...(await confirmed("recovery", key)),
  });
  return code;
}
export const removeDevice = (key) =>
  apiClient.delete(`/identity/devices/${key}`);
export const people = async () =>
  (await apiClient.get("/identity/people")).data.people;
export const changePerson = (id, change) =>
  apiClient.patch(`/identity/people/${encodeURIComponent(id)}`, change);
