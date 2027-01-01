import React, { useState } from "react";
import { agentsAPI, errorText } from "../api/client";
import useLoad from "../hooks/useLoad";
import { niceName } from "../lib/seats";
import { ErrorState, LoadingState } from "./AsyncState";

// Admins can switch agents on and off, everyone else just sees them.
async function loadAgents() {
  try {
    const { data } = await agentsAPI.catalog();
    return { data: { agents: data.agents, canEdit: true } };
  } catch (error) {
    if (error.response?.status !== 403) throw error;
    const { data } = await agentsAPI.list();
    return { data: { agents: data.agents, canEdit: false } };
  }
}

export default function Agents() {
  const { data, error, reload, setData } = useLoad(loadAgents);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading the agents" />;

  const { agents, canEdit } = data;
  const words = search.trim().toLowerCase();
  const found = agents.filter((agent) =>
    `${agent.name} ${agent.college} ${agent.expertise}`
      .toLowerCase()
      .includes(words),
  );
  const colleges = [...new Set(found.map((agent) => agent.college))].sort();
  const off = agents.filter((agent) => agent.enabled === false).length;

  const toggle = async (names, enabled) => {
    const changed = agents.map((agent) =>
      names.includes(agent.name) ? { ...agent, enabled } : agent,
    );
    setData({ ...data, agents: changed });
    setSaving(true);
    setProblem("");
    try {
      await agentsAPI.saveCatalog(
        Object.fromEntries(changed.map((a) => [a.name, a.enabled])),
      );
    } catch (failed) {
      setData(data);
      setProblem(`Not saved. ${errorText(failed)}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="page-title">Agents</h1>
          <p className="page-subtitle">
            {agents.length} experts in{" "}
            {new Set(agents.map((a) => a.college)).size} colleges.{" "}
            {canEdit
              ? `New tasks only use the ones that are on${off ? `, ${off} are off` : ""}.`
              : "An admin can switch them on and off."}
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name or skill"
          aria-label="Search agents"
          className="field sm:max-w-64"
        />
      </header>
      {problem && (
        <p role="alert" className="mb-5 text-no">
          {problem}
        </p>
      )}
      {!found.length && (
        <p className="text-muted">No agent matches "{search}".</p>
      )}
      {colleges.map((college) => {
        const members = found.filter((agent) => agent.college === college);
        const allOn = members.every((agent) => agent.enabled);
        return (
          <section key={college} className="mb-9">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="section-title">{college}</h2>
              {canEdit && (
                <button
                  className="min-h-11 text-sm text-muted hover:text-ink"
                  disabled={saving}
                  onClick={() =>
                    toggle(
                      members.map((agent) => agent.name),
                      !allOn,
                    )
                  }
                >
                  {allOn ? "Turn all off" : "Turn all on"}
                </button>
              )}
            </div>
            <ul className="grid gap-x-10 sm:grid-cols-2">
              {members.map((agent) => (
                <li
                  key={agent.name}
                  className="flex items-center justify-between gap-4 border-t border-line py-3"
                >
                  <span className={agent.enabled === false ? "text-muted" : ""}>
                    <span className="font-medium">{niceName(agent.name)}</span>
                    <span className="block text-sm text-muted">
                      {agent.expertise}
                    </span>
                  </span>
                  {canEdit && (
                    <button
                      role="switch"
                      aria-checked={agent.enabled}
                      aria-label={niceName(agent.name)}
                      className="switch"
                      disabled={saving}
                      onClick={() => toggle([agent.name], !agent.enabled)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
