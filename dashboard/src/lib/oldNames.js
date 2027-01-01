// Asch used to be called Aetherion. Move what the browser saved under the old
// name, so nobody loses their login, chats or settings. main.jsx imports this
// before anything else, because other files read these when they load.
export function moveOldNames(storage) {
  const old = Object.keys(storage).filter((key) =>
    key.startsWith("aetherion_"),
  );
  for (const key of old) {
    const name = key.replace("aetherion_", "asch_");
    if (storage.getItem(name) === null) {
      const value = storage.getItem(key);
      storage.setItem(name, value.replaceAll("Aetherion Prime", "Asch Prime"));
    }
    storage.removeItem(key);
  }
}

try {
  moveOldNames(globalThis.localStorage);
  moveOldNames(globalThis.sessionStorage);
} catch {
  // the browser doesn't let us save anything, so there's nothing to move
}
