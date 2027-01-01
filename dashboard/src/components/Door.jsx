import React, { useState } from "react";
import { DoorOpen } from "lucide-react";
import { atTheDoor, letIn, sendAway } from "../api/account";
import useLoad from "../hooks/useLoad";
import { Problem, useAction } from "./network/parts";

/** A new device wants to come in. You type the number that it shows. */
export default function Door() {
  const { data, reload } = useLoad(
    async () => ({ data: { waiting: await atTheDoor() } }),
    // stop asking if it's not for you to decide
    (latest) => (latest && !latest.waiting ? 0 : 4000),
  );
  const [number, setNumber] = useState("");
  const { busy, error, run } = useAction(() => {
    setNumber("");
    reload();
  });
  const visitor = data?.waiting?.[0];
  if (!visitor) return null;
  const more = data.waiting.length - 1;
  const ready = /^\d{4}$/.test(number) && !busy;
  return (
    <section className="door" aria-labelledby="door-title">
      <h2 id="door-title" className="flex items-center gap-2 font-semibold">
        <DoorOpen size={20} aria-hidden="true" /> Someone is at the door
      </h2>
      <p className="mt-2 break-words text-muted" role="status">
        {visitor.name}, {visitor.device}
        {more > 0 && `, and ${more} more`}. Only let in someone you know.
      </p>
      <label className="mt-4 block">
        <span className="mb-1.5 block text-sm">The number it shows</span>
        <input
          className="field text-xl tracking-widest"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={number}
          onChange={(event) => setNumber(event.target.value.trim())}
        />
      </label>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className="btn-primary"
          disabled={!ready}
          onClick={() => run(() => letIn(number, true))}
        >
          It's mine
        </button>
        <button
          className="btn-secondary"
          disabled={!ready}
          onClick={() => run(() => letIn(number, false))}
        >
          It's someone else's
        </button>
        <button
          className="btn-secondary"
          disabled={busy}
          onClick={() => run(() => sendAway(visitor.key))}
        >
          No
        </button>
      </div>
      <p className="mt-3 text-sm text-muted">
        Your own device can do everything you can. Someone else can only look,
        until you change it under Account.
      </p>
      <Problem text={error} />
    </section>
  );
}
