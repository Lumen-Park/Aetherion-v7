import React, { useEffect, useRef, useState } from "react";
import { Smartphone, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { errorText, phoneAPI } from "../api/client";
import { phoneLink, serverForPhone } from "../lib/phone";

function Code() {
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    phoneAPI
      .address()
      .then(({ data }) => setAnswer(data))
      .catch((problem) => setError(errorText(problem)));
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
        <p>Your phone can't reach Asch yet. Stop it and start it like this:</p>
        <pre className="my-4 overflow-auto rounded-lg border border-line bg-deep p-4 text-sm">
          python run.py --host 0.0.0.0
        </pre>
        <p className="text-muted">
          Everyone on your wifi can open Asch then, so turn on login first. The
          README says how, under Settings.
        </p>
      </>
    );
  return (
    <>
      {/* always dark on white, some cameras can't read it the other way round */}
      <div className="mx-auto w-fit rounded-lg bg-white p-4">
        <QRCodeSVG
          value={phoneLink(server)}
          size={232}
          level="M"
          title="Code to connect your phone"
        />
      </div>
      <p className="mt-5">
        Open Asch on your phone, press <b>Scan the code</b> and hold it here.
        Your phone has to be on the same wifi.
      </p>
      <p className="mt-2 text-sm text-muted">
        The code only has the address,{" "}
        <span className="break-all">{server}</span>. It never has your access
        key.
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
