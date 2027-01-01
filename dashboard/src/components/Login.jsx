import React, { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import {
  comeIn,
  firstDevice,
  join,
  keyLogin,
  knock,
  lookAtCode,
  me,
  recover,
  stillWaiting,
} from "../api/account";
import { authAPI, errorText } from "../api/client";
import { PUBLIC_DEMO } from "../api/session";
import crest from "../brand/crest.webp";
import crestLight from "../brand/crest-light.webp";
import useTheme from "../hooks/useTheme";
import { forgetDevice, loadDevice } from "../lib/keyStore";
import { BrandLockup } from "./BrandMark";
import RecoveryCode from "./RecoveryCode";
import "./login.css";

const DEMO = import.meta.env.VITE_PUBLIC_DEMO === "true";

/** The crest: seven stars for seven judges, and one feather that disagrees. */
function Opening() {
  const { mode } = useTheme();
  return (
    <section className="login-opening">
      <img
        src={mode === "light" ? crestLight : crest}
        alt="Asch crest: Consensus non veritas"
      />
      <h1>
        Seven judges check the work.
        <br />
        You have the last word.
      </h1>
      <p>
        Give Asch a goal. Its experts research it, write it and test it, then
        the judge panel votes. It all runs on your own machine.
      </p>
    </section>
  );
}

/** One field and one button. */
function Ask({ label, hint, button, busy, onSubmit, ...input }) {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(value.trim());
      }}
    >
      <label htmlFor="login-field">{label}</label>
      <input
        id="login-field"
        className="field"
        value={value}
        disabled={busy}
        aria-describedby="login-hint"
        onChange={(event) => setValue(event.target.value)}
        required
        {...input}
      />
      <p id="login-hint" className="login-hint">
        {hint}
      </p>
      <button className="btn-primary w-full" disabled={busy || !value.trim()}>
        {busy ? "One moment" : button}
      </button>
    </form>
  );
}

/** Shows the number until someone lets this browser in. */
function Waiting({ visit, onIn, onNo }) {
  useEffect(() => {
    let timer;
    let stopped = false;
    const look = async () => {
      let waiting = true;
      try {
        waiting = await stillWaiting(visit.device);
      } catch {
        // the wifi was gone for a moment
      }
      if (stopped) return;
      if (waiting) timer = setTimeout(look, 2000);
      else
        comeIn(visit.device).then(onIn, (problem) =>
          problem.response?.status === 410
            ? onNo("Nobody let you in. Ask them, and try again.")
            : onNo(errorText(problem)),
        );
    };
    look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [visit]);
  return (
    <>
      <h2>Type this number on a computer that's in</h2>
      <p className="my-6 font-display text-6xl" role="status">
        {visit.number}
      </p>
      <p className="login-hint">
        Asch asks for it there, in the browser or the desktop app. This page
        goes on by itself. It waits {visit.minutes} minutes.
      </p>
    </>
  );
}

const inviteInLink = () =>
  /^#join=([\w-]{8,64})$/.exec(window.location.hash)?.[1];

export default function Login({ onLogin }) {
  // "key", "recovery", "code", "invited", "yours", "name",
  // "knocked" or "paper"
  const [step, setStep] = useState("");
  const [device, setDevice] = useState(null);
  const [door, setDoor] = useState(false); // can we knock here?
  const [visit, setVisit] = useState(null);
  const [login, setLogin] = useState(null); // null until the server answered
  const [invite, setInvite] = useState(null);
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gone, setGone] = useState(false); // this device was removed

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (problem) {
      setError(errorText(problem));
      setGone(problem.response?.status === 410);
    }
    setBusy(false);
  };
  const go = (next) => {
    setError("");
    setStep(next);
  };
  const enter = ({ access_token }) =>
    onLogin({ token: access_token, workspace: "personal", remember: false });

  // a code can come in a link from anyone, so it never signs you in by itself
  const openInvite = (code) =>
    run(async () => {
      const found = await lookAtCode(code);
      setInvite({ ...found, code });
      setStep(found.new ? "invited" : "yours");
    });

  useEffect(() => {
    if (DEMO) return;
    loadDevice().then(setDevice);
    const code = inviteInLink();
    if (code) {
      // it works once, so it shouldn't stay in the history
      window.history.replaceState(null, "", window.location.pathname);
      openInvite(code);
    }
    authAPI
      .providers()
      .then(({ data }) => {
        setDoor(Boolean(data.knock));
        setLogin(data.auth_required !== false);
      })
      .catch(() => setLogin(true));
  }, []);

  const withAccessKey = (api_key) =>
    run(async () => {
      const { data } = await authAPI.login({ api_key });
      const { person } = await me(data.access_token);
      setSession({ ...data, name: person?.name });
      setStep("name");
    });
  const withNewDevice = (request) =>
    run(async () => {
      const answer = await request();
      setSession(answer);
      if (answer.code) setStep("paper");
      else enter(answer);
    });
  const makeKey = (name) =>
    withNewDevice(() => firstDevice(name, session.access_token));

  const choose = (next, label) => (
    <button key={next} disabled={busy} onClick={() => go(next)}>
      {label}
    </button>
  );
  const links = (
    <div className="login-links">
      {step && choose("", "Back")}
      {!step && choose("code", "I have a code")}
      {!step && choose("recovery", "Use my recovery code")}
      {(device || door) && !step && choose("key", "Use an access key")}
    </div>
  );

  const replaces = device && (
    <p className="login-hint mb-4">
      This browser already has a key{device.name && ` for ${device.name}`}. The
      new one replaces it.
    </p>
  );

  const accessKey = (
    <>
      <h2>Sign in</h2>
      <Ask
        key="key"
        label="Access key"
        type="password"
        autoComplete="current-password"
        hint="python run.py --login gives you one."
        button="Sign in"
        busy={busy}
        onSubmit={withAccessKey}
      />
      {links}
    </>
  );

  const knocking = (
    <>
      <h2>Knock</h2>
      <p className="login-hint">
        You get a number. Type it on a computer that's already in, and you're in
        too.
      </p>
      <Ask
        key="knock"
        label="Your name"
        autoComplete="name"
        maxLength={80}
        hint="So they know who's there."
        button="Knock"
        busy={busy}
        onSubmit={(name) =>
          run(async () => {
            setVisit(await knock(name));
            setStep("knocked");
          })
        }
      />
      {links}
    </>
  );

  const screens = {
    "": device ? (
      <>
        <h2>Welcome back{device.name && `, ${device.name}`}</h2>
        <p className="login-hint">This browser has your key. No password.</p>
        <button
          className="btn-primary w-full"
          disabled={busy}
          onClick={() => run(async () => enter(await keyLogin(device)))}
        >
          <KeyRound size={18} aria-hidden="true" />
          {busy ? "One moment" : "Sign in with this device"}
        </button>
        {gone && (
          <button
            className="btn-secondary mt-3 w-full"
            onClick={async () => {
              await forgetDevice();
              setDevice(null);
              setError("");
            }}
          >
            Forget this key
          </button>
        )}
        {links}
      </>
    ) : door ? (
      knocking
    ) : (
      accessKey
    ),
    key: accessKey,
    knocked: visit && (
      <>
        <Waiting
          visit={visit}
          onIn={enter}
          onNo={(why) => {
            setStep("");
            setError(why);
          }}
        />
        {links}
      </>
    ),
    recovery: (
      <>
        <h2>Get back in</h2>
        <Ask
          key="recovery"
          label="Recovery code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck="false"
          placeholder="7K3M-..."
          hint="It's on the paper you kept. This browser gets a new key. Your old devices keep theirs until you remove them under Account."
          button="Get back in"
          busy={busy}
          onSubmit={(code) => withNewDevice(() => recover(code))}
        />
        {links}
      </>
    ),
    code: (
      <>
        <h2>Use a code</h2>
        <Ask
          key="code"
          label="Code"
          autoComplete="off"
          spellCheck="false"
          hint="From an invite, or from Account on another device of yours."
          button="Continue"
          busy={busy}
          onSubmit={(text) => openInvite(text.split("#join=").pop())}
        />
        {links}
      </>
    ),
    invited: (
      <>
        <h2>You're invited</h2>
        <p className="login-hint">
          {invite?.by || "Someone"} invited you to Asch. You don't need a
          password or an email address.
        </p>
        {replaces}
        <Ask
          key="invited"
          label="Your name"
          autoComplete="name"
          maxLength={80}
          hint="Others can see it. Your secret key stays in this browser."
          button="Join"
          busy={busy}
          onSubmit={(name) => withNewDevice(() => join(invite.code, name))}
        />
      </>
    ),
    yours: (
      <>
        <h2>Sign in as {invite?.by}</h2>
        <p className="login-hint">
          This code adds this browser to {invite?.by}'s account. Is that you? If
          someone else sent you this link, don't use it.
        </p>
        {replaces}
        <button
          className="btn-primary w-full"
          disabled={busy}
          onClick={() => withNewDevice(() => join(invite.code))}
        >
          {busy ? "One moment" : `Yes, I'm ${invite?.by}`}
        </button>
        {links}
      </>
    ),
    name: (
      <>
        <h2>Make this device your key</h2>
        <p className="login-hint">
          Next time you sign in without the access key. This browser makes a
          secret key that never leaves it.
        </p>
        {session?.name ? (
          <button
            className="btn-primary w-full"
            disabled={busy}
            onClick={() => makeKey(session.name)}
          >
            {busy ? "One moment" : "Make my key"}
          </button>
        ) : (
          <Ask
            key="name"
            label="Your name"
            autoComplete="name"
            maxLength={80}
            hint="Your chats, tasks and profile stay the same."
            button="Make my key"
            busy={busy}
            onSubmit={makeKey}
          />
        )}
        <div className="login-links">
          <button onClick={() => enter(session)}>Not now</button>
        </div>
      </>
    ),
    paper: (
      <RecoveryCode
        code={session?.code || ""}
        name={session?.name}
        onDone={() => enter(session)}
      />
    ),
  };

  const open = DEMO
    ? {
        title: "Try the demo",
        hint: "The answers are examples. Install Asch to get real ones.",
        button: "Open the demo",
        start: () =>
          onLogin({
            token: PUBLIC_DEMO,
            workspace: "asch-prime",
            remember: false,
          }),
      }
    : login === false && {
        title: "Welcome",
        hint: "This is the computer Asch runs on, so you can go right in.",
        button: "Continue on this computer",
        start: () => run(async () => enter((await authAPI.login({})).data)),
      };

  return (
    <main className={step ? "login login-step" : "login"}>
      <header>
        <BrandLockup />
      </header>
      <Opening />
      <section className="login-access" aria-label="Sign in">
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        {open ? (
          <>
            <h2>{open.title}</h2>
            <p className="login-hint">{open.hint}</p>
            <button
              className="btn-primary w-full"
              disabled={busy}
              onClick={open.start}
            >
              {open.button}
            </button>
          </>
        ) : (
          screens[step]
        )}
      </section>
    </main>
  );
}
