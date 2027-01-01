import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Award } from "lucide-react";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { about, MEDALS, trackRecord } from "../../lib/network";
import { ErrorState, LoadingState } from "../AsyncState";
import { PersonLine, Problem, RecordList, useAction, Words } from "./parts";

function Follow({ person, onDone }) {
  const { busy, error, run } = useAction(onDone);
  const path = `/people/${person.id}/follow`;
  return (
    <span>
      <button
        className="btn-secondary"
        disabled={busy}
        aria-pressed={person.following}
        onClick={() =>
          run(() =>
            person.following ? networkAPI.delete(path) : networkAPI.put(path),
          )
        }
      >
        {person.following ? "Unfollow" : "Follow"}
      </button>
      <Problem text={error} />
    </span>
  );
}

export function People() {
  const [search, setSearch] = useState("");
  const { data, error, reload } = useLoad(() =>
    networkAPI.get("/people", { search }),
  );
  useEffect(() => {
    const timer = setTimeout(reload, 250);
    return () => clearTimeout(timer);
  }, [search, reload]);

  return (
    <>
      <h1 className="page-title mb-6">People</h1>
      <input
        type="search"
        className="field mb-5 max-w-md"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Name, field, country or institution"
        aria-label="Search people"
      />
      {error && !data && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <LoadingState label="Loading people" />}
      {data && !data.people.length && (
        <p className="text-muted">Nobody here matches that.</p>
      )}
      <ul className="panel overflow-hidden empty:hidden">
        {data?.people.map((person) => (
          <li
            key={person.id}
            className="flex items-center justify-between gap-4 border-t border-line px-5 py-3.5 first:border-0"
          >
            <div className="min-w-0">
              <PersonLine person={person} />
              <p className="text-sm text-muted">
                {[person.country, ...(person.fields || [])]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            {person.me ? (
              <span className="text-sm text-muted">You</span>
            ) : (
              <Follow person={person} onDone={reload} />
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export function Profile() {
  const { id } = useParams();
  const { data, error, reload } = useLoad(() =>
    networkAPI.get(`/people/${id}`),
  );
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading profile" />;
  const counts = trackRecord(data.track_record);
  return (
    <>
      <header className="mb-9 flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <h1 className="page-title break-words">{data.name}</h1>
          {!data.left && (
            <p className="mt-2 text-[17px]">
              {[about(data), data.country].filter(Boolean).join(", ")}
            </p>
          )}
          <p className="mt-1 text-sm text-muted">
            {data.left
              ? "Left the network"
              : `Member since ${new Date(data.joined_at * 1000).getFullYear()}. Nobody checked this profile yet.`}
          </p>
        </div>
        {data.me ? (
          <Link to="/network/profile" className="btn-secondary">
            Edit profile
          </Link>
        ) : (
          !data.left && <Follow person={data} onDone={reload} />
        )}
      </header>
      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          {data.bio && <Words className="mb-8 max-w-2xl">{data.bio}</Words>}
          <h2 className="section-title mb-3">Published</h2>
          {data.records.length ? (
            <RecordList records={data.records} />
          ) : (
            <p className="text-muted">Nothing published yet.</p>
          )}
        </div>
        <aside className="grid content-start gap-7">
          {data.fields && (
            <section>
              <h2 className="section-title mb-2">Works on</h2>
              <p>{data.fields.join(", ")}</p>
            </section>
          )}
          <section>
            <h2 className="section-title mb-2">Record so far</h2>
            {counts.length ? (
              <ul className="grid gap-1">
                {counts.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">No public work yet.</p>
            )}
          </section>
          {data.medals.length > 0 && (
            <section>
              <h2 className="section-title mb-2">Medals</h2>
              <ul className="grid gap-3">
                {data.medals.map((medal) => (
                  <li key={medal} className="flex gap-2.5">
                    <Award
                      size={20}
                      className="mt-0.5 flex-none text-brass"
                      aria-hidden="true"
                    />
                    <span>
                      <b>{MEDALS[medal][0]}</b>
                      <span className="block text-sm text-muted">
                        {MEDALS[medal][1]}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.link && (
            <a
              href={data.link}
              target="_blank"
              rel="noreferrer noopener"
              className="break-all underline"
            >
              {data.link.replace(/^https?:\/\//, "")}
            </a>
          )}
        </aside>
      </div>
    </>
  );
}
