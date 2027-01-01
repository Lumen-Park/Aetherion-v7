import React, { useEffect, useRef, useState } from "react";
import { Smartphone, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { me, pairingCode } from "../api/account";
import { authAPI, errorText, phoneAPI } from "../api/client";
import { phoneLink, phoneNeeds, serverForPhone } from "../lib/phone";

const Command = ({ children }) => (
  <pre className="my-4 overflow-auto rounded-lg border border-line bg-deep p-4 text-sm">
    {children}
  </pre>
);

function Code() {
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const load = async () => {
      const [phone, server] = await Promise.all([
        phoneAPI.address(),
        authAPI.providers(),
      ]);
      const { address } = phone.data;
      const found = { address, key: server.data.server };
      // without an account the phone asks for the access key
      if (server.data.auth_required && (await me()).person)
        Object.assign(found, await pairingCode());
      setAnswer(found);
    };
    load().catch((problem) => setError(errorText(problem)));
  }, []);

  if (error)
    return (
      <p role="alert" className="text-no">
        {error}
      </p>
    );
  if (!answer) return <p className="text-muted">Looking for the address</p>;
  const server = serverForPhone(window.location, answer.address);
  if (!server)
    return (
      <>
        <p>
          Your phone can't reach Asch yet. Stop it, turn login on once, and keep
          the key it shows you:
        </p>
        <Command>python run.py --login</Command>
        <p>Then start Asch like this, and open this window again:</p>
        <Command>python run.py --anywhere</Command>
        <p className="text-muted">
          That one is encrypted and works everywhere. You need the free{" "}
          <a
            href="https://tailscale.com/download"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            Tailscale
          </a>{" "}
          app on this computer and on your phone. Only at home, on your own
          wifi? Then <code>python run.py --host 0.0.0.0</code> works without it.
        </p>
      </>
    );
  return (
    <>
      {/* always dark on white, some cameras can't read it the other way round */}
      <div className="mx-auto w-fit rounded-lg bg-white p-4">
        <QRCodeSVG
          value={phoneLink(server, answer)}
          size={232}
          level="M"
          title="Code to connect your phone"
        />
      </div>
      <p className="mt-5">
        Open Asch on your phone, press <b>Scan the code</b> and hold it here.{" "}
        {phoneNeeds(server)}
      </p>
      <p className="mt-2 text-sm text-muted">
        {answer.code
          ? `This code signs your phone in as you. It works once, for ${answer.minutes} minutes, so don't show it to anyone.`
          : "The code only has the address. Your phone asks for your access key."}{" "}
        <span className="break-all">{server}</span>
      </p>
    </>
  );
}

/** Shows a code that the phone app can scan. */
export default function ConnectPhone({ className = "btn-secondary" }) {
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) dialog.current.showModal();
  }, [open]);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        <Smartphone size={18} aria-hidden="true" /> Connect phone
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="sheet"
          aria-labelledby="connect-phone"
          onClose={() => setOpen(false)}
        >
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 id="connect-phone" className="section-title">
              Connect your phone
            </h2>
            <button
              className="grid h-11 w-11 place-content-center text-muted hover:text-ink"
              aria-label="Close"
              onClick={() => dialog.current.close()}
            >
              <X size={20} />
            </button>
          </div>
          <Code />
        </dialog>
      )}
    </>
  );
}
