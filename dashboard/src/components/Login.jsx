import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { authAPI, apiClient } from "../api/client";
import { identity } from "../api/identity";
import { PUBLIC_DEMO } from "../api/session";
import {
  countries,
  normalizePhone,
  regionName,
  suggestedCountry,
} from "../lib/experience";
import crest from "../brand/crest.webp";
import crestLight from "../brand/crest-light.webp";
import useTheme from "../hooks/useTheme";
import { BrandLockup } from "./BrandMark";
import CountryPicker from "./CountryPicker";
import "./login.css";

const DEMO = import.meta.env.VITE_PUBLIC_DEMO === "true";

const FIELDS = {
  email: {
    tab: "Email",
    label: "Email address",
    type: "email",
    autoComplete: "email",
    placeholder: "you@example.com",
    note: "We send you a code, so there is no password to remember.",
    button: "Send me a code",
  },
  phone: {
    tab: "Phone",
    label: "Phone number",
    type: "tel",
    inputMode: "tel",
    autoComplete: "tel-national",
    placeholder: "Your mobile number",
    button: "Text me a code",
  },
  key: {
    tab: "Access key",
    label: "Access key",
    type: "password",
    autoComplete: "current-password",
    note: "One of the keys in ASCH_API_KEYS on the server.",
    button: "Sign in",
  },
};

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

export default function Login({ onLogin }) {
  const [method, setMethod] = useState(identity ? "email" : "key"),
    [intent, setIntent] = useState("signin");
  const [value, setValue] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [cooldown, setCooldown] = useState(0);
  const [country, setCountry] = useState(() => {
    try {
      const saved = localStorage.getItem("asch_phone_country");
      if (countries.some((c) => c.code === saved)) return saved;
    } catch {}
    return suggestedCountry(navigator.languages);
  });
  const [regionSource, setRegionSource] = useState("device");
  const callback = useRef(onLogin),
    countryTouched = useRef(false),
    lock = useRef(false),
    input = useRef(null);
  callback.current = onLogin;
  useEffect(() => {
    const controller = new AbortController();
    let saved;
    try {
      saved = localStorage.getItem("asch_phone_country");
    } catch {}
    if (countries.some((item) => item.code === saved)) {
      setRegionSource("saved");
      return;
    }
    fetch(
      (import.meta.env.VITE_API_ORIGIN || "").replace(/\/$/, "") +
        "/api/experience/context",
      { signal: controller.signal, credentials: "same-origin" },
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (
          !countryTouched.current &&
          countries.some((item) => item.code === data?.country)
        ) {
          setCountry(data.country);
          setRegionSource("network");
        }
      })
      .catch(() => {});
    const timeout = setTimeout(() => controller.abort(), 3500);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, []);
  useEffect(() => {
    if (!cooldown) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  useEffect(() => {
    if (sent) input.current?.focus({ preventScroll: true });
  }, [sent]);
  const setRegion = (next) => {
    countryTouched.current = true;
    setCountry(next);
    setRegionSource("chosen");
    setError("");
    try {
      localStorage.setItem("asch_phone_country", next);
    } catch {}
  };
  const accept = async (session) => {
    const { data } = await apiClient.post("/auth/identity/exchange", {
      access_token: session.access_token,
    });
    callback.current({
      token: data.access_token,
      workspace: "personal",
      remember: false,
    });
  };
  useEffect(() => {
    if (!identity) return;
    let alive = true;
    identity.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!alive) return;
        if (error) setError(error.message);
        else if (data.session) {
          try {
            await accept(data.session);
          } catch {
            if (alive)
              setError("Account verification failed. Please sign in again.");
          }
        }
      })
      .catch(() => {
        if (alive)
          setError("Unable to restore your session. Please sign in again.");
      });
    return () => {
      alive = false;
    };
  }, []);
  // null until the server answered
  const [localMode, setLocalMode] = useState(DEMO ? false : null);
  useEffect(() => {
    if (DEMO) return;
    // the server says if it runs without accounts (just you, on your machine)
    authAPI
      .providers()
      .then(({ data }) => setLocalMode(data.auth_required === false))
      .catch(() => setLocalMode(false));
  }, []);
  const openLocal = async () => {
    try {
      const { data } = await authAPI.login({});
      callback.current({
        token: data.access_token,
        workspace: "personal",
        remember: false,
      });
    } catch (e) {
      setError(
        e.response?.data?.detail ||
          "The server isn't answering. Check that run.py is still running.",
      );
    }
  };
  const requestCode = async (target) => {
    const { error } = await identity.auth.signInWithOtp({
      ...target,
      options: { shouldCreateUser: intent === "signup" },
    });
    if (error) throw error;
    setCode("");
    setCooldown(60);
  };
  const submit = async (event) => {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setError("");
    setBusy(true);
    try {
      if (method === "key") {
        const { data } = await authAPI.login({ api_key: value.trim() });
        callback.current({
          token: data.access_token,
          workspace: "personal",
          remember: false,
        });
        return;
      }
      const phone =
        method === "phone" && !sent ? normalizePhone(value, country) : null;
      if (!identity)
        throw Error(
          "Account access is not connected yet. Your administrator needs to enable email, SMS and social sign-in.",
        );
      if (sent) {
        const { data, error } = await identity.auth.verifyOtp({
          ...sent.target,
          token: code.trim(),
          type: sent.method === "phone" ? "sms" : "email",
        });
        if (error) throw error;
        if (!data.session)
          throw Error("Verification did not create a session. Please retry.");
        await accept(data.session);
      } else {
        if (cooldown)
          throw Error(
            `Please wait ${cooldown} seconds before requesting another code.`,
          );
        const target = phone
          ? { phone: phone.number }
          : { email: value.trim() };
        await requestCode(target);
        if (phone) setRegion(phone.country);
        setSent({
          target,
          method,
          display: phone ? phone.display : value.trim(),
        });
      }
    } catch (e) {
      setError(
        e.response?.data?.detail ||
          e.message ||
          "Unable to sign in. Please retry.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const resend = async () => {
    if (cooldown || lock.current || !sent) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await requestCode(sent.target);
      input.current?.focus();
    } catch (e) {
      setError(e.message || "Unable to resend. Please retry.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const social = async (provider) => {
    if (lock.current) return;
    setError("");
    if (!identity) {
      setError("Google and GitHub access are awaiting administrator setup.");
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const { error } = await identity.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo:
            window.location.origin + import.meta.env.BASE_URL + "workspace",
        },
      });
      if (error) throw error;
    } catch (e) {
      setError(e.message || "Unable to connect. Please retry.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const choose = (next) => {
    if (busy) return;
    setMethod(next);
    setValue("");
    setCode("");
    setSent(null);
    setError("");
  };
  const field = sent
    ? {
        label: "Code",
        type: "text",
        inputMode: "numeric",
        autoComplete: "one-time-code",
        pattern: "[0-9]{6,8}",
        minLength: 6,
        maxLength: 8,
        note: "Keep this page open while you look for it.",
        button: "Sign in",
      }
    : FIELDS[method];
  const { label, note, button, tab, ...inputProps } = field;
  const hint =
    method === "phone" && !sent
      ? `${regionName(country)}${regionSource === "chosen" || regionSource === "saved" ? "" : ", guessed from your settings"}.`
      : note;
  const signup = intent === "signup";

  const form = (
    <form onSubmit={submit}>
      <label htmlFor="login-field">{label}</label>
      <div className={method === "phone" && !sent ? "login-phone" : ""}>
        {method === "phone" && !sent && (
          <CountryPicker value={country} onChange={setRegion} disabled={busy} />
        )}
        <input
          ref={input}
          id="login-field"
          className="field"
          {...inputProps}
          disabled={busy}
          aria-invalid={Boolean(error)}
          aria-describedby="login-hint"
          value={sent ? code : value}
          onChange={(event) => {
            if (sent) setCode(event.target.value.replace(/\D/g, ""));
            else {
              if (method === "phone") countryTouched.current = true;
              setValue(event.target.value);
            }
            setError("");
          }}
          required
        />
      </div>
      <p id="login-hint" className="login-hint">
        {hint}
      </p>
      <button
        className="btn-primary w-full"
        disabled={busy || (!sent && cooldown > 0 && method !== "key")}
      >
        {busy
          ? "One moment"
          : cooldown && !sent && method !== "key"
            ? `Send again in ${cooldown}s`
            : button}
      </button>
    </form>
  );

  return (
    <main className="login">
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
        {DEMO ? (
          <>
            <h2>Try the demo</h2>
            <p className="login-hint">
              The answers are examples. Install Asch to get real ones.
            </p>
            <button
              className="btn-primary w-full"
              onClick={() =>
                callback.current({
                  token: PUBLIC_DEMO,
                  workspace: "asch-prime",
                  remember: false,
                })
              }
            >
              Open the demo
            </button>
          </>
        ) : localMode ? (
          <>
            <h2>Welcome</h2>
            <p className="login-hint">
              This copy runs without accounts, so you can go right in.
            </p>
            <button className="btn-primary w-full" onClick={openLocal}>
              Continue on this computer
            </button>
          </>
        ) : sent ? (
          <>
            <h2>
              {sent.method === "phone"
                ? "Check your messages"
                : "Check your inbox"}
            </h2>
            <p className="login-hint">The code went to {sent.display}.</p>
            {form}
            <div className="login-links">
              <button
                disabled={busy}
                onClick={() => {
                  setSent(null);
                  setCode("");
                  setError("");
                }}
              >
                <ChevronLeft size={16} aria-hidden="true" /> Change{" "}
                {sent.method}
              </button>
              <button disabled={cooldown > 0 || busy} onClick={resend}>
                {cooldown ? `Resend in ${cooldown}s` : "Resend code"}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2>{signup ? "Create an account" : "Sign in"}</h2>
            {identity && (
              <>
                <div className="login-social">
                  <button
                    className="btn-secondary"
                    onClick={() => social("google")}
                    disabled={busy}
                  >
                    Use Google
                  </button>
                  <button
                    className="btn-secondary"
                    onClick={() => social("github")}
                    disabled={busy}
                  >
                    Use GitHub
                  </button>
                </div>
                <div
                  className="login-tabs"
                  role="group"
                  aria-label="Sign in with"
                >
                  {Object.entries(FIELDS)
                    .filter(([id]) => id !== "key" || !signup)
                    .map(([id, item]) => (
                      <button
                        key={id}
                        type="button"
                        disabled={busy}
                        aria-pressed={method === id}
                        onClick={() => choose(id)}
                      >
                        {item.tab}
                      </button>
                    ))}
                </div>
              </>
            )}
            {form}
            {identity && (
              <div className="login-links">
                <button
                  disabled={busy}
                  onClick={() => {
                    setIntent(signup ? "signin" : "signup");
                    if (!signup && method === "key") choose("email");
                    setError("");
                  }}
                >
                  {signup ? "I already have an account" : "Create an account"}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
