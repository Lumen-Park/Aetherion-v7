import React, { useId } from "react";
import "./brand-identity.css";

/** Aetherion Nexus: three interlocking ribbons surrounding an open triangular core. */
export default function BrandMark({
  size = 36,
  active = false,
  className = "",
  label,
  monochrome = false,
}) {
  const id = `nexus-${useId().replaceAll(":", "")}`;
  return (
    <svg
      className={`ae-mark ${active ? "ae-mark-active" : ""} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient
          id={`${id}-a`}
          x1="28"
          y1="10"
          x2="61"
          y2="78"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#fff" />
          <stop offset=".25" stopColor="#d7e5f1" />
          <stop offset=".48" stopColor="#8fa5bb" />
          <stop offset=".65" stopColor="#eef6ff" />
          <stop offset="1" stopColor="#617e9b" />
        </linearGradient>
        <linearGradient
          id={`${id}-b`}
          x1="70"
          y1="24"
          x2="50"
          y2="90"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#f6f8ff" />
          <stop offset=".4" stopColor="#acbed7" />
          <stop offset=".6" stopColor="#eef2ff" />
          <stop offset="1" stopColor="#667f9a" />
        </linearGradient>
        <linearGradient
          id={`${id}-c`}
          x1="16"
          y1="69"
          x2="75"
          y2="66"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#a3bcd0" />
          <stop offset=".3" stopColor="#f4fbff" />
          <stop offset=".65" stopColor="#b7c4de" />
          <stop offset="1" stopColor="#f7f7ff" />
        </linearGradient>
      </defs>
      <path
        className="ae-sail ae-sail-one"
        d="M13 72 42 17Q50 2 59 18L72 42 55 42 50 31 26 76Q21 85 14 80Q10 77 13 72Z"
        fill={monochrome ? "currentColor" : `url(#${id}-a)`}
      />
      <path
        className="ae-sail ae-sail-two"
        d="M59 18 88 72Q96 88 78 88H50L58 73H75L53 31Q47 21 53 16Q56 14 59 18Z"
        fill={monochrome ? "currentColor" : `url(#${id}-b)`}
      />
      <path
        className="ae-sail ae-sail-three"
        d="M78 88H20Q4 88 13 72L28 44 36 59 28 73H73Q85 73 86 80Q87 87 78 88Z"
        fill={monochrome ? "currentColor" : `url(#${id}-c)`}
      />
      {!monochrome && (
        <g stroke="#fff" strokeOpacity=".55" strokeWidth=".65">
          <path d="M15 73 44 18Q50 8 55 16" />
          <path d="m61 24 25 49q5 11-5 12" />
          <path d="M17 84h58q9 0 9-5" />
        </g>
      )}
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
