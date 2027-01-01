// Draws every icon file (web, desktop, mobile) from src/lib/seats.js.
// Needs playwright. Run it after changing the logo: node scripts/make-icons.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { seatPaths, VIEW_BOX, YOU } from "../src/lib/seats.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("../../", import.meta.url);

const mark = (attributes, ink = "#eaf0ec", brass = "#d9b25f") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW_BOX}" ${attributes}>` +
  `<path fill="${ink}" d="${seatPaths().join("")}"/>` +
  `<circle fill="${brass}" cx="${YOU.cx}" cy="${YOU.cy}" r="${YOU.r}"/></svg>`;

const GREEN = "#10231f";
const NONE = "transparent";
// size, width of the mark, background, round corners, one colour for it all
const files = {
  "dashboard/public/icon-192.png": [192, 0.66, GREEN, 0],
  "dashboard/public/icon-512.png": [512, 0.66, GREEN, 0],
  "aetherion-desktop/assets/icon.png": [1024, 0.64, GREEN, 0.22],
  "aetherion-mobile/assets/icon.png": [1024, 0.66, GREEN, 0],
  "aetherion-mobile/assets/adaptive-icon.png": [1024, 0.48, NONE, 0],
  "aetherion-mobile/assets/monochrome-icon.png": [1024, 0.48, NONE, 0, "#fff"],
  "aetherion-mobile/assets/splash-icon.png": [1024, 0.6, NONE, 0],
  "aetherion-mobile/assets/favicon.png": [64, 0.9, NONE, 0],
};

// this one has a background so you also see it on a white tab bar
writeFileSync(
  new URL("dashboard/public/aetherion-mark.svg", root),
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    `<rect width="100" height="100" rx="20" fill="${GREEN}"/>` +
    `${mark('x="11" y="14" width="78" height="72"')}</svg>\n`,
);

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, options] of Object.entries(files)) {
  const [size, width, color, corners, ink] = options;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center">
     <div style="display:grid;place-items:center;width:100vw;height:100vh;
       background:${color};border-radius:${size * corners}px">
     ${mark(`width="${size * width}"`, ink, ink)}</div>`,
  );
  const image = await page.screenshot({ omitBackground: true });
  writeFileSync(new URL(name, root), image);
}
await browser.close();
