import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { modeOf, resolveLook } from "../src/lib/theme.js";

test("your choice wins, otherwise it follows the device", () => {
  assert.equal(resolveLook("cream", false), "cream");
  assert.equal(resolveLook("black", true), "black");
  assert.equal(resolveLook("system", true), "white");
  assert.equal(resolveLook("system", false), "navy");
  assert.equal(resolveLook("something old", false), "navy");
});

test("the black logo is only for light pages", () => {
  assert.deepEqual(["white", "cream", "navy", "black"].map(modeOf), [
    "light",
    "light",
    "dark",
    "dark",
  ]);
});

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const colors = (selector) => {
  const block = css.slice(css.indexOf(`${selector} {`)).split("}")[0];
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): (#\w{6});/g)].map((m) => [m[1], m[2]]),
  );
};
const brightness = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

test("you can read every text colour in every look", () => {
  const navy = colors(":root");
  const white = { ...navy, ...colors('\n[data-theme="light"]') };
  const looks = {
    navy,
    white,
    cream: { ...white, ...colors('[data-look="cream"]') },
    black: { ...navy, ...colors('[data-look="black"]') },
  };
  for (const [look, theme] of Object.entries(looks))
    for (const text of "ink muted brass feather yes maybe no".split(" "))
      for (const back of ["table", "deep", "raised"])
        assert.ok(
          contrast(theme[text], theme[back]) >= 4.5,
          `${look}: ${text} on ${back}`,
        );
});

test("components only use the named colours", () => {
  const folder = new URL("../src/components/", import.meta.url);
  for (const file of readdirSync(folder, { recursive: true }))
    if (file.endsWith(".css"))
      assert.doesNotMatch(
        readFileSync(new URL(file, folder), "utf8"),
        /#[0-9a-f]{3,8}\b(?=[^{}]*;)/i,
        file,
      );
});
