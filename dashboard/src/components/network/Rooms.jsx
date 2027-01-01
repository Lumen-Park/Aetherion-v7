import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { networkAPI } from "../../api/client";
import useLoad from "../../hooks/useLoad";
import { PLANNED_ROOMS, ROOM_KINDS } from "../../lib/network";
import { ErrorState, LoadingState } from "../AsyncState";
import { Field, Problem, useAction } from "./parts";
import PickPeople from "./PickPeople";

const RoomRow = ({ room }) => (
  <li className="border-t border-line first:border-0">
    <Link
      to={`/network/rooms/${room.id}`}
      className="block px-5 py-4 hover:bg-white/5"
    >
      <span className="flex items-baseline justify-between gap-4">
        <b className="min-w-0 break-words font-semibold">{room.title}</b>
        {room.my_state === "invited" && (
          <span className="flex-none text-sm font-semibold text-brass">
            You're invited
          </span>
        )}
      </span>
      {room.question && (
        <span className="mt-0.5 block break-words">{room.question}</span>
      )}
      <span className="mt-1 block text-sm text-muted">
        {ROOM_KINDS[room.kind][0]} room in {room.field}, opened by{" "}
        {room.opened_by.name}, {room.people.length}
        {room.size ? ` of ${room.size}` : ""} in it
      </span>
    </Link>
  </li>
);

export function Rooms() {
  const { data, error, reload } = useLoad(
    () => networkAPI.get("/rooms"),
    15000,
  );
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <h1 className="page-title">Rooms</h1>
        <Link to="/network/rooms/new" className="btn-primary">
          Open a room
        </Link>
      </div>
      {error && !data && <ErrorState message={error} onRetry={reload} />}
      {!data && !error && <LoadingState label="Loading rooms" />}
      {data && (
        <>
          <h2 className="section-title mb-3">Your rooms</h2>
          {data.mine.length ? (
            <ul className="panel overflow-hidden">
              {data.mine.map((room) => (
                <RoomRow key={room.id} room={room} />
              ))}
            </ul>
          ) : (
            <p className="max-w-2xl text-muted">
              Open one with a question you disagree about. Everyone answers
              before they see what the others said.
            </p>
          )}
          {data.public.length > 0 && (
            <>
              <h2 className="section-title mb-3 mt-10">Public rooms</h2>
              <ul className="panel overflow-hidden">
                {data.public.map((room) => (
                  <RoomRow key={room.id} room={room} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </>
  );
}

export function NewRoom() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    kind: "group",
    title: "",
    question: "",
    field: "",
  });
  const [invite, setInvite] = useState([]);
  const { busy, error, run } = useAction((room) =>
    navigate(`/network/rooms/${room.id}`),
  );
  const set = (name) => (event) =>
    setForm((old) => ({ ...old, [name]: event.target.value }));
  const open = (event) => {
    event.preventDefault();
    run(() =>
      networkAPI.post("/rooms", {
        ...form,
        invite: form.kind === "solo" ? [] : invite.map((person) => person.id),
      }),
    );
  };
  return (
    <form onSubmit={open} className="max-w-3xl">
      <h1 className="page-title mb-6">Open a room</h1>
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 font-semibold">Who can come in?</legend>
        {Object.entries(ROOM_KINDS).map(([kind, [label, hint]]) => (
          <label
            key={kind}
            className={`cursor-pointer rounded-md border p-3.5 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brass ${form.kind === kind ? "border-ink bg-deep" : "border-line"}`}
          >
            <input
              type="radio"
              name="kind"
              value={kind}
              checked={form.kind === kind}
              onChange={set("kind")}
              className="sr-only"
            />
            <b className="font-semibold">{label}</b>
            <span className="block text-sm text-muted">{hint}</span>
          </label>
        ))}
        {PLANNED_ROOMS.map(([label, hint]) => (
          <div
            key={label}
            className="rounded-md border border-dashed border-line p-3.5 text-muted"
          >
            <b className="font-semibold">{label}, planned</b>
            <span className="block text-sm">{hint}</span>
          </div>
        ))}
      </fieldset>
      <p className="mt-2 text-sm text-muted">
        You can't change this later. Everything stays on this server.
      </p>
      <div className="mt-6 grid gap-5">
        <Field label="Name of the room">
          <input
            className="field"
            value={form.title}
            onChange={set("title")}
            maxLength={160}
            required
          />
        </Field>
        <Field
          label="Question"
          hint="Everyone answers it before they see the others. Leave it empty if you just want to talk."
        >
          <textarea
            className="field min-h-24 resize-y"
            value={form.question}
            onChange={set("question")}
            maxLength={2000}
          />
        </Field>
        <Field label="Field">
          <input
            className="field"
            value={form.field}
            onChange={set("field")}
            placeholder="physics"
            maxLength={60}
            required
          />
        </Field>
        {form.kind !== "solo" && (
          <PickPeople
            picked={invite}
            onChange={setInvite}
            most={form.kind === "group" ? 4 : 49}
          />
        )}
      </div>
      <Problem text={error} />
      <button
        className="btn-primary mt-6"
        disabled={busy || !form.title.trim() || !form.field.trim()}
      >
        Open room
      </button>
    </form>
  );
}
