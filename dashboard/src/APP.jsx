import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  NavLink,
} from "react-router-dom";
import Login from "./components/Login";
import Dashboard from "./components/Dashboard";
import Agents from "./components/Agents";
import Tasks from "./components/Tasks";
import Council from "./components/Council";
import Override from "./components/Override";
import Constitution from "./components/Constitution";
import AgentCatalog from "./components/AgentCatalog";
import BootScreen from "./components/BootScreen";
import { BrandLockup } from "./components/BrandMark";
import useGreetingExperience from "./hooks/useGreetingExperience";
import useWorkspacePreferences from "./hooks/useWorkspacePreferences";
import { identity } from "./api/identity";
import "./components/workspace-settings.css";
const Workspace = lazy(() => import("./components/Workspace"));

const navigation = [
  ["/", "Overview", "⌘"],
  ["/workspace", "AI Workspace", "✦"],
  ["/agents", "Agents", "◌"],
  ["/tasks", "Launch task", "↗"],
  ["/council", "Council", "◇"],
  ["/override", "Override", "!"],
];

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
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const cursorRef = useRef(null);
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
  useEffect(() => {
    const move = (event) => {
      if (cursorRef.current && !window.location.pathname.includes("/workspace"))
        cursorRef.current.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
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
        <span
          className="cursor-orb"
          ref={cursorRef}
          style={{ transform: "translate3d(-100px, -100px, 0)" }}
          aria-hidden="true"
        />
        <header className="sticky top-0 z-20 border-b border-white/10 bg-slate-950/25 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-3 lg:px-8">
            <NavLink to="/" className="flex items-center gap-3 text-white">
              <BrandLockup />
            </NavLink>
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="btn-secondary px-3 py-2 lg:hidden"
              aria-label="Toggle navigation"
            >
              ☰
            </button>
            <nav
              className={`${menuOpen ? "absolute left-5 right-5 top-[68px] flex" : "hidden"} glass flex-col gap-1 rounded-xl p-2 lg:static lg:flex lg:flex-row lg:items-center lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none`}
            >
              {navigation.map(([to, label, icon]) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === "/"}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `nav-link ${isActive ? "nav-link-active" : ""}`
                  }
                >
                  <span className="mr-2 text-indigo-200">{icon}</span>
                  {label}
                </NavLink>
              ))}
              <NavLink to={`/constitution/${workspaceId}`} className="nav-link">
                Constitution
              </NavLink>
              <NavLink to={`/catalog/${workspaceId}`} className="nav-link">
                Catalog
              </NavLink>
              <button
                onClick={() =>
                  logout().catch((error) =>
                    setLogoutError(`Couldn't sign out. ${error.message}`),
                  )
                }
                className="btn-danger ml-1 px-3 py-2"
              >
                Sign out
              </button>
            </nav>
          </div>
        </header>
        {logoutError && <p role="alert">{logoutError}</p>}
        <main className="relative mx-auto max-w-7xl px-5 py-10 lg:px-8">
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
