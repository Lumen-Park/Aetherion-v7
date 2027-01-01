import React, { useState } from "react";
import { networkAPI } from "../../api/client";
import { listOf } from "../../lib/network";
import { Field, Problem, useAction } from "./parts";

const FIELDS = [
  ["position", "Position", "PhD student, physician, hobbyist"],
  [
    "institution",
    "University or institution",
    "Leave empty if you're independent",
  ],
  ["department", "Department", ""],
  ["country", "Country", ""],
  ["link", "Link", "https://orcid.org/... or your website"],
];
const EMPTY = {
  name: "",
  position: "",
  institution: "",
  department: "",
  country: "",
  bio: "",
  link: "",
  fields: [],
  follows: [],
  hidden: [],
  listed: true,
};

function download(data) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  Object.assign(document.createElement("a"), {
    href: url,
    download: "asch-network.json",
  }).click();
  URL.revokeObjectURL(url);
}

function Leave({ me, onLeft }) {
  const [sure, setSure] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <section className="mt-12 border-t border-line pt-8">
      <h2 className="section-title">Your data</h2>
      <p className="mt-2 max-w-2xl text-muted">
        Download everything you made here, or leave. If you leave, your name and
        profile are removed. What you wrote in public stays under "Former
        member", because other people answered it.
      </p>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Your code is <code className="break-all">{me.id}</code>. If you're not
        in the directory, people need it to invite you.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className="btn-secondary"
          disabled={busy}
          onClick={() => run(() => networkAPI.get("/me/export"), download)}
        >
          Download my data
        </button>
        <button
          className="btn-danger"
          disabled={busy}
          onClick={() =>
            sure ? run(() => networkAPI.delete("/me"), onLeft) : setSure(true)
          }
        >
          {sure ? "Yes, leave for good" : "Leave the network"}
        </button>
      </div>
      <Problem text={error} />
    </section>
  );
}

export default function ProfileForm({ me, onSaved }) {
  const [form, setForm] = useState({ ...EMPTY, ...me });
  const [fields, setFields] = useState((me?.fields || []).join(", "));
  const [follows, setFollows] = useState((me?.follows || []).join(", "));
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  const set = (name, value) => {
    setSaved(false);
    setForm((old) => ({ ...old, [name]: value }));
  };
  const hide = (name) =>
    set(
      "hidden",
      form.hidden.includes(name)
        ? form.hidden.filter((item) => item !== name)
        : [...form.hidden, name],
    );

  const save = (event) => {
    event.preventDefault();
    const { id, joined_at, ...profile } = form;
    run(
      () =>
        networkAPI.put("/me", {
          ...profile,
          fields: listOf(fields),
          follows: listOf(follows),
          listed: Boolean(form.listed),
        }),
      () => {
        setSaved(true);
        onSaved();
      },
    );
  };

  const privacy = (name) => (
    <label className="mt-1.5 flex w-fit items-center gap-2 text-sm text-muted">
      <input
        type="checkbox"
        checked={form.hidden.includes(name)}
        onChange={() => hide(name)}
      />
      Only I can see this
    </label>
  );

  return (
    <>
      {me && <h1 className="page-title mb-6">My profile</h1>}
      <form onSubmit={save} className="max-w-3xl">
        <p className="mb-6 text-muted">
          Nobody checks this information yet, so others see it as your own
          claim. Don't upload or paste identity documents.
        </p>
        <Field label="Full name">
          <input
            className="field"
            value={form.name}
            maxLength={120}
            autoComplete="name"
            onChange={(event) => set("name", event.target.value)}
            required
          />
        </Field>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {FIELDS.map(([name, label, placeholder]) => (
            <div key={name}>
              <Field label={label}>
                <input
                  className="field"
                  value={form[name]}
                  placeholder={placeholder}
                  maxLength={name === "link" ? 500 : 120}
                  onChange={(event) => set(name, event.target.value)}
                />
              </Field>
              {privacy(name)}
            </div>
          ))}
          <div>
            <Field label="What you work on">
              <input
                className="field"
                value={fields}
                placeholder="number theory, statistics"
                onChange={(event) => setFields(event.target.value)}
              />
            </Field>
            {privacy("fields")}
          </div>
        </div>
        <div className="mt-5">
          <Field label="About you">
            <textarea
              className="field min-h-24 resize-y"
              value={form.bio}
              maxLength={1500}
              onChange={(event) => set("bio", event.target.value)}
            />
          </Field>
          {privacy("bio")}
        </div>
        <div className="mt-5">
          <Field
            label="Fields to follow"
            hint="New work in these fields shows up under Following."
          >
            <input
              className="field"
              value={follows}
              placeholder="physics, medicine"
              onChange={(event) => setFollows(event.target.value)}
            />
          </Field>
        </div>
        <label className="mt-5 flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={Boolean(form.listed)}
            onChange={(event) => set("listed", event.target.checked)}
          />
          Show me in the directory, so people can find and invite me
        </label>
        <Problem text={error} />
        <div className="mt-6 flex items-center gap-4">
          <button className="btn-primary" disabled={busy || !form.name.trim()}>
            {me ? "Save profile" : "Join the network"}
          </button>
          {saved && <span role="status">Profile saved</span>}
        </div>
      </form>
      {me && <Leave me={me} onLeft={onSaved} />}
    </>
  );
}
