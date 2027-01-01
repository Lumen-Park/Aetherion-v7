// Where the login token and the workspace name are kept.
export const PUBLIC_DEMO = "public-demo";

export const getToken = () =>
  localStorage.getItem("asch_token") ||
  sessionStorage.getItem("asch_token");

export const clearToken = () => {
  localStorage.removeItem("asch_token");
  sessionStorage.removeItem("asch_token");
};

export const saveToken = (token, remember) => {
  clearToken();
  (remember ? localStorage : sessionStorage).setItem("asch_token", token);
};

// Tasks, rules and agents all belong to this workspace.
export const getWorkspace = () =>
  localStorage.getItem("asch_workspace") || "default";
