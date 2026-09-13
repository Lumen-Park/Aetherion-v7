import { useRef, useSyncExternalStore } from "react";
import { createGreetingStore } from "../lib/greetingExperience.js";

const serverSnapshot = Object.freeze({
  greeting: "Welcome",
  prompt: "A little curiosity can become something remarkable.",
  kind: "first",
});
const serverStore = {
  getSnapshot: () => serverSnapshot,
  subscribe: () => () => {},
};
let pageStore;

function getPageStore() {
  if (typeof window === "undefined" || typeof document === "undefined")
    return serverStore;
  if (!pageStore) {
    let storage;
    try {
      storage = window.localStorage;
    } catch {
      // Private browsing can deny even accessing the storage property.
    }
    pageStore = createGreetingStore({ window, document, storage });
  }
  return pageStore;
}

export default function useGreetingExperience({ freeze = false } = {}) {
  const store = getPageStore();
  const greeting = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    serverStore.getSnapshot,
  );
  const displayed = useRef(greeting);
  // A real return may update the store while a draft is present. Keep the
  // displayed invitation steady until the form or composer is clear again.
  if (!freeze) displayed.current = greeting;
  return displayed.current;
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => pageStore?.dispose());
}
