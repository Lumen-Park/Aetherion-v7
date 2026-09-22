import React, { useState, useEffect, lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Login from "./components/Login";
import Dashboard from "./components/Dashboard";
import Agents from "./components/Agents";
import Tasks from "./components/Tasks";
import Council from "./components/Council";
import Override from "./components/Override";
import Constitution from "./components/Constitution";
import AgentCatalog from "./components/AgentCatalog";
import BootScreen from "./components/BootScreen";
import useGreetingExperience from "./hooks/useGreetingExperience";
import useWorkspacePreferences from "./hooks/useWorkspacePreferences";
import { identity } from "./api/identity";
import "./components/workspace-settings.css";
import InstitutionNavigation from "./components/InstitutionNavigation";
const Workspace = lazy(() => import("./components/Workspace"));

function App() {
  useGreetingExperience();
  const preferences = useWorkspacePreferences();
  useEffect(() => {
    document.documentElement.dataset.aeAppearance = preferences.appearance;
    document.documentElement.dataset.aeText = preferences.textSize;
    document.documentElement.dataset.aeMotion = preferences.motion
      ? "on"
      : "off";
  }, [preferences]);
  const [isAuthenticated, setIsAuthenticated] = useState(null);
  const [workspaceId, setWorkspaceId] = useState("default");
  useEffect(() => {
    const startedAt = Date.now();
    const restoreSession = () => {
      try {
        setIsAuthenticated(
          Boolean(
            localStorage.getItem("aetherion_token") ||
            sessionStorage.getItem("aetherion_token"),
          ),
        );
        setWorkspaceId(
          localStorage.getItem("aetherion_workspace") || "default",
        );
      } catch {
        setIsAuthenticated(false);
      }
    };
    const timer = window.setTimeout(
      restoreSession,
      Math.max(0, 650 - (Date.now() - startedAt)),
    );
    return () => window.clearTimeout(timer);
  }, []);
  const logout = async () => {
    const token =
      localStorage.getItem("aetherion_token") ||
      sessionStorage.getItem("aetherion_token");
    if (identity && token !== "public-demo") {
      const { error } = await identity.auth.signOut({ scope: "local" });
      if (error) throw error;
    }
    localStorage.removeItem("aetherion_token");
    sessionStorage.removeItem("aetherion_token");
    window.speechSynthesis?.cancel();
    setIsAuthenticated(false);
  };
  if (isAuthenticated === null) return <BootScreen />;
  if (!isAuthenticated)
    return (
      <Login
        onLogin={({ token, workspace, remember }) => {
          const storage = remember ? localStorage : sessionStorage;
          localStorage.removeItem("aetherion_token");
          sessionStorage.removeItem("aetherion_token");
          storage.setItem("aetherion_token", token);
          localStorage.setItem("aetherion_workspace", workspace);
          window.history.replaceState(
            null,
            "",
            import.meta.env.BASE_URL + "workspace",
          );
          setWorkspaceId(workspace);
          setIsAuthenticated(true);
        }}
      />
    );

  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <div className="app-shell relative">
        <InstitutionNavigation workspaceId={workspaceId} onLogout={logout} />
        <main
          id="institution-main"
          tabIndex={-1}
          className="relative mx-auto max-w-7xl px-5 py-10 lg:px-8"
        >
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route
              path="/workspace"
              element={
                <Suspense
                  fallback={
                    <BootScreen label="Bringing your workspace into view" />
                  }
                >
                  <Workspace onLogout={logout} />
                </Suspense>
              }
            />
            <Route path="/agents" element={<Agents />} />
            <Route path="/tasks" element={<Tasks />} />
            <Route path="/council" element={<Council />} />
            <Route path="/override" element={<Override />} />
            <Route
              path="/constitution/:workspaceId"
              element={<Constitution />}
            />
            <Route path="/catalog/:workspaceId" element={<AgentCatalog />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
export default App;
