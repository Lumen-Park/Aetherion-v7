// Where the browser keeps this device's key. localStorage can't hold one.

const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open("asch-identity", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("device");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const run = async (mode, action) => {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const change = db.transaction("device", mode);
      const request = action(change.objectStore("device"));
      change.oncomplete = () => resolve(request.result);
      change.onerror = () => reject(change.error);
    });
  } finally {
    db.close();
  }
};

/** { key, secret, name }, or null if this browser has no key. */
export const loadDevice = async () => {
  try {
    return (await run("readonly", (store) => store.get("me"))) || null;
  } catch {
    return null; // private windows of some browsers
  }
};
export const saveDevice = async (device) => {
  await run("readwrite", (store) => store.put(device, "me"));
  // ask the browser not to clean it up when the disk is full
  await navigator.storage?.persist?.().catch(() => {});
};
export const forgetDevice = () =>
  run("readwrite", (store) => store.delete("me"));
