import React from "react";
import { Link } from "react-router-dom";
import { councilAPI, tasksAPI } from "../api/client";
import useCouncil from "../hooks/useCouncil";
import useLoad from "../hooks/useLoad";
import useView from "../hooks/useView";
import { hidesSession } from "../lib/view";
import PanelResult from "./PanelResult";
import VoteList from "./VoteList";

const CONNECTION = {
  connecting: "Connecting",
  live: "Votes show up here as they happen.",
  offline: "No live connection. Trying again every few seconds.",
  "signed-out": "Your login expired. Sign out and in again to see live votes.",
};

export default function Council() {
  const { session, status } = useCouncil();
  const { data: stats } = useLoad(councilAPI.stats, 15000);
  const live = Boolean(session && !session.verdict);
  const { data: overview } = useLoad(tasksAPI.overview, 5000);
  const [view, choose] = useView(session?.task_id);
  const hidden = hidesSession(session, overview?.waiting, view);

  return (
    <>
      <h1 className="page-title">Judge panel</h1>
      <p className="page-subtitle" role="status">
        {hidden && status === "live"
          ? "The votes show up here after you say what you think."
          : CONNECTION[status]}
      </p>
      <div className="mt-10 grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="text-center lg:sticky lg:top-12">
          <PanelResult
            session={session}
            live={live}
            hidden={hidden}
            size="max-w-80"
          />
          {session && (
            <Link
              to={`/tasks/${session.task_id}`}
              className="mx-auto mt-2 block max-w-md break-words text-muted underline decoration-line underline-offset-4 hover:text-ink"
            >
              {session.goal}
            </Link>
          )}
          {stats?.total > 0 && !hidden && (
            <p className="mt-8 text-sm text-muted">
              {Math.round(stats.approval_rate * 100)}% approved so far, with an
              average score of {stats.avg_score.toFixed(1)}.
            </p>
          )}
        </section>
        {hidden ? (
          <div>
            <p>
              People follow a group easily. So you say what you think first, and
              then you see what the judges think.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to={`/tasks/${session.task_id}`} className="btn-primary">
                Open the task
              </Link>
              <button
                className="btn-secondary"
                onClick={() => choose("looked")}
              >
                Show me the votes first
              </button>
            </div>
          </div>
        ) : session ? (
          <VoteList {...session} live={live} />
        ) : (
          <div>
            <p className="text-muted">
              Seven judges check the result of every task, each one looking for
              something else. Start a task to see them vote.
            </p>
            <Link to="/tasks" className="btn-primary mt-5">
              New task
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
