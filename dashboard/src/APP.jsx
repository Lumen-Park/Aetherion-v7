import React, { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { identity } from "./api/identity";
import { clearToken, getToken, PUBLIC_DEMO, saveToken } from "./api/session";
import { LoadingState } from "./components/AsyncState";
import Agents from "./components/Agents";
import BootScreen from "./components/BootScreen";
import Constitution from "./components/Constitution";
import Council from "./components/Council";
import Dashboard from "./components/Dashboard";
import Login from "./components/Login";
import Shell from "./components/Shell";
import TaskDetails from "./components/TaskDetails";
import Tasks from "./components/Tasks";
import useWorkspacePreferences from "./hooks/useWorkspacePreferences";
import "./components/workspace-settings.css";

// the chat is half of the whole app, so only load it when it's opened
const Network = lazy(() => import("./components/network/Network"));
const Workspace = lazy(() => import("./components/Workspace"));

export default function App() {
  const [token, setToken] = useState(getToken);
  const [logoutError, setLogoutError] = useState("");
  const preferences = useWorkspacePreferences();

  useEffect(() => {
    const { dataset } = document.documentElement;
    dataset.aeAppearance = preferences.appearance;
    dataset.aeText = preferences.textSize;
    dataset.aeMotion = preferences.motion ? "on" : "off";
  }, [preferences]);

  useEffect(() => {
    const signedOut = () => setToken(null);
    window.addEventListener("asch:signed-out", signedOut);
    return () => window.removeEventListener("asch:signed-out", signedOut);
  }, []);

  const login = ({ token: newToken, workspace, remember }) => {
    saveToken(newToken, remember);
    localStorage.setItem("asch_workspace", workspace);
    setToken(newToken);
  };

  const logout = async () => {
    if (identity && token !== PUBLIC_DEMO) {
      const { error } = await identity.auth.signOut({ scope: "local" });
      if (error) throw error;
    }
    clearToken();
    window.speechSynthesis?.cancel();
    setToken(null);
  };

  const logoutFromMenu = () =>
    logout().catch((error) =>
      setLogoutError(`Couldn't sign out. ${error.message}`),
    );

  if (!token) return <Login onLogin={login} />;

  const chat = (
    <Suspense fallback={<BootScreen label="Opening your chats" />}>
      <Workspace onLogout={logout} />
    </Suspense>
  );

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        {token === PUBLIC_DEMO ? (
          // the demo on GitHub Pages has no server, only the chat works there
          <Route path="*" element={chat} />
        ) : (
          <Route
            element={<Shell onLogout={logoutFromMenu} error={logoutError} />}
          >
            <Route path="/" element={<Dashboard />} />
            <Route path="/workspace" element={chat} />
            <Route
              path="/network/*"
              element={
                <Suspense fallback={<LoadingState />}>
                  <Network />
                </Suspense>
              }
            />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/tasks/:id" element={<TaskDetails />} />
            <Route path="/judge-panel" element={<Council />} />
            <Route path="/agents" element={<Agents />} />
            <Route path="/rules" element={<Constitution />} />
            {/* old links */}
            <Route path="/council" element={<Navigate to="/judge-panel" />} />
            <Route path="/override" element={<Navigate to="/tasks" />} />
            <Route path="/constitution/*" element={<Navigate to="/rules" />} />
            <Route path="/catalog/*" element={<Navigate to="/agents" />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Route>
        )}
      </Routes>
    </BrowserRouter>
  );
}
