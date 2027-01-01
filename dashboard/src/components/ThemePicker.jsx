import React from "react";
import { Palette } from "lucide-react";
import useTheme from "../hooks/useTheme";
import { chooseTheme, THEMES } from "../lib/theme";

/** White, cream, navy, black, or the same as your device. */
export default function ThemePicker({ className = "" }) {
  const { choice } = useTheme();
  return (
    <label className={`theme-picker ${className}`}>
      <Palette size={19} strokeWidth={1.7} aria-hidden="true" />
      <span className="sr-only">Colours</span>
      <select
        value={choice}
        onChange={(event) => chooseTheme(event.target.value)}
      >
        {Object.entries(THEMES).map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
