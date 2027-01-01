import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { errorText, tasksAPI } from "../api/client";
import useLoad from "../hooks/useLoad";
import { isActive, MODES } from "../lib/tasks";
import { ErrorState, LoadingState } from "./AsyncState";
import TaskRow from "./TaskRow";

function NewTask() {
  const navigate = useNavigate();
  const [goal, setGoal] = useState("");
  const [mode, setMode] = useState("pipeline");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const launch = async (event) => {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      const { data } = await tasksAPI.launch(goal.trim(), mode);
      navigate(`/tasks/${data.task_id}`);
    } catch (problem) {
      setError(errorText(problem));
      setSending(false);
    }
  };

  return (
    <form onSubmit={launch} className="panel mb-10 p-5 sm:p-6">
      <label htmlFor="goal" className="section-title">
        What do you want done?
      </label>
      <textarea
        id="goal"
        value={goal}
        onChange={(event) => setGoal(event.target.value)}
        placeholder="Write a Python function that finds duplicate files in a folder"
        className="field mt-3 min-h-28 resize-y"
        required
      />
      <fieldset className="mt-4 grid gap-2 sm:grid-cols-3">
        <legend className="sr-only">Kind of task</legend>
        {Object.entries(MODES).map(([id, { label, hint }]) => (
          <label
            key={id}
            className={`cursor-pointer rounded-md border p-3.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${mode === id ? "border-ink bg-deep" : "border-line"}`}
          >
            <input
              type="radio"
              name="mode"
              value={id}
              checked={mode === id}
              onChange={() => setMode(id)}
              className="sr-only"
            />
            <span className="font-semibold">{label}</span>
            <span className="mt-1 block text-sm leading-snug text-muted">
              {hint}
            </span>
          </label>
        ))}
      </fieldset>
      {error && (
        <p role="alert" className="mt-4 text-no">
          {error}
        </p>
      )}
      <button
        className="btn-primary mt-5 w-full sm:w-auto"
        disabled={sending || !goal.trim()}
      >
        {sending ? "Starting" : "Start task"}
      </button>
    </form>
  );
}

export default function Tasks() {
  const { data, error, reload } = useLoad(tasksAPI.list, (latest) =>
    latest?.tasks.some(isActive) ? 2500 : 15000,
  );
  const tasks = data?.tasks || [];
  // the ones you have to do something about go first
  const waiting = tasks.filter((task) => task.status === "review");
  const others = tasks.filter((task) => task.status !== "review");

  return (
    <>
      <h1 className="page-title mb-7">Tasks</h1>
      <NewTask />
      {error && !data && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <LoadingState label="Loading your tasks" />}
      {data && !tasks.length && (
        <p className="text-muted">Tasks you start show up here.</p>
      )}
      {[
        ["Needs your decision", waiting],
        ["Everything else", others],
      ].map(
        ([title, list]) =>
          list.length > 0 && (
            <section key={title} className="mb-10">
              <h2 className="section-title mb-3">
                {waiting.length ? title : "Your tasks"}
              </h2>
              <ul className="panel overflow-hidden">
                {list.map((task) => (
                  <TaskRow key={task.task_id} task={task} />
                ))}
              </ul>
            </section>
          ),
      )}
    </>
  );
}
