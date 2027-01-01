import assert from 'node:assert/strict';
import test from 'node:test';
import { CHOICES, fonts, modeOf, palettes } from './src/theme.js';

const light = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

test('every choice has colours, and text has its fonts', () => {
  const looks = Object.keys(CHOICES).filter((id) => id !== 'system');
  assert.deepEqual(looks.toSorted(), Object.keys(palettes).toSorted());
  assert.deepEqual(looks.map(modeOf), ['light', 'light', 'dark', 'dark']);
  assert.deepEqual(Object.keys(fonts), ['title', 'body', 'bold']);
});

test('all looks have the same colours', () => {
  assert.deepEqual(Object.keys(palettes.white), Object.keys(palettes.navy));
});

test('you can read every text colour on every background', () => {
  const texts = ['ink', 'muted', 'brass', 'feather', 'yes', 'maybe', 'no'];
  for (const [mode, colors] of Object.entries(palettes))
    for (const text of texts)
      for (const back of ['table', 'deep', 'raised'])
        assert.ok(
          contrast(colors[text], colors[back]) >= 4.5,
          `${mode}: ${text} on ${back}`,
        );
});
