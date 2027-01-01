import React from "react";
import { NavLink, Outlet, Route, Routes, useParams } from "react-router-dom";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { ErrorState, LoadingState } from "../AsyncState";
import { BlindCheck, BlindChecks, NewBlindCheck } from "./Blind";
import CollegeReview from "./CollegeReview";
import { CollegeReviews, NewCollegeReview } from "./Colleges";
import Feed from "./Feed";
import Library from "./Library";
import Notices from "./Notices";
import { People, Profile } from "./People";
import ProfileForm from "./ProfileForm";
import Record from "./Record";
import RecordForm from "./RecordForm";
import Room from "./Room";
import { NewRoom, Rooms } from "./Rooms";
import "./network.css";

const tabs = [
  ["/network", "Feed"],
  ["/network/rooms", "Rooms"],
  ["/network/colleges", "College reviews"],
  ["/network/blind", "Blind checks"],
  ["/network/people", "People"],
  ["/network/library", "Library"],
  ["/network/notices", "Notices"],
  ["/network/profile", "My profile"],
];

function Layout({ me, reload }) {
  return (
    <>
      <nav aria-label="Network" className="net-tabs">
        {tabs.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === "/network"}>
            {label}
            {label === "Notices" && me.unread > 0 && (
              <b aria-label={`${me.unread} new`}>{me.unread}</b>
            )}
          </NavLink>
        ))}
      </nav>
      {me.alone && (
        <p className="mb-7 border-l-2 border-line pl-4 text-muted">
          Login is off, so you're the only person here. Start Asch with python
          run.py --host 0.0.0.0 and others can knock.
        </p>
      )}
      <Outlet context={{ me, reload }} />
    </>
  );
}

// start fresh when you go from one room or person to another
const Fresh = ({ of: Page }) => <Page key={useParams().id} />;

export default function Network() {
  const { data, error, reload } = useLoad(() => networkAPI.get("/me"), 30000);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Opening the network" />;
  if (!data.person)
    return (
      <>
        <h1 className="page-title">Join the network</h1>
        <p className="page-subtitle mb-8">
          Work in small rooms, publish research, and keep every objection on the
          record. First, tell people who you are.
        </p>
        <ProfileForm onSaved={reload} />
      </>
    );
  return (
    <Routes>
      <Route element={<Layout me={data} reload={reload} />}>
        <Route index element={<Feed />} />
        <Route path="rooms" element={<Rooms />} />
        <Route path="rooms/new" element={<NewRoom />} />
        <Route path="rooms/:id" element={<Fresh of={Room} />} />
        <Route path="colleges" element={<CollegeReviews />} />
        <Route path="colleges/new" element={<NewCollegeReview />} />
        <Route path="colleges/:id" element={<Fresh of={CollegeReview} />} />
        <Route path="blind" element={<BlindChecks />} />
        <Route path="blind/new" element={<NewBlindCheck />} />
        <Route path="blind/:id" element={<Fresh of={BlindCheck} />} />
        <Route path="people" element={<People />} />
        <Route path="people/:id" element={<Fresh of={Profile} />} />
        <Route path="library" element={<Library />} />
        <Route path="records/new" element={<RecordForm />} />
        <Route path="records/:id" element={<Fresh of={Record} />} />
        <Route path="notices" element={<Notices />} />
        <Route
          path="profile"
          element={<ProfileForm me={data.person} onSaved={reload} />}
        />
        <Route path="*" element={<Feed />} />
      </Route>
    </Routes>
  );
}
