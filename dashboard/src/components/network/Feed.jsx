import React, { useState } from "react";
import { Link } from "react-router-dom";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { RECORD_KINDS } from "../../lib/network";
import { ErrorState, LoadingState } from "../AsyncState";
import { PersonName, Status, Time, Words } from "./parts";

const WHAT = {
  objected: "objects to",
  reviewed: "reviewed",
  repeated: "tried to repeat",
  revised: "wrote a new version of",
  opened: "opened a public room",
};

function Event({ event }) {
  const { record, room, person } = event;
  return (
    <li
      className={`border-t border-line px-5 py-4 first:border-0 ${event.what === "objected" ? "net-objection" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-4">
        <p className="min-w-0 text-sm text-muted">
          {event.what === "published" ? (
            <>
              {record.authors.map((author, i) => (
                <React.Fragment key={author.id}>
                  {i > 0 && ", "}
                  <PersonName person={author} />
                </React.Fragment>
              ))}{" "}
              published a {RECORD_KINDS[record.kind].toLowerCase()} in{" "}
              {record.field}
            </>
          ) : (
            <>
              <PersonName person={person} /> {WHAT[event.what]}
            </>
          )}
        </p>
        <Time at={event.at} />
      </div>
      <p className="mt-1 flex items-baseline justify-between gap-4">
        <Link
          className="min-w-0 break-words text-[17px] font-semibold hover:underline"
          to={`/network/${room ? "rooms" : "records"}/${(room || record).id}`}
        >
          {(room || record).title}
        </Link>
        {record && <Status value={record.status} />}
      </p>
      {event.text && <Words className="mt-1 text-muted">{event.text}</Words>}
    </li>
  );
}

function Events({ following }) {
  const { data, error, reload } = useLoad(
    () => networkAPI.get("/feed", { following }),
    15000,
  );
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading the feed" />;
  if (!data.events.length)
    return (
      <p className="text-muted">
        {following
          ? "Nothing from people or fields you follow. Follow someone on the People page, or add fields to your profile."
          : "Nobody published anything yet. Open a room, or write the first record in your library."}
      </p>
    );
  return (
    <ul className="panel overflow-hidden">
      {data.events.map((event, i) => (
        <Event key={`${event.at}${i}`} event={event} />
      ))}
    </ul>
  );
}

export default function Feed() {
  const [following, setFollowing] = useState(false);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">Research feed</h1>
        <div className="net-choice" role="group" aria-label="What to show">
          {[
            [false, "Everyone"],
            [true, "Following"],
          ].map(([value, label]) => (
            <button
              key={label}
              aria-pressed={following === value}
              onClick={() => setFollowing(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <Events key={String(following)} following={following} />
    </>
  );
}
