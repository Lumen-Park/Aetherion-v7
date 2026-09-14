import { useSyncExternalStore } from "react";
import {
  defaultPreferences,
  normalizePreferences,
  readPreferences,
  PREFERENCES_KEY,
} from "../lib/workspacePreferences";
let current = (() => {
  try {
    return readPreferences(window.localStorage);
  } catch {
    return { ...defaultPreferences };
  }
})();
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener());
if (typeof window !== "undefined")
  window.addEventListener("storage", (event) => {
    if (event.key === PREFERENCES_KEY || event.key === null) {
      try {
        current = readPreferences(window.localStorage);
      } catch {
        current = { ...defaultPreferences };
      }
      emit();
    }
  });
export function updateWorkspacePreferences(update) {
  current = normalizePreferences({ ...current, ...update });
  let persisted = true;
  try {
    window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(current));
  } catch {
    persisted = false;
  }
  emit();
  return persisted;
}
export default function useWorkspacePreferences() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => defaultPreferences,
  );
}
