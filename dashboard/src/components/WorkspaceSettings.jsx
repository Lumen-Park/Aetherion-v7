import React, { useState } from "react";
import {
  UserRound,
  SlidersHorizontal,
  AudioLines,
  ShieldCheck,
  ArrowUpRight,
  LogOut,
  Check,
  Globe2,
  Scale,
} from "lucide-react";
import { Modal } from "./WorkspaceParts";
import useWorkspacePreferences, {
  updateWorkspacePreferences,
} from "../hooks/useWorkspacePreferences";
import { defaultPreferences } from "../lib/workspacePreferences";
import "./workspace-settings.css";
import JudgeModels from "./JudgeModels";
import MemorySettings from "./MemorySettings";
import ThemePicker from "./ThemePicker";

const sections = [
  ["profile", "Profile", UserRound],
  ["appearance", "Appearance", SlidersHorizontal],
  ["voice", "Voice", AudioLines],
  ["judges", "Judges", Scale],
  ["memory", "Memory", ShieldCheck],
  ["account", "Account", ShieldCheck],
];
export default function WorkspaceSettings({
  profile,
  local,
  profileSync,
  onEditProfile,
  onClose,
  onLogout,
  request,
  start = "profile",
}) {
  const preferences = useWorkspacePreferences();
  const [section, setSection] = useState(start);
  const [status, setStatus] = useState("");
  const [leaving, setLeaving] = useState(false);
  const change = (update) =>
    setStatus(
      updateWorkspacePreferences(update)
        ? "Preferences saved on this device."
        : "Applied for this session. Browser storage is unavailable.",
    );
  return (
    <Modal
      title="Settings"
      subtitle="Your profile, how things look, and what is remembered."
      onClose={onClose}
    >
      <div className="ae-settings">
        <nav aria-label="Settings sections">
          {sections.map(([key, label, Icon]) => (
            <button
              key={key}
              aria-current={section === key ? "page" : undefined}
              onClick={() => setSection(key)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        <div className="ae-settings-content">
          {section === "profile" && (
            <section aria-label="Profile settings">
              <div className="ae-settings-identity">
                <span>{profile.nickname.slice(0, 2).toUpperCase()}</span>
                <div>
                  <h3>{profile.name}</h3>
                  <p>Call me {profile.nickname}</p>
                </div>
              </div>
              <div className="ae-settings-badge">
                <i />
                {local
                  ? "Design preview · this device"
                  : profileSync === "cloud"
                    ? "Profile synced to your workspace"
                    : "Profile saved locally"}
              </div>
              <p>
                Your Chief of Staff and judge panel use your preferred name
                throughout the workspace.
              </p>
              <button className="ae-settings-primary" onClick={onEditProfile}>
                Edit profile & judge names <ArrowUpRight size={15} />
              </button>
              <div className="ae-settings-card">
                <span className="ae-settings-label">Your judge panel</span>
                <div className="ae-settings-judges">
                  {profile.council.map((name, index) => (
                    <span key={index}>{name}</span>
                  ))}
                </div>
                <p>
                  Display names personalize the institution. Judge roles and
                  review rules stay consistent.
                </p>
              </div>
              <div className="ae-settings-location">
                <Globe2 size={16} />
                <span>
                  {Intl.DateTimeFormat().resolvedOptions().timeZone ||
                    "Device time zone"}
                  <small>Greetings follow this device’s local time.</small>
                </span>
              </div>
            </section>
          )}
          {section === "appearance" && (
            <section aria-label="Appearance settings">
              <h3>Set the atmosphere.</h3>
              <p>Choose how your workspace looks and moves.</p>
              <fieldset>
                <legend>Colours</legend>
                <ThemePicker />
              </fieldset>
              <fieldset>
                <legend>Surface style</legend>
                <div className="ae-settings-swatches">
                  {[
                    ["midnight", "Standard"],
                    ["contrast", "Plain"],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      aria-pressed={preferences.appearance === value}
                      onClick={() => change({ appearance: value })}
                    >
                      <i className={value} />
                      <span>
                        {label}
                        {preferences.appearance === value && (
                          <Check size={14} />
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="ae-settings-row">
                <span>
                  <b>Larger reading text</b>
                  <small>More room for conversations and documents.</small>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.textSize === "large"}
                  onChange={(event) =>
                    change({
                      textSize: event.target.checked ? "large" : "comfortable",
                    })
                  }
                />
              </label>
              <label className="ae-settings-row">
                <span>
                  <b>Ambient motion</b>
                  <small>
                    Animate the signature sculpture and interface. Your system’s
                    reduced-motion setting takes priority.
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={preferences.motion}
                  onChange={(event) => change({ motion: event.target.checked })}
                />
              </label>
            </section>
          )}
          {section === "voice" && (
            <section aria-label="Voice settings">
              <h3>A more natural conversation.</h3>
              <p>
                Dictation always becomes an editable draft. Read aloud starts
                only when you choose it.
              </p>
              <label className="ae-settings-row">
                <span>
                  <b>Speech language</b>
                  <small>Used for dictation and reading aloud.</small>
                </span>
                <select
                  value={preferences.speechLanguage}
                  onChange={(event) =>
                    change({ speechLanguage: event.target.value })
                  }
                >
                  {[
                    ["auto", "Device language"],
                    ["en-US", "English (US)"],
                    ["en-GB", "English (UK)"],
                    ["hi-IN", "Hindi"],
                    ["es-ES", "Spanish"],
                    ["fr-FR", "French"],
                    ["de-DE", "German"],
                    ["pt-BR", "Portuguese"],
                    ["ja-JP", "Japanese"],
                  ].map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ae-settings-row">
                <span>
                  <b>Reading speed</b>
                  <small>Applies the next time you start read aloud.</small>
                </span>
                <select
                  value={preferences.speechRate}
                  onChange={(event) =>
                    change({ speechRate: Number(event.target.value) })
                  }
                >
                  <option value={0.8}>Relaxed · 0.8×</option>
                  <option value={1}>Natural · 1×</option>
                  <option value={1.2}>Brisk · 1.2×</option>
                </select>
              </label>
              <div className="ae-settings-card">
                <span className="ae-settings-label">On your device</span>
                <p>
                  Dictation:{" "}
                  {window.SpeechRecognition || window.webkitSpeechRecognition
                    ? "available in this browser"
                    : "not supported in this browser"}
                  . Read aloud:{" "}
                  {window.speechSynthesis ? "available" : "not supported"}.
                </p>
                <p>
                  Languages and voices depend on your browser. Speech services
                  may process audio online; microphone permission is requested
                  when you start dictation.
                </p>
              </div>
            </section>
          )}
          {section === "judges" && (
            <JudgeModels local={local} request={request} />
          )}
          {section === "memory" && (
            <MemorySettings local={local} request={request} />
          )}
          {section === "account" && (
            <section aria-label="Account settings">
              <h3>Your workspace. Your control.</h3>
              <div className="ae-settings-card">
                <span className="ae-settings-label">
                  {local ? "Design preview" : "Authenticated workspace"}
                </span>
                <p>
                  {local
                    ? "Conversations and saved document revisions live in this browser. Preview responses are illustrative."
                    : "Conversations and saved documents use your Asch server. Appearance and voice preferences are specific to this device."}
                </p>
                <p>
                  Export a conversation from its header or a document from the
                  studio. Save or export unfinished document edits before
                  leaving.
                </p>
              </div>
              <button
                className="ae-settings-secondary"
                onClick={() =>
                  change({
                    ...defaultPreferences,
                    memoryEnabled: preferences.memoryEnabled,
                  })
                }
              >
                Reset appearance & voice preferences
              </button>
              <div className="ae-settings-session">
                <h4>
                  {local ? "Leave the preview" : "Sign out on this device"}
                </h4>
                <p>
                  {local
                    ? "Return to account access. Your saved preview conversations stay on this device."
                    : "Remove this browser’s sign-in session. Saved server conversations remain in your account. Running server work may continue."}
                </p>
                <button
                  disabled={leaving}
                  className="ae-settings-signout"
                  onClick={async () => {
                    setLeaving(true);
                    setStatus("");
                    try {
                      await onLogout();
                    } catch (error) {
                      setStatus(`Couldn’t sign out. ${error.message}`);
                      setLeaving(false);
                    }
                  }}
                >
                  <LogOut size={16} />
                  {leaving
                    ? "Signing out…"
                    : local
                      ? "Leave preview"
                      : "Sign out"}
                </button>
              </div>
            </section>
          )}
          <p className="ae-settings-status" role="status">
            {status ||
              "Appearance and voice preferences are saved on this device."}
          </p>
        </div>
      </div>
    </Modal>
  );
}
