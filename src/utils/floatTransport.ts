// One-hand buttons: a second set of the transport buttons, faint, at the side of the script
// (when the phone is held in one hand, the bottom row needs a bent thumb). Pure placement maths only;
// what the buttons do lives in components/TransportButtons.tsx, shared with the bottom row.
// Taken from the script app, where it was checked with real touches on the phone on 2026-12-08.

// Saved setting (roleplay_float_side). Off by default: a PC does not need it, and once turned on
// on a phone it stays on that phone.
export const FLOAT_SIDES = ['off', 'left', 'right'] as const;
export type FloatSide = (typeof FLOAT_SIDES)[number];
export const DEFAULT_FLOAT_SIDE: FloatSide = 'off';
export const FLOAT_SIDE_LABEL: Record<FloatSide, string> = { off: '끔', left: '왼쪽', right: '오른쪽' };
export const normalizeFloatSide = (v: unknown): FloatSide =>
  (FLOAT_SIDES as readonly unknown[]).includes(v) ? (v as FloatSide) : DEFAULT_FLOAT_SIDE;

// Height (roleplay_float_top): where the middle of the set sits, as % of the script area from its top.
export const FLOAT_TOP_MIN = 10;
export const FLOAT_TOP_MAX = 90;
export const FLOAT_TOP_STEP = 5;
export const DEFAULT_FLOAT_TOP = 60;
export const clampFloatTop = (v: unknown): number => {
  const n = parseFloat(String(v));
  if (!Number.isFinite(n)) return DEFAULT_FLOAT_TOP;
  return Math.min(FLOAT_TOP_MAX, Math.max(FLOAT_TOP_MIN, Math.round(n)));
};

// Top to bottom: the often-pressed prev / play / next in the middle (easiest for the thumb),
// the two less-used ones at the ends.
export const FLOAT_ORDER = ['analysis', 'prev', 'play', 'next', 'repeat'] as const;
export type TransportKind = (typeof FLOAT_ORDER)[number];

export const FLOAT_SIZE = 44;       // one button (px)
export const FLOAT_SIZE_MIN = 30;   // never smaller than this, even when room is short
export const FLOAT_GAP = 8;
export const FLOAT_GAP_TIGHT = 4;
// Invisible margin around the buttons (px): a slightly missed press goes to the nearest button
// instead of the line underneath.
export const FLOAT_HIT_PAD = 6;
// From the buttons to the edge of the script area (px), clear of the phone's edge swipe handles.
export const FLOAT_EDGE = 10;

// Strength (roleplay_float_alpha, %): faint enough to read the script through. A press does not
// change it (it used to turn 95% solid while pressed, which hid the words behind for that moment).
// Above 60% the buttons hide the words underneath.
export const FLOAT_ALPHA_MIN = 10;
export const FLOAT_ALPHA_MAX = 60;
export const FLOAT_ALPHA_STEP = 10;
export const DEFAULT_FLOAT_ALPHA = 20;
export const clampFloatAlpha = (v: unknown): number => {
  const n = parseFloat(String(v));
  if (!Number.isFinite(n)) return DEFAULT_FLOAT_ALPHA;
  const stepped = Math.round(n / FLOAT_ALPHA_STEP) * FLOAT_ALPHA_STEP;
  return Math.min(FLOAT_ALPHA_MAX, Math.max(FLOAT_ALPHA_MIN, stepped));
};

// Margins inside the script area. The bottom one keeps clear of the progress line on top of the bottom row.
const EDGE_TOP = 8;
const EDGE_BOTTOM = 20;

// Where the set goes (top, px) and how big, from the script area height and the chosen height.
// When the area is short, the gaps and then the buttons shrink, and the set never leaves the area.
export function placeFloat({ areaH, topPct, count = FLOAT_ORDER.length }: { areaH: number; topPct: unknown; count?: number }) {
  const room = areaH - EDGE_TOP - EDGE_BOTTOM;
  const need = (size: number, gap: number) => count * size + (count - 1) * gap;
  let size = FLOAT_SIZE;
  let gap = FLOAT_GAP;
  if (need(size, gap) > room) {
    gap = FLOAT_GAP_TIGHT;
    size = Math.max(FLOAT_SIZE_MIN, Math.min(FLOAT_SIZE, Math.floor((room - (count - 1) * gap) / count)));
  }
  const height = need(size, gap);
  const center = (areaH * clampFloatTop(topPct)) / 100;
  const maxTop = Math.max(EDGE_TOP, areaH - EDGE_BOTTOM - height);
  const top = Math.round(Math.min(maxTop, Math.max(EDGE_TOP, center - height / 2)));
  return { top, size, gap, height };
}
