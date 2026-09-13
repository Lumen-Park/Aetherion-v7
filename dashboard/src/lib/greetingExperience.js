export const GREETING_STORAGE_KEY = "aetherion_greeting_presence_v1";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const moments = {
  dawn: {
    greeting: "Good morning",
    first: [
      "The day is a blank page. Give your first idea a little room.",
      "A quiet beginning. What would you like to set in motion?",
      "Start with a spark. We can shape the next step together.",
    ],
    opening: "A fresh morning",
  },
  morning: {
    greeting: "Good morning",
    first: [
      "Bring a little curiosity to the day ahead.",
      "Turn that first thought into something worth exploring.",
      "Every good idea starts somewhere. This can be your somewhere.",
    ],
    opening: "A morning full of possibility",
  },
  afternoon: {
    greeting: "Good afternoon",
    first: [
      "Make a little space for the idea you keep coming back to.",
      "A different perspective could change the rest of your day.",
      "Find the interesting question. Let the next idea follow.",
    ],
    opening: "A new angle for the afternoon",
  },
  evening: {
    greeting: "Good evening",
    first: [
      "Let the day settle. Give your next thought some room.",
      "A quieter moment can be the beginning of a bigger idea.",
      "Reflect, explore, or start something entirely unexpected.",
    ],
    opening: "A little room to explore this evening",
  },
  night: {
    greeting: "Good evening",
    first: [
      "A quiet space for a thought that deserves your attention.",
      "Capture a spark now. The next step can happen at your pace.",
      "No rush. A small idea is a good place to begin.",
    ],
    opening: "A quiet moment tonight",
  },
};

const returns = {
  brief: [
    ["Welcome back", "Another thought? There is room for a new direction."],
    ["Follow that spark", "Explore the idea that brought you back."],
    ["Good to see you again", "Pick up a thought, or take a different turn."],
  ],
  minutes: [
    ["Welcome back", "A little distance can reveal a fresh perspective."],
    ["A fresh thought awaits", "Bring the idea that stayed with you."],
    ["Good to see you again", "A short pause. A new possibility to explore."],
  ],
  hours: [
    ["A new moment, a new idea", "Start with what matters to you now."],
    ["Welcome back", "The day has moved on. Your next idea can start here."],
    [
      "Ready for a fresh perspective",
      "Revisit a thought, or begin somewhere new.",
    ],
  ],
  days: [
    ["A fresh start awaits", "Bring a new question. See where it takes you."],
    ["Good to see you again", "Some ideas grow with a little time away."],
    ["Welcome back", "A familiar space. A whole new set of possibilities."],
  ],
};

function validTimestamp(value) {
  return Number.isFinite(value) && value > 0;
}

export function returnKind(now, previousSeenAt) {
  if (!validTimestamp(previousSeenAt) || previousSeenAt > now) return "first";
  const elapsed = now - previousSeenAt;
  if (elapsed < MINUTE) return "brief";
  if (elapsed < HOUR) return "minutes";
  if (elapsed < DAY) return "hours";
  return "days";
}

export function localDaypart(now, timeZone) {
  const date = new Date(now);
  let hour = date.getHours();
  if (timeZone) {
    try {
      hour = Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone,
          hour: "numeric",
          hourCycle: "h23",
        }).format(date),
      );
    } catch {
      // An unavailable timezone falls back to the device's local clock.
    }
  }
  if (hour >= 5 && hour < 8) return "dawn";
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

export function createGreeting({
  now = Date.now(),
  previousSeenAt = null,
  sequence = 0,
  timeZone,
} = {}) {
  const moment = moments[localDaypart(now, timeZone)];
  const kind = returnKind(now, previousSeenAt);
  const index = Number.isSafeInteger(sequence) ? Math.abs(sequence) % 3 : 0;
  if (kind === "first") {
    return Object.freeze({
      greeting: moment.greeting,
      prompt: moment.first[index],
      kind,
    });
  }
  const [greeting, invitation] = returns[kind][index];
  return Object.freeze({
    greeting,
    prompt: `${moment.opening}. ${invitation}`,
    kind,
  });
}

export function readPresence(storage, now = Date.now()) {
  try {
    const raw = storage?.getItem(GREETING_STORAGE_KEY);
    if (!raw || raw.length > 512) return null;
    const value = JSON.parse(raw);
    if (
      value.version !== 1 ||
      !validTimestamp(value.lastSeenAt) ||
      value.lastSeenAt > now ||
      (value.leftAt !== null &&
        (!validTimestamp(value.leftAt) || value.leftAt > now)) ||
      !Number.isSafeInteger(value.sequence) ||
      value.sequence < 0
    )
      return null;
    return {
      lastSeenAt: value.lastSeenAt,
      leftAt: value.leftAt,
      sequence: value.sequence,
    };
  } catch {
    return null;
  }
}

// One store belongs to the page, not to an individual view. Route changes and
// React Strict Mode remounts must not count as time away from the application.
export function createGreetingStore({
  window: page,
  document: documentRef,
  storage,
  now = Date.now,
  timeZone,
  setInterval: schedule = globalThis.setInterval,
  clearInterval: unschedule = globalThis.clearInterval,
}) {
  const previous = readPresence(storage, now());
  let sequence = previous ? (previous.sequence + 1) % 1_000_000 : 0;
  let snapshot = createGreeting({
    now: now(),
    previousSeenAt: previous?.leftAt ?? previous?.lastSeenAt,
    sequence,
    timeZone,
  });
  let hasArrived = !documentRef.hidden;
  let absentSince = documentRef.hidden
    ? (previous?.leftAt ?? previous?.lastSeenAt ?? null)
    : null;
  let started = false;
  let timer = null;
  const listeners = new Set();

  const save = (leftAt = null) => {
    try {
      storage?.setItem(
        GREETING_STORAGE_KEY,
        JSON.stringify({ version: 1, lastSeenAt: now(), leftAt, sequence }),
      );
    } catch {
      // Greetings still work in this tab when local storage is unavailable.
    }
  };
  const stopHeartbeat = () => {
    if (timer !== null) unschedule(timer);
    timer = null;
  };
  const startHeartbeat = () => {
    stopHeartbeat();
    // This timestamp helps after an abrupt browser close. It never changes copy.
    timer = schedule(() => {
      if (!documentRef.hidden && absentSince === null) save();
    }, MINUTE);
  };
  const leave = () => {
    if (!hasArrived || absentSince !== null) return;
    absentSince = now();
    stopHeartbeat();
    save(absentSince);
  };
  const arrive = () => {
    if (documentRef.hidden || (hasArrived && absentSince === null)) return;
    if (hasArrived) sequence = (sequence + 1) % 1_000_000;
    snapshot = createGreeting({
      now: now(),
      previousSeenAt: absentSince,
      sequence,
      timeZone,
    });
    hasArrived = true;
    absentSince = null;
    save();
    startHeartbeat();
    for (const listener of listeners) listener();
  };
  const visibilityChanged = () => {
    if (documentRef.hidden) leave();
    else arrive();
  };
  const start = () => {
    if (started) return;
    started = true;
    documentRef.addEventListener("visibilitychange", visibilityChanged);
    page.addEventListener("pagehide", leave);
    page.addEventListener("pageshow", arrive);
    if (!documentRef.hidden) {
      save();
      startHeartbeat();
    }
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      start();
      // Keep the tiny page-level lifecycle across view changes, including views
      // with no greeting. Only actual page visibility controls presence.
      return () => listeners.delete(listener);
    },
    dispose() {
      stopHeartbeat();
      documentRef.removeEventListener("visibilitychange", visibilityChanged);
      page.removeEventListener("pagehide", leave);
      page.removeEventListener("pageshow", arrive);
      listeners.clear();
      started = false;
    },
  };
}
