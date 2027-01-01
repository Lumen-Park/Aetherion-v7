import React, { useEffect } from "react";
import { Link, useOutletContext } from "react-router-dom";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import AlertSwitch from "../AlertSwitch";
import { ErrorState, LoadingState } from "../AsyncState";
import { Time } from "./parts";

export default function Notices() {
  const { reload: reloadMe } = useOutletContext();
  const { data, error, reload } = useLoad(() => networkAPI.get("/notices"));
  const loaded = Boolean(data);

  useEffect(() => {
    if (loaded) networkAPI.post("/notices/read").then(reloadMe, () => {});
  }, [loaded, reloadMe]);

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading your notices" />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">Notices</h1>
        <AlertSwitch />
      </div>
      {!data.notices.length && (
        <p className="text-muted">
          Invites, replies and objections to your work show up here.
        </p>
      )}
      <ul className="panel overflow-hidden empty:hidden">
        {data.notices.map((notice) => (
          <li key={notice.id} className="border-t border-line first:border-0">
            <Link
              to={notice.link}
              className={`flex items-baseline justify-between gap-4 px-5 py-3.5 hover:bg-white/5 ${notice.read ? "text-muted" : "font-semibold"}`}
            >
              <span className="min-w-0 break-words">{notice.text}</span>
              <Time at={notice.at} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
