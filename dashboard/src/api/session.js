// Where the login token and the workspace name are kept.
export const PUBLIC_DEMO = "public-demo";

export const getToken = () =>
  localStorage.getItem("aetherion_token") ||
  sessionStorage.getItem("aetherion_token");

export const clearToken = () => {
  localStorage.removeItem("aetherion_token");
  sessionStorage.removeItem("aetherion_token");
};

export const saveToken = (token, remember) => {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem("aetherion_token", token);
};

// Tasks, rules and agents all belong to this workspace.
export const getWorkspace = () =>
  localStorage.getItem("aetherion_workspace") || "default";
