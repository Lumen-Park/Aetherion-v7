import React from "react";
import feather from "../brand/feather.webp";
import featherLight from "../brand/feather-light.webp";
import wordmark from "../brand/wordmark.webp";
import wordmarkLight from "../brand/wordmark-light.webp";
import useTheme from "../hooks/useTheme";
import "./brand.css";

/** The shield with the blue feather, silver in the dark and black in the light. The feather is the one who disagrees. */
export default function BrandMark({
  size = 36,
  active = false,
  className = "",
  label = "",
}) {
  const { mode } = useTheme();
  return (
    <img
      src={mode === "light" ? featherLight : feather}
      alt={label}
      width={Math.round(size * 0.833)}
      height={size}
      draggable="false"
      className={`ae-mark ${active ? "ae-mark-active" : ""} ${className}`}
    />
  );
}

export function BrandLockup({ size = 38, className = "" }) {
  const { mode } = useTheme();
  return (
    <span className={`ae-lockup ${className}`}>
      <BrandMark size={size} />
      <img
        src={mode === "light" ? wordmarkLight : wordmark}
        alt="Asch"
        className="ae-wordmark"
      />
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
