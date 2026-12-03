// gfx.js — shared drawing helpers for show formats.

// Output video sizes. "tall" for phones (9:16), "wide" for TVs (16:9).
export const SHAPES = {
  tall: { w: 720, h: 1280 },
  wide: { w: 1280, h: 720 },
};

export const TV_FONT = '"Oswald", "Arial Narrow", "Roboto Condensed", Impact, sans-serif';
export const UI_FONT = '"Fredoka", "Nunito", system-ui, sans-serif';
export const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

export const now = () => performance.now() / 1000;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, k) => a + (b - a) * k;
export const easeOutCubic = (k) => 1 - Math.pow(1 - k, 3);
export const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const easeOutBack = (k) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// A tiny scratch context for measuring text.
export const MEASURE = makeCanvas(8, 8).getContext('2d');

export function font(ctx, size, weight = 700, family = TV_FONT) {
  ctx.font = `${weight} ${size}px ${family}`;
}

// Rounded-rectangle path (call fill/stroke after).
export function rr(ctx, x, y, w, h, r) {
  const q = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

// Shrink text until it fits maxW (down to minSize), then trim with "…".
// Returns { text, size, width, weight, family }.
export function fitText(text, maxW, size, minSize = Math.round(size * 0.6), weight = 700, family = TV_FONT) {
  const m = MEASURE;
  let s = size;
  font(m, s, weight, family);
  while (s > minSize && m.measureText(text).width > maxW) {
    s -= 2;
    font(m, s, weight, family);
  }
  const t = trimToWidth(text, maxW);
  return { text: t, size: s, width: m.measureText(t).width, weight, family };
}

// Trim with "…" until it fits (uses whatever font MEASURE currently has).
function trimToWidth(text, maxW) {
  const m = MEASURE;
  if (m.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && m.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

// Word-wrap into at most maxLines lines. Returns { lines, width }.
export function wrapText(text, maxW, size, maxLines = 2, weight = 500, family = UI_FONT) {
  const m = MEASURE;
  font(m, size, weight, family);
  const lines = [];
  let cur = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const test = cur ? `${cur} ${word}` : word;
    if (!cur || m.measureText(test).width <= maxW) cur = test;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  let out = lines.slice(0, maxLines);
  if (lines.length > maxLines) out[maxLines - 1] = trimToWidth(out[maxLines - 1] + '…', maxW);
  out = out.map((l) => trimToWidth(l, maxW));
  const width = Math.max(0, ...out.map((l) => m.measureText(l).width));
  return { lines: out, width };
}

// Pre-draw an emoji into a little square canvas (drawing sprites is much faster than text).
export function emojiSprite(ch, size = 112) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  g.font = `${Math.round(size * 0.82)}px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, size / 2, size / 2 + size * 0.04);
  return c;
}

// An on/off animation that can reverse mid-way. value(t) goes 0→1 (on) or 1→0 (off), linear.
export class Toggle {
  constructor(dur = 0.5) {
    this.dur = dur;
    this.on = false;
    this.from = 0;
    this.t0 = -Infinity;
  }
  value(t) {
    if (t <= this.t0) return this.from;
    const target = this.on ? 1 : 0;
    const k = Math.min(1, (t - this.t0) / this.dur);
    return this.from + (target - this.from) * k;
  }
  set(on, t) {
    if (on === this.on) return;
    this.from = this.value(t);
    this.on = on;
    this.t0 = t;
  }
  snap(on) {
    this.on = on;
    this.from = on ? 1 : 0;
    this.t0 = -Infinity;
  }
  replay(t) {
    this.on = true;
    this.from = 0;
    this.t0 = t;
  }
}

// Repeatable random numbers so prerendered scenery looks the same every time.
export function seededRandom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
