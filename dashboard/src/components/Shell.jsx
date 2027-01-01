import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Armchair,
  Feather,
  LayoutDashboard,
  Ellipsis,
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

// on small screens the rest is under "More"
const IN_BAR = 4;

/** Menu on the left, or at the bottom on small screens. */
export default function Shell({ onLogout, error }) {
  useAlerts();
  const { pathname } = useLocation();
  const inChat = pathname.startsWith("/workspace");
  const [more, setMore] = useState(false);
  const inMore = pages.slice(IN_BAR).some(([to]) => pathname.startsWith(to));

  useEffect(() => setMore(false), [pathname]);
  useEffect(() => {
    if (!more) return undefined;
    const close = (event) => event.key === "Escape" && setMore(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [more]);
  const link = ([to, label, Icon]) => (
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
  );

  return (
    <div className={`shell ${inChat ? "shell-chat" : ""}`}>
      <div className="rail">
        <NavLink to="/" className="rail-brand" aria-label="Asch overview">
          <BrandLockup />
        </NavLink>
        <nav aria-label="Main">
          {pages.slice(0, IN_BAR).map(link)}
          <button
            className={`rail-link rail-more ${more || inMore ? "active" : ""}`}
            aria-expanded={more}
            aria-controls="more-menu"
            onClick={() => setMore(!more)}
          >
            <Ellipsis size={19} strokeWidth={1.7} aria-hidden="true" />
            <span>More</span>
          </button>
          <div id="more-menu" className={`rail-rest ${more ? "open" : ""}`}>
            {pages.slice(IN_BAR).map(link)}
            <ThemePicker />
            <button
              className="rail-link"
              onClick={onLogout}
              aria-label="Sign out"
            >
              <LogOut size={19} strokeWidth={1.7} aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </nav>
      </div>
      {more && <div className="rail-shade" onClick={() => setMore(false)} />}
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
