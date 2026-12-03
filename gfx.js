// gfx.js — shared drawing helpers for show formats.

// Output video size: portrait 9:16.
export const W = 720;
export const H = 1280;

export const TV_FONT = '"Oswald", "Arial Narrow", "Roboto Condensed", Impact, sans-serif';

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
// Returns { text, size, width, weight }.
export function fitText(text, maxW, size, minSize = Math.round(size * 0.6), weight = 700) {
  const m = MEASURE;
  let s = size;
  font(m, s, weight);
  while (s > minSize && m.measureText(text).width > maxW) {
    s -= 2;
    font(m, s, weight);
  }
  let t = text;
  if (m.measureText(t).width > maxW) {
    while (t.length > 1 && m.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    t = t.trimEnd() + '…';
  }
  return { text: t, size: s, width: m.measureText(t).width, weight };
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
