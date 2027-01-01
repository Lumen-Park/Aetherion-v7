// The colours you picked. index.html does the first bit of this too, so the page
// doesn't flash in the wrong colours.
export const THEME_KEY = "asch.theme";
export const THEMES = {
  system: "Same as device",
  white: "White",
  cream: "Cream",
  navy: "Navy",
  black: "Black",
};

/** What the page looks like, from what you picked and what the device uses. */
export const resolveLook = (choice, deviceIsLight) => {
  if (choice !== "system" && Object.hasOwn(THEMES, choice)) return choice;
  return deviceIsLight ? "white" : "navy";
};

/** Black logo on light pages, silver on dark ones. */
export const modeOf = (look) =>
  look === "white" || look === "cream" ? "light" : "dark";

const device =
  typeof matchMedia === "function"
    ? matchMedia("(prefers-color-scheme: light)")
    : null;
const listeners = new Set();
let now = { choice: "system", look: "navy", mode: "dark" };

function apply(choice) {
  const look = resolveLook(choice, device?.matches);
  now = { choice, look, mode: modeOf(look) };
  const page = document.documentElement;
  page.dataset.theme = now.mode;
  page.dataset.look = look;
  // the bar around the page on phones
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute(
      "content",
      getComputedStyle(page).getPropertyValue("--deep").trim() || "#07101e",
    );
  listeners.forEach((tell) => tell());
}

function read() {
  let choice;
  try {
    choice = localStorage.getItem(THEME_KEY);
  } catch {
    // storage is blocked, so follow the device
  }
  apply(Object.hasOwn(THEMES, choice) ? choice : "system");
}

export const getTheme = () => now;

export function chooseTheme(choice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    // then it's only for now
  }
  apply(choice);
}

export function onTheme(tell) {
  listeners.add(tell);
  return () => listeners.delete(tell);
}

if (typeof document !== "undefined") {
  read();
  device?.addEventListener("change", () => apply(now.choice));
  // you changed it in another tab
  addEventListener("storage", (event) => {
    if (event.key === THEME_KEY || event.key === null) read();
  });
}
