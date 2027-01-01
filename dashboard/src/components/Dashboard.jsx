import React from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { tasksAPI } from "../api/client";
import useCouncil from "../hooks/useCouncil";
import useLoad from "../hooks/useLoad";
import useView from "../hooks/useView";
import { countVotes } from "../lib/council";
import { hidesSession } from "../lib/view";
import AlertSwitch from "./AlertSwitch";
import ThemePicker from "./ThemePicker";
import { ErrorState, LoadingState } from "./AsyncState";
import DayChart from "./DayChart";
import ConnectPhone from "./ConnectPhone";
import PanelResult from "./PanelResult";
import TaskRow from "./TaskRow";

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

// What is missing before a task can run, and how to fix it.
function problems({ ollama, model, redis, worker }) {
  const list = [];
  if (!ollama)
    list.push(
      `Ollama isn't running or doesn't have ${model}. Start it and run "ollama pull ${model}".`,
    );
  if (!redis)
    list.push(
      "Redis isn't running, so tasks can't be queued. Start it with \"redis-server\".",
    );
  else if (!worker)
    list.push(
      "No worker is running, so tasks stay in the queue. Restart run.py.",
    );
  return list;
}

export default function Dashboard() {
  const { data, error, reload } = useLoad(tasksAPI.overview, 5000);
  const { session } = useCouncil();
  const [view] = useView(session?.task_id);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading your overview" />;

  const { system, counts, council } = data;
  const todo = problems(system);
  const voting = Boolean(session && !session.verdict);
  const hidden = hidesSession(session, data.waiting, view);
  const busy = counts.queued + counts.running;

  return (
    <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">
            {counts.review
              ? `${plural(counts.review, "task")} waiting for you`
              : busy
                ? `${plural(busy, "task")} in progress`
                : "Nothing is waiting for you"}
          </h1>
          <p className="page-subtitle">
            {todo.length
              ? "Something needs fixing before tasks can run."
              : `Everything is running. ${system.model} answers with ${data.agents} experts.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ConnectPhone />
          <AlertSwitch />
          <Link to="/tasks" className="btn-primary">
            <Plus size={18} aria-hidden="true" /> New task
          </Link>
        </div>
      </header>

      {error && (
        <p role="alert" className="mb-6 text-no">
          {error}
        </p>
      )}
      {todo.length > 0 && (
        <ul
          className="mb-6 space-y-2 border-l-2 pl-4"
          style={{ borderColor: "var(--maybe)" }}
        >
          {todo.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="panel overflow-hidden">
          <div className="flex items-baseline justify-between px-5 pb-3 pt-5">
            <h2 className="section-title">Latest tasks</h2>
            {data.total > data.recent.length && (
              <Link to="/tasks" className="text-sm text-muted hover:text-ink">
                See all {data.total}
              </Link>
            )}
          </div>
          {data.recent.length ? (
            <ul>
              {data.recent.map((task) => (
                <TaskRow key={task.task_id} task={task} />
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-6 text-muted">
              No tasks yet. Describe something you want built or researched, and
              seven judges will look at the result.
            </p>
          )}
        </section>

        <Link
          to={hidden ? `/tasks/${session.task_id}` : "/judge-panel"}
          className="block px-2 text-center"
        >
          <h2 className="section-title mb-3">
            {voting ? "The judge panel is voting" : "Last vote"}
          </h2>
          <PanelResult
            session={session}
            live={voting}
            hidden={hidden}
            size="max-w-52"
          >
            {session && !hidden && (
              <p className="truncate text-sm text-muted">
                {countVotes(session.votes) || session.goal}
              </p>
            )}
          </PanelResult>
        </Link>
      </div>

      {data.total > 0 && (
        <section className="mt-12 grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div>
            <h2 className="section-title mb-4">The last two weeks</h2>
            <DayChart days={data.per_day} />
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 px-2">
            {[
              ["You accepted", counts.approved],
              ["You rejected", counts.rejected],
              ["Failed", counts.failed],
              ...(hidden
                ? []
                : [
                    [
                      "Judge panel approval",
                      `${Math.round(council.approval_rate * 100)}%`,
                    ],
                    ["Average score", council.avg_score.toFixed(1)],
                  ]),
            ].map(([label, value]) => (
              <React.Fragment key={label}>
                <dt className="text-muted">{label}</dt>
                <dd className="text-right font-semibold">{value}</dd>
              </React.Fragment>
            ))}
          </dl>
        </section>
      )}

      {/* big screens have this in the menu */}
      <ThemePicker className="mt-12 min-[900px]:hidden" />
    </>
  );
}
