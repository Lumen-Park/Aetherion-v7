import React from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Armchair,
  Feather,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquare,
  Scale,
  Users,
} from "lucide-react";
import useAlerts from "../hooks/useAlerts";
import { BrandLockup } from "./BrandMark";
import ThemePicker from "./ThemePicker";

const pages = [
  ["/", "Overview", LayoutDashboard],
  ["/workspace", "Chat", MessageSquare],
  ["/network", "Network", Feather],
  ["/tasks", "Tasks", ListChecks],
  ["/judge-panel", "Judge panel", Armchair],
  ["/agents", "Agents", Users],
  ["/rules", "Rules", Scale],
];

/** Menu on the left, or at the bottom on small screens. */
export default function Shell({ onLogout, error }) {
  useAlerts();
  const inChat = useLocation().pathname.startsWith("/workspace");
  return (
    <div className={`shell ${inChat ? "shell-chat" : ""}`}>
      <div className="rail">
        <NavLink to="/" className="rail-brand" aria-label="Asch overview">
          <BrandLockup />
        </NavLink>
        <nav aria-label="Main">
          {pages.map(([to, label, Icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              title={inChat ? label : undefined}
              className="rail-link"
            >
              <Icon size={19} strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <ThemePicker />
        <button
          className="rail-link rail-foot"
          onClick={onLogout}
          aria-label="Sign out"
        >
          <LogOut size={19} strokeWidth={1.7} aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
      <main className={inChat ? "" : "page"}>
        {error && (
          <p role="alert" className="mb-6 text-no">
            {error}
          </p>
        )}
        <Outlet />
      </main>
    </div>
  );
}
