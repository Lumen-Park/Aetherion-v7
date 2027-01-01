import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import {
  FileText,
  X,
  Copy,
  Download,
  Check,
  ArrowUpRight,
  Maximize2,
  Minimize2,
  Clock3,
  PenLine,
  Eye,
  GitCompareArrows,
  History,
  Cloud,
  Laptop,
  RotateCcw,
  AlertCircle,
  Users,
} from "lucide-react";
import {
  compareArtifact,
  createArtifactDrafts,
  savedArtifactDraft,
  artifactFilename,
} from "../lib/artifactStudio";
import { download, IconButton } from "./WorkspaceParts";
import "./artifact-studio.css";

const drafts = createArtifactDrafts(
  typeof window === "undefined" ? null : window,
);
if (import.meta.hot) import.meta.hot.dispose(() => drafts.dispose());
const views = [
  ["preview", "Read", Eye],
  ["edit", "Write", PenLine],
  ["changes", "Changes", GitCompareArrows],
  ["history", "History", History],
];

export default function ArtifactStudio({
  artifact,
  cacheKey,
  load,
  onSave,
  loadVersion,
  onClose,
  onReview,
  local = false,
  onNotice = () => {},
}) {
  const [document, setDocument] = useState(artifact);
  const [draft, setDraft] = useState("");
  const [view, setView] = useState("preview");
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(null);
  const [versions, setVersions] = useState([]);
  const [historical, setHistorical] = useState(null);
  const [versionBusy, setVersionBusy] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const root = useRef(null),
    heading = useRef(null),
    currentDraft = useRef(""),
    currentDocument = useRef(artifact),
    alive = useRef(true),
    saving = useRef(false),
    loadRequest = useRef(0),
    versionRequest = useRef(0),
    initialLoad = useRef(load);
  const id = useId();
  const dirty = draft !== (document.content || "");
  const pending = state === "loading" || state === "saving";
  const canSave =
    dirty && !pending && !conflict && typeof document.content === "string";
  const baseline = conflict?.content ?? document.content ?? "";
  const changes = useMemo(
    () => compareArtifact(baseline, draft),
    [baseline, draft],
  );
  const added = changes.filter((row) => row.type === "added").length;
  const removed = changes.filter((row) => row.type === "removed").length;
  const words = draft.trim() ? draft.trim().split(/\s+/u).length : 0;

  function remember(value, base = currentDocument.current) {
    if (value === (base.content || "")) drafts.forget(cacheKey);
    else drafts.keep(cacheKey, { content: value, base });
  }
  function edit(value) {
    currentDraft.current = value;
    setDraft(value);
    remember(value);
  }
  function acceptBase(saved) {
    currentDocument.current = saved;
    setDocument(saved);
  }
  async function refresh() {
    const request = ++loadRequest.current;
    setState("loading");
    setError("");
    try {
      const saved = await initialLoad.current();
      if (!alive.current || request !== loadRequest.current) return;
      const recovery = drafts.get(cacheKey);
      const outOfDate =
        recovery &&
        recovery.base.revision !== saved.revision &&
        recovery.content !== saved.content;
      const base = outOfDate ? recovery.base : saved;
      acceptBase(base);
      setConflict(outOfDate ? saved : null);
      setVersions(saved.versions || []);
      currentDraft.current = recovery?.content ?? saved.content;
      setDraft(currentDraft.current);
      if (recovery) {
        setView("edit");
        remember(recovery.content, base);
      }
      setState("ready");
    } catch (failure) {
      if (!alive.current || request !== loadRequest.current) return;
      setState("error");
      setError(`Couldn't load this document. ${failure.message}`);
    }
  }
  useEffect(() => {
    alive.current = true;
    const previous = window.document.activeElement;
    heading.current?.focus();
    refresh();
    return () => {
      alive.current = false;
      loadRequest.current++;
      versionRequest.current++;
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  async function save() {
    if (!canSave || saving.current) return;
    saving.current = true;
    const submitted = currentDraft.current;
    const base = currentDocument.current;
    setState("saving");
    setError("");
    try {
      const saved = await onSave({
        title: base.title,
        content: submitted,
        revision: base.revision,
      });
      // A save may finish after the panel closes; keep any newer draft intact.
      const preserved = drafts.get(cacheKey)?.content ?? currentDraft.current;
      const nextDraft = savedArtifactDraft(preserved, submitted, saved);
      remember(nextDraft, saved);
      if (!alive.current) return;
      acceptBase(saved);
      currentDraft.current = nextDraft;
      setDraft(nextDraft);
      setVersions(
        (items) =>
          saved.versions || [
            saved,
            ...items.filter((item) => item.revision !== saved.revision),
          ],
      );
      setState("ready");
      onNotice(
        local
          ? "Document revision saved on this device."
          : "Document revision saved to your workspace.",
      );
    } catch (failure) {
      if (!alive.current) return;
      setState("ready");
      if (
        failure.status === 409 &&
        typeof failure.detail?.content === "string"
      ) {
        setConflict(failure.detail);
        setView("changes");
      } else
        setError(
          `Couldn't save. Your edits are still in this tab. ${failure.message}`,
        );
    } finally {
      saving.current = false;
    }
  }
  async function inspectVersion(revision) {
    const request = ++versionRequest.current;
    setVersionBusy(revision);
    setError("");
    try {
      const version = await loadVersion(revision);
      if (alive.current && request === versionRequest.current)
        setHistorical(version);
    } catch (failure) {
      if (alive.current && request === versionRequest.current)
        setError(`Couldn't load this revision. ${failure.message}`);
    } finally {
      if (alive.current && request === versionRequest.current)
        setVersionBusy(null);
    }
  }
  function resolveConflict(useWorkspace) {
    acceptBase(conflict);
    if (useWorkspace) {
      currentDraft.current = conflict.content;
      setDraft(conflict.content);
    }
    remember(currentDraft.current, conflict);
    setConflict(null);
    setView(useWorkspace ? "preview" : "changes");
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      onNotice("Document copied.");
    } catch {
      setError(
        "Clipboard unavailable. Download the Markdown document instead.",
      );
    }
  };
  function onKeyDown(event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
    if (
      event.key === "Tab" &&
      (expanded || matchMedia("(max-width: 1200px)").matches)
    ) {
      const buttons = [
        ...root.current.querySelectorAll(
          'button:not(:disabled), textarea, a[href], [tabindex="0"]',
        ),
      ].filter((element) => element.getClientRects().length);
      const first = buttons[0],
        last = buttons.at(-1);
      if (
        event.shiftKey &&
        (window.document.activeElement === first ||
          window.document.activeElement === heading.current)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && window.document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }

  return (
    <aside
      ref={root}
      className={`aw-panel ae-studio-panel ${expanded ? "is-expanded" : ""}`}
      aria-label="Artifact studio"
      onKeyDown={onKeyDown}
    >
      <header className="ae-studio-header">
        <div>
          <span className="ae-studio-eyebrow">
            <FileText size={12} /> Artifact studio
          </span>
          <h2 ref={heading} tabIndex={-1}>
            {document.title}
          </h2>
        </div>
        <div className="ae-studio-header-actions">
          <IconButton
            label={expanded ? "Restore studio size" : "Expand artifact studio"}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </IconButton>
          <IconButton label="Close artifact studio" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>
      </header>
      <div className="ae-studio-meta">
        <span>
          <i /> {local ? "Design preview" : "Workspace document"}
        </span>
        <span>
          Markdown <b>v{document.revision || 1}</b>
        </span>
      </div>
      <div
        className="ae-studio-tabs"
        role="tablist"
        aria-label="Document views"
      >
        {views.map(([key, label, Icon], index) => (
          <button
            key={key}
            id={`${id}-${key}`}
            role="tab"
            aria-selected={view === key}
            aria-controls={`${id}-body`}
            tabIndex={view === key ? 0 : -1}
            disabled={
              state === "loading" || typeof document.content !== "string"
            }
            onClick={() => setView(key)}
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? views.length - 1
                    : (index +
                        (event.key === "ArrowRight" ? 1 : -1) +
                        views.length) %
                      views.length;
              setView(views[next][0]);
              window.document
                .getElementById(`${id}-${views[next][0]}`)
                ?.focus();
            }}
          >
            <Icon size={14} />
            {label}
            {key === "changes" && dirty && <i />}
          </button>
        ))}
      </div>
      {conflict && (
        <div className="ae-studio-recovery" role="alert">
          <b>
            <AlertCircle size={15} /> Another revision was saved
          </b>
          <p>
            Your draft is preserved. Compare it with workspace revision{" "}
            {conflict.revision}, then choose a starting point.
          </p>
          <div>
            <button onClick={() => resolveConflict(false)}>
              Keep my draft
            </button>
            <button onClick={() => resolveConflict(true)}>
              Use workspace version
            </button>
          </div>
        </div>
      )}
      {error && (
        <div className="ae-studio-error" role="alert">
          {error}
          {state === "error" && (
            <button onClick={refresh}>
              Try again <RotateCcw size={13} />
            </button>
          )}
        </div>
      )}
      <section
        id={`${id}-body`}
        className={`ae-studio-body is-${view}`}
        role="tabpanel"
        aria-labelledby={`${id}-${view}`}
        tabIndex={0}
      >
        {state === "loading" ? (
          <div
            className="ae-studio-skeleton"
            role="status"
            aria-label="Loading document"
          >
            <i />
            <i />
            <i />
            <i />
            <span>Opening your document…</span>
          </div>
        ) : state === "error" ? (
          <div className="ae-studio-empty">
            <FileText size={30} />
            <h3>A moment to reconnect.</h3>
            <p>
              Your document is still in the workspace. Try loading it again.
            </p>
          </div>
        ) : view === "edit" ? (
          <>
            <div className="ae-studio-editor-label">
              <span>Your working draft</span>
              <span>Markdown supported</span>
            </div>
            <textarea
              className="ae-studio-editor"
              aria-label="Artifact content"
              value={draft}
              maxLength={200000}
              spellCheck
              onChange={(event) => edit(event.target.value)}
            />
            <p className="ae-studio-editor-hint">
              Switch to Read for a formatted preview. Ctrl / ⌘ S saves a
              revision.
            </p>
          </>
        ) : view === "changes" ? (
          <>
            <div className="ae-studio-change-summary">
              <span>
                {conflict
                  ? "Workspace → your draft"
                  : `Revision ${document.revision || 1} → your draft`}
              </span>
              <span>
                <b>+{added}</b>
                <em>−{removed}</em>
              </span>
            </div>
            {changes.length ? (
              <div className="ae-studio-diff" aria-label="Document changes">
                {changes.slice(0, 1200).map((row, index) => (
                  <div key={index} className={`is-${row.type}`}>
                    <span
                      aria-label={
                        row.type === "added"
                          ? "Added"
                          : row.type === "removed"
                            ? "Removed"
                            : "Unchanged"
                      }
                    >
                      {row.type === "added"
                        ? "+"
                        : row.type === "removed"
                          ? "−"
                          : " "}
                    </span>
                    <code>{row.text || " "}</code>
                  </div>
                ))}
                {changes.length > 1200 && (
                  <p className="ae-studio-diff-limit">
                    Showing the first 1,200 comparison lines. Read and Export
                    include the entire draft.
                  </p>
                )}
              </div>
            ) : (
              <div className="ae-studio-empty">
                <Check size={28} />
                <h3>Everything is up to date.</h3>
                <p>Changes you make in Write will appear here.</p>
              </div>
            )}
          </>
        ) : view === "history" ? (
          <>
            <div className="ae-studio-history-intro">
              <History size={21} />
              <h3>Room to explore. A way back.</h3>
              <p>
                Preview a saved revision before bringing it into your draft.
              </p>
            </div>
            <div className="ae-studio-versions">
              {versions.map((version) => (
                <button
                  className={
                    historical?.revision === version.revision
                      ? "is-selected"
                      : ""
                  }
                  key={version.revision}
                  disabled={versionBusy !== null}
                  onClick={() => inspectVersion(version.revision)}
                >
                  <span className="ae-studio-version-dot" />
                  <span>
                    <b>Revision {version.revision}</b>
                    <small>
                      {version.created_at || version.updated_at
                        ? new Date(
                            (version.created_at || version.updated_at) * 1000,
                          ).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "Original document"}
                    </small>
                  </span>
                  <span>
                    {versionBusy === version.revision
                      ? "Loading…"
                      : version.revision === document.revision
                        ? "Current"
                        : "View"}
                  </span>
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </div>
            {historical && (
              <div className="ae-studio-history-preview">
                <div>
                  <span>REVISION {historical.revision}</span>
                  <button
                    disabled={pending || Boolean(conflict)}
                    onClick={() => {
                      edit(historical.content);
                      setView("changes");
                    }}
                  >
                    Use as draft <ArrowUpRight size={13} />
                  </button>
                </div>
                <div className="aw-markdown">
                  <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                    {historical.content}
                  </ReactMarkdown>
                </div>
              </div>
            )}
          </>
        ) : (
          <article className="ae-studio-paper">
            <div className="ae-studio-paper-caption">
              <span>Asch document</span>
              <FileText size={16} />
            </div>
            <div className="aw-markdown">
              {draft ? (
                <ReactMarkdown rehypePlugins={[rehypeHighlight]}>
                  {draft}
                </ReactMarkdown>
              ) : (
                <p>Your document is a blank page. Open Write to begin.</p>
              )}
            </div>
            <div className="ae-studio-paper-end">
              <i />
              <span>
                {local
                  ? "A design preview, shaped by you."
                  : "A little thought, made tangible."}
              </span>
            </div>
          </article>
        )}
      </section>
      <footer className="ae-studio-footer">
        <div className="ae-studio-save-line" role="status">
          <span>
            {local ? <Laptop size={13} /> : <Cloud size={13} />}
            {state === "loading"
              ? "Loading document"
              : state === "saving"
                ? "Saving revision…"
                : dirty
                  ? "Unsaved · retained in this tab"
                  : state === "error"
                    ? "Document unavailable"
                    : local
                      ? "Saved on this device"
                      : "Saved to workspace"}
          </span>
          <span>
            <Clock3 size={12} />
            {words} words
          </span>
        </div>
        <div className="ae-studio-actions">
          <div>
            <IconButton
              label="Copy artifact"
              onClick={copy}
              disabled={
                state === "loading" || typeof document.content !== "string"
              }
            >
              <Copy size={15} />
            </IconButton>
            <button
              className="ae-studio-export"
              disabled={
                state === "loading" || typeof document.content !== "string"
              }
              onClick={() => download(draft, artifactFilename(document.title))}
            >
              <Download size={15} /> Export .md
            </button>
            {onReview && (
              <button className="ae-studio-export" onClick={onReview}>
                <Users size={15} /> Ask the colleges
              </button>
            )}
          </div>
          <button className="ae-studio-save" disabled={!canSave} onClick={save}>
            <Check size={15} /> Save revision
          </button>
        </div>
      </footer>
    </aside>
  );
}
