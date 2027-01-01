// The Aetherion mark: seven seats around you. Copied from
// dashboard/src/lib/seats.js, because the phone app is built on its own.
const CENTER_X = 50;
const CENTER_Y = 66;
const INNER = 23;
const OUTER = 44;
const START = 190; // a bit more than half a circle looks less like a rainbow
const SWEEP = 200;
const GAP = 5.5;

const point = (radius, degrees) => {
  const angle = (degrees * Math.PI) / 180;
  return [
    (CENTER_X + radius * Math.cos(angle)).toFixed(2),
    (CENTER_Y - radius * Math.sin(angle)).toFixed(2),
  ].join(' ');
};

/** SVG path for every seat, left to right, in the VIEW_BOX. */
export function seatPaths(count = 7) {
  const step = SWEEP / count;
  // the gap is the same width at both ends, so seats have parallel sides
  const inner = (GAP / 2) * (OUTER / INNER) * 0.8;
  const outer = GAP / 2;
  return Array.from({ length: count }, (_, i) => {
    const from = START - i * step;
    const to = from - step;
    return [
      `M${point(INNER, from - inner)}`,
      `L${point(OUTER, from - outer)}`,
      `A${OUTER} ${OUTER} 0 0 1 ${point(OUTER, to + outer)}`,
      `L${point(INNER, to + inner)}`,
      `A${INNER} ${INNER} 0 0 0 ${point(INNER, from - inner)}Z`,
    ].join('');
  });
}

export const YOU = { cx: CENTER_X, cy: CENTER_Y, r: 10.5 };
export const VIEW_BOX = '5 21 90 56.5';
