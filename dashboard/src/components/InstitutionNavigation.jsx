import React, { useEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Search,
  ArrowUpRight,
  X,
  Menu,
  LogOut,
  LayoutGrid,
  MessageSquare,
  Orbit,
  Send,
  ShieldCheck,
  BookOpen,
  Library,
  SlidersHorizontal,
} from "lucide-react";
import { BrandLockup } from "./BrandMark";
import "./institution-shell.css";

export default function InstitutionNavigation({ workspaceId, onLogout }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef(null);
  const input = useRef(null);
  const menuButton = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const entries = [
    {
      to: "/",
      label: "Overview",
      detail: "Your institution at a glance",
      icon: LayoutGrid,
    },
    {
      to: "/workspace",
      label: "Workspace",
      detail: "Conversations, research and artifacts",
      icon: MessageSquare,
    },
    {
      to: "/agents",
      label: "Agents",
      detail: "Explore specialist perspectives",
      icon: Orbit,
    },
    {
      to: "/tasks",
      label: "Launch a mission",
      detail: "Start a research task or pipeline",
      icon: Send,
    },
    {
      to: "/council",
      label: "Council",
      detail: "Decisions and deliberation",
      icon: ShieldCheck,
    },
    {
      to: `/constitution/${encodeURIComponent(workspaceId)}`,
      label: "Constitution",
      detail: "Workspace principles and governance",
      icon: BookOpen,
    },
    {
      to: `/catalog/${encodeURIComponent(workspaceId)}`,
      label: "Catalog",
      detail: "Browse your institution",
      icon: Library,
    },
    {
      to: "/override",
      label: "Override",
      detail: "Human oversight controls",
      icon: SlidersHorizontal,
    },
  ];
  const results = entries.filter((x) =>
    `${x.label} ${x.detail}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const activeIndex = Math.min(selected, Math.max(0, results.length - 1));
  useEffect(() => {
    const shortcut = (event) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k" &&
        (event.shiftKey || location.pathname !== "/workspace")
      ) {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [location.pathname]);
  useEffect(() => {
    setOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    if (!open) {
      dialog.current?.close();
      return;
    }
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    setQuery("");
    setSelected(0);
    dialog.current.showModal();
    input.current.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.current?.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus();
    };
  }, [open]);
  const visit = (to) => {
    setOpen(false);
    navigate(to);
  };
  const logout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setError("");
    try {
      await onLogout();
    } catch (err) {
      setError(`Couldn't sign out. ${err.message}`);
    } finally {
      setSigningOut(false);
    }
  };
  return (
    <>
      <a className="institution-skip" href="#institution-main">
        Skip to content
      </a>
      <header className="institution-header">
        <div className="institution-header-inner">
          <NavLink to="/" aria-label="Aetherion overview">
            <BrandLockup caption="BY LUMEN-PARK" />
          </NavLink>
          <nav className="institution-primary-nav" aria-label="Main navigation">
            {entries
              .slice(0, 3)
              .concat(entries[4])
              .map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === "/"}>
                  {item.label}
                </NavLink>
              ))}
          </nav>
          <div className="institution-header-actions">
            <button
              className="institution-search"
              onClick={() => setOpen(true)}
              aria-label="Search pages"
              aria-keyshortcuts="Control+k Meta+k"
            >
              <Search size={15} />
              <span>Find your way</span>
              <kbd>⌘ / Ctrl K</kbd>
            </button>
            <button
              ref={menuButton}
              className="institution-menu-toggle"
              aria-label="More navigation"
              aria-expanded={menuOpen}
              aria-controls="institution-menu"
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <>
            <button
              className="institution-menu-backdrop"
              aria-label="Close navigation"
              onClick={() => setMenuOpen(false)}
            />
            <nav
              id="institution-menu"
              className="institution-menu"
              aria-label="All pages"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setMenuOpen(false);
                  menuButton.current?.focus();
                }
              }}
            >
              {entries.map(({ icon: Icon, ...item }) => (
                <NavLink to={item.to} key={item.to} end={item.to === "/"}>
                  <Icon size={16} />
                  {item.label}
                </NavLink>
              ))}
              <button onClick={logout} disabled={signingOut}>
                <LogOut size={16} />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </nav>
          </>
        )}
        {error && (
          <p className="institution-error" role="alert">
            {error}
          </p>
        )}
      </header>
      <button
        className="institution-workspace-search"
        onClick={() => setOpen(true)}
        aria-label="Search pages"
      >
        <Search size={15} />
        <span>Navigate</span>
        <kbd>Ctrl ⇧ K</kbd>
      </button>
      <dialog
        ref={dialog}
        className="institution-command"
        aria-labelledby="institution-command-title"
        onCancel={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}
      >
        <div className="institution-command-surface">
          <h2 id="institution-command-title">Where would you like to go?</h2>
          <div className="institution-command-input">
            <Search size={20} />
            <input
              ref={input}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSelected(0);
              }}
              placeholder="Search Aetherion…"
              aria-label="Search pages"
              role="combobox"
              aria-expanded="true"
              aria-controls="institution-command-results"
              aria-autocomplete="list"
              aria-activedescendant={
                results.length ? `institution-option-${activeIndex}` : undefined
              }
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setSelected((index) =>
                    results.length
                      ? (index +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          results.length) %
                        results.length
                      : 0,
                  );
                }
                if (event.key === "Enter" && results[activeIndex]) {
                  event.preventDefault();
                  visit(results[activeIndex].to);
                }
              }}
            />
            <button onClick={() => setOpen(false)} aria-label="Close search">
              <X size={18} />
            </button>
          </div>
          <div
            id="institution-command-results"
            role="listbox"
            aria-label="Pages"
          >
            {results.map(({ icon: Icon, ...item }, index) => (
              <div
                id={`institution-option-${index}`}
                key={item.to}
                role="option"
                aria-selected={index === activeIndex}
                className={index === activeIndex ? "is-selected" : ""}
                onMouseEnter={() => setSelected(index)}
                onClick={() => visit(item.to)}
              >
                <Icon size={19} />
                <span>
                  <b>{item.label}</b>
                  <small>{item.detail}</small>
                </span>
                <ArrowUpRight size={16} />
              </div>
            ))}
          </div>
          {!results.length && (
            <p className="institution-command-empty" role="status">
              No pages found. Try “workspace”, “agents”, or “council”.
            </p>
          )}
          <footer>
            <span>
              ↑ ↓ to explore <b>↵</b> to open
            </span>
            <span>Esc to close</span>
          </footer>
        </div>
      </dialog>
    </>
  );
}
