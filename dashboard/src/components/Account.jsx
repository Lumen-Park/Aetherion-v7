import React, { useState } from "react";
import { KeyRound, UserPlus } from "lucide-react";
import {
  changePerson,
  firstDevice,
  invite,
  me,
  people,
  removeDevice,
  renewRecoveryCode,
} from "../api/account";
import { phoneAPI } from "../api/client";
import useLoad from "../hooks/useLoad";
import { inviteLink } from "../lib/phone";
import { ErrorState, LoadingState } from "./AsyncState";
import ConnectPhone from "./ConnectPhone";
import { Problem, Time, useAction } from "./network/parts";
import RecoveryCode from "./RecoveryCode";

const ROLES = {
  viewer: "Can look and use the network",
  operator: "Can also start tasks on this computer",
  admin: "Can do everything, also invite people",
};
const ROLE_NAMES = { viewer: "Viewer", operator: "Operator", admin: "Admin" };

const Part = ({ title, children }) => (
  <section className="mt-11 max-w-3xl">
    <h2 className="section-title mb-3">{title}</h2>
    {children}
  </section>
);

/** Asks once more before it does something you can't undo. */
function Sure({ label, sure, busy, onYes }) {
  const [asked, setAsked] = useState(false);
  return (
    <button
      className={asked ? "btn-danger" : "btn-secondary"}
      disabled={busy}
      onBlur={() => setAsked(false)}
      onClick={() => (asked ? onYes() : setAsked(true))}
    >
      {asked ? sure : label}
    </button>
  );
}

function Devices({ person, mine, reload }) {
  const { busy, error, run } = useAction(reload);
  return (
    <>
      <ul className="panel">
        {person.devices.map((device) => (
          <li
            key={device.key}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 first:border-0"
          >
            <span className="min-w-0">
              <b className="block break-words font-semibold">{device.name}</b>
              <span className="text-sm text-muted">
                {device.key === mine ? (
                  "This device"
                ) : (
                  <>
                    Last signed in <Time at={device.seen_at} />
                  </>
                )}
              </span>
            </span>
            {device.key !== mine && (
              <Sure
                label="Remove"
                sure="Yes, sign it out"
                busy={busy}
                onYes={() => run(() => removeDevice(device.key))}
              />
            )}
          </li>
        ))}
      </ul>
      <Problem text={error} />
      <div className="mt-4">
        <ConnectPhone />
      </div>
    </>
  );
}

function Recovery({ person, reload }) {
  const [code, setCode] = useState("");
  const { busy, error, run } = useAction();
  if (code)
    return (
      <div className="panel max-w-md p-6">
        <RecoveryCode
          code={code}
          name={person.name}
          onDone={() => {
            setCode("");
            reload();
          }}
        />
      </div>
    );
  return (
    <>
      <p className="mb-4 text-muted">
        {person.recovery
          ? "You have one on paper. Lost it, or did someone see it? Make a new one, and the old one stops working."
          : "You have none. Make one, or you can't get back in if you lose your devices."}
      </p>
      <Sure
        label="Make a new code"
        sure="Yes, replace the old one"
        busy={busy}
        onYes={() => run(async () => setCode(await renewRecoveryCode()))}
      />
      <Problem text={error} />
    </>
  );
}

function Invite() {
  const [role, setRole] = useState("viewer");
  const [link, setLink] = useState("");
  const { busy, error, run } = useAction();
  const make = () =>
    run(async () => {
      const { code } = await invite(role);
      const { data } = await phoneAPI.address();
      setLink(inviteLink(window.location, data.address, code));
    });
  return (
    <div className="panel p-5">
      <h3 className="font-semibold">Invite someone</h3>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-52 flex-1">
          <span className="mb-1.5 block text-sm">They can</span>
          <select
            className="field"
            value={role}
            onChange={(event) => {
              setRole(event.target.value);
              setLink("");
            }}
          >
            {Object.entries(ROLES).map(([id, text]) => (
              <option key={id} value={id}>
                {ROLE_NAMES[id]}: {text.toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <button className="btn-primary" disabled={busy} onClick={make}>
          <UserPlus size={18} aria-hidden="true" /> Make a link
        </button>
      </div>
      {link && (
        <div className="mt-4" role="status">
          <input
            className="field"
            readOnly
            value={link}
            aria-label="Invite link"
            onFocus={(event) => event.target.select()}
          />
          <p className="mt-2 text-sm text-muted">
            Send it to one person. It works once, for 7 days. Their computer has
            to be able to reach this address.
          </p>
        </div>
      )}
      <Problem text={error} />
    </div>
  );
}

function People({ mine }) {
  const { data, error, reload } = useLoad(async () => ({
    data: await people(),
  }));
  const action = useAction(reload);
  if (error) return <Problem text={error} />;
  return (
    <>
      <Invite />
      <ul className="panel mt-5">
        {data?.map((person) => (
          <li
            key={person.id}
            className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 first:border-0"
          >
            <span className="min-w-0">
              <b className="block break-words font-semibold">{person.name}</b>
              <span className="text-sm text-muted">
                {person.blocked ? "Blocked" : ROLE_NAMES[person.role]}
                {person.seen_at && !person.blocked && (
                  <>
                    , last signed in <Time at={person.seen_at} />
                  </>
                )}
              </span>
            </span>
            {person.id === mine ? (
              <span className="text-sm text-muted">You</span>
            ) : (
              <span className="flex flex-wrap gap-2">
                <select
                  className="field w-auto"
                  value={person.role}
                  aria-label={`Role of ${person.name}`}
                  disabled={action.busy || person.blocked}
                  onChange={(event) =>
                    action.run(() =>
                      changePerson(person.id, { role: event.target.value }),
                    )
                  }
                >
                  {Object.entries(ROLE_NAMES).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <Sure
                  label={person.blocked ? "Let back in" : "Block"}
                  sure={person.blocked ? "Yes, let in" : "Yes, block"}
                  busy={action.busy}
                  onYes={() =>
                    action.run(() =>
                      changePerson(person.id, { blocked: !person.blocked }),
                    )
                  }
                />
              </span>
            )}
          </li>
        ))}
      </ul>
      <Problem text={action.error} />
    </>
  );
}

/** Signed in with an access key: this browser has no key yet. */
function MakeKey({ person, onLogin, reload }) {
  const [name, setName] = useState(person?.name || "");
  const [answer, setAnswer] = useState(null);
  const { busy, error, run } = useAction();
  const enter = (made) => {
    onLogin({
      token: made.access_token,
      workspace: "personal",
      remember: false,
    });
    reload();
  };
  if (answer)
    return (
      <div className="panel mt-8 max-w-md p-6">
        <RecoveryCode
          code={answer.code}
          name={answer.name}
          onDone={() => enter(answer)}
        />
      </div>
    );
  return (
    <form
      className="panel mt-8 max-w-md p-6"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const made = await firstDevice(name.trim());
          if (made.code) setAnswer(made);
          else enter(made);
        });
      }}
    >
      <h2 className="section-title">Make this device your key</h2>
      <p className="mt-2 text-muted">
        Then you sign in without the access key, and you can connect your phone
        by scanning a code.
      </p>
      {!person && (
        <label className="mt-4 block">
          <span className="mb-1.5 block">Your name</span>
          <input
            className="field"
            value={name}
            maxLength={80}
            autoComplete="name"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      )}
      <button className="btn-primary mt-4" disabled={busy || !name.trim()}>
        <KeyRound size={18} aria-hidden="true" /> Make my key
      </button>
      <Problem text={error} />
    </form>
  );
}

export default function Account({ onLogin }) {
  const { data, error, reload } = useLoad(async () => ({ data: await me() }));
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading your account" />;
  const { person, device, role, here } = data;
  return (
    <>
      <h1 className="page-title">Account</h1>
      <p className="page-subtitle">
        {person ? `${person.name}, ${ROLE_NAMES[role]}` : ROLE_NAMES[role]}
      </p>
      {here ? (
        <p className="mt-6 max-w-3xl text-muted">
          You're on the computer Asch runs on, so you don't need a key here.
          Other devices have to ask, and you let them in.
        </p>
      ) : (
        !device && <MakeKey person={person} onLogin={onLogin} reload={reload} />
      )}
      {here && !person && (
        <div className="mt-4">
          <ConnectPhone />
        </div>
      )}
      {person && (
        <>
          <Part title="Your devices">
            <Devices person={person} mine={device} reload={reload} />
          </Part>
          <Part title="Recovery code">
            <Recovery person={person} reload={reload} />
          </Part>
        </>
      )}
      {role === "admin" && (
        <Part title="People">
          <People mine={person?.id} />
        </Part>
      )}
    </>
  );
}
