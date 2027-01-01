import React from "react";
import { Link } from "react-router-dom";
import { councilAPI } from "../api/client";
import useCouncil from "../hooks/useCouncil";
import useLoad from "../hooks/useLoad";
import { objectionText, sessionText } from "../lib/council";
import SeatArc from "./SeatArc";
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
  const objection = objectionText(session);

  return (
    <>
      <h1 className="page-title">Judge panel</h1>
      <p className="page-subtitle" role="status">
        {CONNECTION[status]}
      </p>
      <div className="mt-10 grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="text-center lg:sticky lg:top-12">
          <SeatArc {...session} live={live} className="mx-auto max-w-80" />
          <div className="mt-6" aria-live="polite">
            {objection && (
              <p className="font-display text-2xl leading-snug">{objection}</p>
            )}
            <p
              className={
                objection
                  ? "mt-1 text-muted"
                  : "font-display text-2xl leading-snug"
              }
            >
              {sessionText(session)}
            </p>
          </div>
          {session && (
            <Link
              to={`/tasks/${session.task_id}`}
              className="mx-auto mt-2 block max-w-md break-words text-muted underline decoration-line underline-offset-4 hover:text-ink"
            >
              {session.goal}
            </Link>
          )}
          {stats?.total > 0 && (
            <p className="mt-8 text-sm text-muted">
              {Math.round(stats.approval_rate * 100)}% approved so far, with an
              average score of {stats.avg_score.toFixed(1)}.
            </p>
          )}
        </section>
        {session ? (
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
