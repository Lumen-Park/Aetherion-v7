import { useSyncExternalStore } from "react";
import { getTheme, onTheme } from "../lib/theme";

/** What you picked (`choice`), what you see (`look`), and if it's light or
 * dark (`mode`). */
export default function useTheme() {
  return useSyncExternalStore(onTheme, getTheme);
}
