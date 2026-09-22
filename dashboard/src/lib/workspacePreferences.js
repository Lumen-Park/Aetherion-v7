export const PREFERENCES_KEY = "aetherion_device_preferences_v1";
export const defaultPreferences = Object.freeze({
  appearance: "midnight",
  textSize: "comfortable",
  motion: true,
  speechRate: 1,
  speechLanguage: "auto",
  memoryEnabled: false,
});
export function normalizePreferences(value = {}) {
  const data = value && typeof value === "object" ? value : {};
  return {
    appearance: ["midnight", "contrast"].includes(data.appearance)
      ? data.appearance
      : "midnight",
    textSize: ["comfortable", "large"].includes(data.textSize)
      ? data.textSize
      : "comfortable",
    motion: typeof data.motion === "boolean" ? data.motion : true,
    memoryEnabled: data.memoryEnabled === true,
    speechRate: [0.8, 1, 1.2].includes(data.speechRate) ? data.speechRate : 1,
    speechLanguage: [
      "auto",
      "en-US",
      "en-GB",
      "hi-IN",
      "es-ES",
      "fr-FR",
      "de-DE",
      "pt-BR",
      "ja-JP",
    ].includes(data.speechLanguage)
      ? data.speechLanguage
      : "auto",
  };
}
export function readPreferences(storage) {
  try {
    return normalizePreferences(JSON.parse(storage.getItem(PREFERENCES_KEY)));
  } catch {
    return { ...defaultPreferences };
  }
}
