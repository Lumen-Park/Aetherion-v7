import React, { useId } from "react";
import "./brand-identity.css";

/** The Aetherion sail: three strokes around a space for possibility. */
export default function BrandMark({
  size = 36,
  active = false,
  className = "",
  label,
}) {
  const id = useId().replaceAll(":", "");
  return (
    <svg
      className={`ae-mark ${active ? "ae-mark-active" : ""} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 72 72"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient
          id={`${id}-pearl`}
          x1="14"
          y1="8"
          x2="60"
          y2="65"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFFFFF" />
          <stop offset=".3" stopColor="#DAE8F5" />
          <stop offset=".55" stopColor="#8A9FB8" />
          <stop offset=".73" stopColor="#F0E9FF" />
          <stop offset="1" stopColor="#A2BAD8" />
        </linearGradient>
        <linearGradient
          id={`${id}-edge`}
          x1="32"
          y1="5"
          x2="25"
          y2="59"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#99AED1" stopOpacity=".1" />
        </linearGradient>
      </defs>
      <g fill={`url(#${id}-pearl)`}>
        <path
          className="ae-sail ae-sail-one"
          d="M35 7C26 14 22 25 15 39L6 59C20 55 30 40 34 27C37 18 38 12 35 7Z"
        />
        <path
          className="ae-sail ae-sail-two"
          d="M40 9C38 22 42 31 47 41C52 51 59 56 66 58C62 45 55 30 48 19C45 14 42 11 40 9Z"
        />
        <path
          className="ae-sail ae-sail-three"
          d="M23 52C31 46 43 46 55 53C46 60 33 61 23 52Z"
        />
      </g>
      <path
        d="M35 9C31 24 20 48 9 56M41 12C44 30 52 48 63 55M25 52C35 50 44 51 52 54"
        stroke={`url(#${id}-edge)`}
        strokeWidth=".7"
      />
    </svg>
  );
}

export function BrandLockup({
  caption = "THOUGHT, MADE POSSIBLE.",
  className = "",
}) {
  return (
    <span className={`ae-lockup ${className}`}>
      <BrandMark />
      <span className="ae-wordmark">
        aetherion{caption && <small>{caption}</small>}
      </span>
    </span>
  );
}

export function ThinkingSignature({
  label = "Shaping your response",
  detail,
  compact = false,
}) {
  return (
    <span
      className={`ae-thinking ${compact ? "ae-thinking-compact" : ""}`}
      role="status"
    >
      <span className="ae-thinking-seal">
        <BrandMark active size={compact ? 23 : 30} />
      </span>
      <span className="ae-thinking-copy">
        <span>{label}</span>
        {detail && <small>{detail}</small>}
        <i className="ae-thinking-line" aria-hidden="true" />
      </span>
    </span>
  );
}
