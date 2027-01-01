import React from "react";
import { Link } from "react-router-dom";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { ErrorState, LoadingState } from "../AsyncState";
import { RecordList } from "./parts";

export default function Library() {
  const { data, error, reload } = useLoad(() => networkAPI.get("/records"));
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">Library</h1>
        <Link to="/network/records/new" className="btn-primary">
          Write a record
        </Link>
      </div>
      {error && !data && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <LoadingState label="Loading your library" />}
      {data && (
        <>
          <h2 className="section-title mb-3">Saved to read</h2>
          {data.saved.length ? (
            <RecordList records={data.saved} />
          ) : (
            <p className="text-muted">
              Save a record and it stays here, apart from the feed.
            </p>
          )}
          <h2 className="section-title mb-3 mt-10">Your own work</h2>
          {data.written.length ? (
            <RecordList records={data.written} />
          ) : (
            <p className="text-muted">You haven't written anything yet.</p>
          )}
        </>
      )}
    </>
  );
}
