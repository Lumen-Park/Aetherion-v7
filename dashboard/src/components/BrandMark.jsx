import React from "react";
import feather from "../brand/feather.webp";
import wordmark from "../brand/wordmark.webp";
import "./brand.css";

/** The shield with the blue feather. The feather is the one who disagrees. */
export default function BrandMark({
  size = 36,
  active = false,
  className = "",
  label = "",
}) {
  return (
    <img
      src={feather}
      alt={label}
      width={Math.round(size * 0.833)}
      height={size}
      draggable="false"
      className={`ae-mark ${active ? "ae-mark-active" : ""} ${className}`}
    />
  );
}

export function BrandLockup({ size = 38, className = "" }) {
  return (
    <span className={`ae-lockup ${className}`}>
      <BrandMark size={size} />
      <img src={wordmark} alt="Asch" className="ae-wordmark" />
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
