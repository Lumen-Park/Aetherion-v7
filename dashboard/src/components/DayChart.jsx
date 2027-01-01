import React, { useState } from "react";

// checked: you can tell them apart when colour blind, in light and dark
const FINISHED = "var(--chart-done)";
const FAILED = "var(--chart-failed)";
const HEIGHT = 120;

const dayName = (day, style) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
    timeZone: "UTC",
    ...style,
  });

/** Finished and failed tasks per day, stacked. */
export default function DayChart({ days }) {
  const [active, setActive] = useState(null);
  const most = Math.max(...days.map((day) => day.finished + day.failed), 1);
  const height = (count) => (count ? Math.max(4, (count / most) * HEIGHT) : 0);
  const shown = days[active];

  return (
    <figure>
      <div
        className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted"
        aria-live="polite"
      >
        {[
          ["finished", FINISHED, "Finished"],
          ["failed", FAILED, "Failed"],
        ].map(([key, color, label]) => (
          <span key={key} className="flex items-center gap-2">
            <i
              className="h-2.5 w-2.5 rounded-sm"
              style={{ background: color }}
            />
            {label}
            {shown && <b className="text-ink">{shown[key]}</b>}
          </span>
        ))}
        <span className="ml-auto">
          {shown
            ? dayName(shown.day, {
                weekday: "short",
                day: "numeric",
                month: "short",
              })
            : `Up to ${most} a day`}
        </span>
      </div>
      <div
        className="flex items-end border-b border-line"
        style={{ height: HEIGHT + 4 }}
        onPointerLeave={() => setActive(null)}
      >
        {days.map((day, i) => (
          <button
            key={day.day}
            type="button"
            className="group flex h-full flex-1 cursor-default flex-col items-center justify-end gap-0.5 rounded-t hover:bg-tint"
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            aria-label={`${dayName(day.day, { day: "numeric", month: "long" })}: ${day.finished} finished, ${day.failed} failed`}
          >
            {day.failed > 0 && (
              <i
                className="w-3/5 max-w-5 rounded-t"
                style={{ height: height(day.failed), background: FAILED }}
              />
            )}
            {day.finished > 0 && (
              <i
                className={`w-3/5 max-w-5 ${day.failed ? "" : "rounded-t"}`}
                style={{ height: height(day.finished), background: FINISHED }}
              />
            )}
          </button>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between text-sm text-muted">
        <span>{dayName(days[0].day, { day: "numeric", month: "short" })}</span>
        <span>Today</span>
      </figcaption>
    </figure>
  );
}
