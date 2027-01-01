import React from "react";
import { Link } from "react-router-dom";
import { STATUS, stepText, timeAgo } from "../lib/tasks";
import { showsScore } from "../lib/view";

export default function TaskRow({ task }) {
  return (
    <li className="border-t border-line first:border-0">
      <Link
        to={`/tasks/${task.task_id}`}
        className="flex items-center gap-4 px-5 py-3.5 hover:bg-tint"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{task.goal}</span>
          <span className="mt-0.5 flex items-center gap-2 text-sm text-muted">
            <i
              className={`h-2 w-2 flex-none rounded-full ${task.status === "running" ? "animate-pulse" : ""}`}
              style={{ background: STATUS[task.status]?.color }}
            />
            {stepText(task)}
          </span>
        </span>
        {showsScore(task) && (
          <span
            className="font-display text-xl"
            title="Judge panel score out of 10"
          >
            {task.score.toFixed(1)}
          </span>
        )}
        <time className="hidden w-24 text-right text-sm text-muted sm:block">
          {timeAgo(task.created_at)}
        </time>
      </Link>
    </li>
  );
}
