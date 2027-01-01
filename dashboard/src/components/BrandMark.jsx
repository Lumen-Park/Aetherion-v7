import React from "react";
import { seatPaths, VIEW_BOX, YOU } from "../lib/seats";
import "./brand.css";

const seats = seatPaths();

/** Seven seats and you in the middle. */
export default function BrandMark({
  size = 36,
  active = false,
  className = "",
  label,
}) {
  return (
    <svg
      className={`ae-mark ${active ? "ae-mark-active" : ""} ${className}`}
      width={size}
      height={size * 0.628}
      viewBox={VIEW_BOX}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {seats.map((path, i) => (
        <path key={path} d={path} className="ae-seat" style={{ "--seat": i }} />
      ))}
      <circle {...YOU} className="ae-you" />
    </svg>
  );
}

export function BrandLockup({ size = 34, className = "" }) {
  return (
    <span className={`ae-lockup ${className}`}>
      <BrandMark size={size} />
      <span className="ae-wordmark">Aetherion</span>
    </span>
  );
}

export function ThinkingSignature({
  label = "Writing a reply",
  detail,
  compact = false,
}) {
  return (
    <span className="ae-thinking" role="status">
      <BrandMark active size={compact ? 26 : 34} />
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
    </span>
  );
}
