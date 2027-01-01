import React, { useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { alertsOn, canAlert, switchAlerts } from "../hooks/useAlerts";

/** Turns notifications on or off in this browser. */
export default function AlertSwitch() {
  const [state, setState] = useState(alertsOn() ? "on" : "off");
  if (!canAlert) return null;
  const Icon = state === "on" ? BellRing : Bell;
  return (
    <span>
      <button
        className="btn-secondary"
        aria-pressed={state === "on"}
        onClick={async () => setState(await switchAlerts(state !== "on"))}
      >
        <Icon size={18} aria-hidden="true" />
        {state === "on" ? "Notifications on" : "Notify me"}
      </button>
      {state === "blocked" && (
        <span role="alert" className="mt-2 block text-sm text-no">
          Your browser blocks notifications from Asch. Allow them in its site
          settings.
        </span>
      )}
    </span>
  );
}
