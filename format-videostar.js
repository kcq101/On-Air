// format-videostar.js — VIDEO STAR show format (a parody video channel).
// Same interface as format-news.js: { id, name, emoji, color, create(settings, sfx, shape) }.

import {
  UI_FONT, clamp, easeOutCubic, easeOutBack, makeCanvas, rr, font, fitText, wrapText,
  emojiSprite, seededRandom, now,
} from './gfx.js';
import { DEFAULTS } from './settings.js';

const PINK = '#ff2e88';
const PURPLE = '#7b2ff7';
const YELLOW = '#ffd23f';
const WHITE = '#ffffff';
const CONFETTI = ['#ff2e88', '#ffd23f', '#3fd0ff', '#7bff6a', '#ffffff', '#b26bff'];
const SHOW_SECONDS = 60;

// Positions on the video. s = text/graphics scale for that shape.
const LAYOUTS = {
  tall: {
    w: 720, h: 1280, s: 1,
    top: { x: 20, y: 36, w: 680, h: 120 },
    avatar: { x: 88, y: 96, r: 46 },
    nameX: 152, nameY: 80, subsY: 124, nameMax: 300,
    subBtn: { cx: 584, cy: 96, w: 210, h: 70 },
    comments: { x: 20, maxW: 460, bottom: 1176, top: 700 },
    react: { x: 630, y: 1170, spread: 70, speed: 1 },
    barY: 1250,
    bannerY: 330, bannerMax: 600,
    room: {
      ring: { x: 360, y: 480, r: 255 },
      heart: { x: 100, y: 360, size: 70 },
      star: { x: 630, y: 350, r: 58 },
      lights: { end: 196, mid: 270 },
      toys: { x: 0, y: 640, w: 170 },
      books: { x: 550, y: 720, w: 170 },
      floorY: 1040,
    },
  },
  wide: {
    w: 1280, h: 720, s: 0.85,
    top: { x: 20, y: 18, w: 620, h: 104 },
    avatar: { x: 74, y: 70, r: 40 },
    nameX: 128, nameY: 54, subsY: 93, nameMax: 290,
    subBtn: { cx: 538, cy: 70, w: 180, h: 60 },
    comments: { x: 872, maxW: 388, bottom: 650, top: 150 },
    react: { x: 120, y: 650, spread: 90, speed: 0.75 },
    barY: 698,
    bannerY: 240, bannerMax: 720,
    room: {
      ring: { x: 640, y: 330, r: 225 },
      heart: { x: 200, y: 250, size: 60 },
      star: { x: 1120, y: 92, r: 48 },
      lights: { end: 150, mid: 205 },
      toys: { x: 0, y: 450, w: 230 },
      books: { x: 1060, y: 330, w: 220 },
      floorY: 560,
    },
  },
};

// Subscribers grow from 1,000 to 1,000,000 in about 52 seconds (one recording), with parties
// along the way. In Free Play it keeps going, more slowly, all the way to 1 BILLION.
const START_SUBS = 1000;
const GROWTH = Math.log(1000) / 52;
const MAX_SUBS = 9_999_999_999;
const MILESTONES = [
  { n: 10_000, label: '10K' },
  { n: 100_000, label: '100K' },
  { n: 1_000_000, label: '1 MILLION' },
  { n: 10_000_000, label: '10 MILLION' },
  { n: 100_000_000, label: '100 MILLION' },
  { n: 1_000_000_000, label: '1 BILLION' },
];

const DOG_LINES = ['Woof woof! 🐶', 'Bark bark bark!!', 'Can I have a treat? 🦴'];
const CAT_LINES = ['Meow 😺', 'Purrrrr', 'I approve. 🐱'];

export default {
  id: 'star',
  name: 'Video Star',
  emoji: '⭐',
  color: '#ff2e88',
  create(settings, sfx, shape = 'tall') {
    return new VideoStar(settings, sfx, LAYOUTS[shape] || LAYOUTS.tall);
  },
};

class VideoStar {
  constructor(settings, sfx, L) {
    this.sfx = sfx;
    this.L = L;
    this.bg = renderRoom(L);
    this.sprites = { thumb: emojiSprite('👍'), heart: emojiSprite('❤️'), laugh: emojiSprite('😂'), star: emojiSprite('⭐') };
    this.applySettings(settings);
    this.reset(now());

    this.buttons = [
      { id: 'subscribe', emoji: '🔔', label: 'SUBSCRIBE', color: PINK, tap: () => this.subscribe() },
      { id: 'like', emoji: '❤️', label: 'LIKE', color: PURPLE, tap: () => this.like() },
    ];
  }

  applySettings(settings) {
    const { s, nameMax, subBtn } = this.L;
    const d = DEFAULTS.star;
    const st = { ...d, ...(settings.star || {}) };
    const channel = String(st.channel || '').trim() || d.channel;
    this.channel = fitText(channel, nameMax, 40 * s, 26 * s, 700, UI_FONT);
    this.initial = (Array.from(channel)[0] || '★').toUpperCase();
    const clean = (list, fallback) => {
      const out = (Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter(Boolean);
      return out.length ? out : fallback;
    };
    this.names = clean(st.commenters, d.commenters);
    this.lines = clean(st.comments, d.comments);
    this.subFit = {
      on: fitText('SUBSCRIBED ✓', subBtn.w - 28 * s, 28 * s, 16 * s, 700, UI_FONT),
      off: fitText('SUBSCRIBE', subBtn.w - 28 * s, 30 * s, 16 * s, 700, UI_FONT),
    };
  }

  reset(t) {
    this.t0 = t;
    this.lastT = t;
    this.subs = START_SUBS;
    this.milestone = 0;
    this.banner = null;
    this.subPopT = -10;
    this.subscribedUntil = -10;
    this.comments = [];
    this.nextComment = t + 0.8;
    this.nextReact = t + 0.4;
    this.reactions = [];
    this.confetti = [];
    this.recentNames = [];
    this.recentLines = [];
  }

  start(t) { this.reset(t); }
  onRecordStart(t) { this.reset(t); }

  // ------------------------------------------------------------ actions

  subscribe() {
    const t = now();
    this.subPopT = t;
    this.subscribedUntil = t + 2.5;
    this.subs = Math.min(this.subs * 1.3, MAX_SUBS);
    this.burst(this.L.subBtn.cx, this.L.subBtn.cy, 45, t, false);
    this.sfx && this.sfx.ding();
  }

  like() {
    const t = now();
    for (let i = 0; i < 14; i++) this.spawnReaction(t + i * 0.045, i % 2 ? 'heart' : 'thumb', true);
    this.sfx && this.sfx.sparkle();
  }

  // ------------------------------------------------------------ simulation

  update(t) {
    const dt = clamp(t - this.lastT, 0, 0.1);
    this.lastT = t;

    // Subscribers climb: fast to 1M, then doubling about every 16 s up to 1B, then slowly.
    if (this.subs < 1e6) this.subs *= Math.exp(GROWTH * dt);
    else if (this.subs < 1e9) this.subs *= Math.exp((GROWTH / 3) * dt);
    else this.subs += 2e6 * dt;
    this.subs = Math.min(this.subs, MAX_SUBS);
    while (this.milestone < MILESTONES.length && this.subs >= MILESTONES[this.milestone].n) {
      this.celebrate(MILESTONES[this.milestone].label, t);
      this.milestone++;
    }

    if (t >= this.nextComment) {
      this.addComment(t);
      this.nextComment = t + 1.6 + Math.random() * 1.4;
    }
    if (t >= this.nextReact) {
      this.spawnReaction(t);
      this.nextReact = t + 0.35 + Math.random() * 0.55;
    }

    this.reactions = this.reactions.filter((r) => t - r.born < r.life);
    for (const c of this.confetti) {
      c.vy += 900 * this.L.s * dt;
      c.vx *= 1 - 0.6 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
    }
    this.confetti = this.confetti.filter((c) => t - c.born < c.life && c.y < this.L.h + 40);
  }

  celebrate(label, t) {
    this.banner = { text: `🎉 ${label} SUBSCRIBERS! 🎉`, born: t };
    this.burst(this.L.w / 2, this.L.bannerY, 90, t, true);
    this.sfx && this.sfx.fanfare();
  }

  burst(x, y, count, t, wide) {
    const { s } = this.L;
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * (wide ? 2.8 : 2.2);
      const sp = (300 + Math.random() * (wide ? 700 : 500)) * s;
      this.confetti.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
        w: (10 + Math.random() * 8) * s, h: (16 + Math.random() * 10) * s,
        color: CONFETTI[i % CONFETTI.length], born: t, life: 1.8 + Math.random() * 0.8,
      });
    }
    if (this.confetti.length > 260) this.confetti.splice(0, this.confetti.length - 260);
  }

  spawnReaction(t, kind, big = false) {
    const { react, s } = this.L;
    const pool = ['thumb', 'heart', 'heart', 'thumb', 'laugh', 'star'];
    const k = kind || pool[Math.floor(Math.random() * pool.length)];
    this.reactions.push({
      sprite: this.sprites[k],
      born: t,
      life: 2.4 + Math.random() * 0.6,
      x0: react.x + (Math.random() - 0.5) * react.spread * (big ? 1.7 : 1),
      speed: (230 + Math.random() * 120) * react.speed,
      amp: (14 + Math.random() * 22) * s,
      phase: Math.random() * 6.28,
      size: ((big ? 84 : 64) + Math.random() * 22) * s,
    });
  }

  addComment(t) {
    const { s, comments } = this.L;
    const name = pickFresh(this.names, this.recentNames, 3);
    let text;
    if (/dog|pup/i.test(name)) text = DOG_LINES[Math.floor(Math.random() * DOG_LINES.length)];
    else if (/cat|kitt/i.test(name)) text = CAT_LINES[Math.floor(Math.random() * CAT_LINES.length)];
    else text = pickFresh(this.lines, this.recentLines, 4);

    const textMax = comments.maxW - 120 * s;
    const nameFit = fitText(name, textMax, 24 * s, 18 * s, 700, UI_FONT);
    const wrap = wrapText(text, textMax, 28 * s, 2, 500, UI_FONT);
    const w = Math.min(comments.maxW, Math.max(nameFit.width, wrap.width) + 104 * s);
    const h = (54 + wrap.lines.length * 34) * s;
    this.comments.push({
      name: nameFit, lines: wrap.lines, w, h, born: t,
      color: colorFor(name), initial: (Array.from(name)[0] || '?').toUpperCase(),
    });
    if (this.comments.length > 7) this.comments.shift();
  }

  // ------------------------------------------------------------ drawing

  drawBack(g, t) {
    this.update(t);
    g.drawImage(this.bg, 0, 0);
  }

  drawFront(g, t) {
    this.drawComments(g, t);
    this.drawReactions(g, t);
    this.drawTopBar(g, t);
    this.drawProgress(g, t);
    this.drawBanner(g, t);
    this.drawConfetti(g, t);
  }

  drawTopBar(g, t) {
    const { s, top, avatar: av, nameX, nameY, subsY, nameMax } = this.L;
    g.save();
    rr(g, top.x, top.y, top.w, top.h, 30 * s);
    g.fillStyle = 'rgba(15,5,35,0.62)';
    g.fill();

    // Avatar with a gradient ring
    const ring = g.createLinearGradient(av.x - av.r, av.y - av.r, av.x + av.r, av.y + av.r);
    ring.addColorStop(0, PINK);
    ring.addColorStop(1, YELLOW);
    g.fillStyle = ring;
    g.beginPath();
    g.arc(av.x, av.y, av.r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PURPLE;
    g.beginPath();
    g.arc(av.x, av.y, av.r - 6 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = WHITE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    font(g, 44 * s, 700, UI_FONT);
    g.fillText(this.initial, av.x, av.y + 2 * s);

    // Channel name + subscribers
    g.textAlign = 'left';
    font(g, this.channel.size, 700, UI_FONT);
    g.fillText(this.channel.text, nameX, nameY);
    const subText = `${Math.floor(this.subs).toLocaleString('en-US')} subscribers`;
    font(g, 26 * s, 500, UI_FONT);
    const tw = g.measureText(subText).width;
    if (tw > nameMax) font(g, Math.floor((26 * s * nameMax) / tw), 500, UI_FONT); // big numbers: shrink
    g.fillStyle = 'rgba(255,255,255,0.82)';
    g.fillText(subText, nameX, subsY);

    this.drawSubButton(g, t);
    g.restore();
  }

  drawSubButton(g, t) {
    const { s, subBtn } = this.L;
    const age = t - this.subPopT;
    const subscribed = t < this.subscribedUntil;
    let k = 1 + 0.035 * Math.sin(t * 4); // gentle "tap me" pulse
    if (age >= 0 && age < 1.2) k = 1 + 0.32 * Math.exp(-age * 6) * Math.cos(age * 20);
    const { cx, cy, w, h } = subBtn;

    // Ring burst on tap
    if (age >= 0 && age < 0.5) {
      g.strokeStyle = `rgba(255,210,63,${1 - age / 0.5})`;
      g.lineWidth = 6 * s;
      g.beginPath();
      g.arc(cx, cy, (50 + age * 260) * s, 0, Math.PI * 2);
      g.stroke();
    }

    g.save();
    g.translate(cx, cy);
    g.scale(k, k);
    rr(g, -w / 2, -h / 2, w, h, h / 2);
    g.fillStyle = subscribed ? '#4b4660' : PINK;
    g.fill();
    if (!subscribed) {
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.lineWidth = 3;
      g.stroke();
    }
    const f = subscribed ? this.subFit.on : this.subFit.off;
    font(g, f.size, 700, UI_FONT);
    g.fillStyle = WHITE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(f.text, 0, 2 * s);
    g.restore();
  }

  drawComments(g, t) {
    const list = this.comments;
    if (!list.length) return;
    const { s, comments: C } = this.L;
    const gap = 12 * s;
    const newest = list[list.length - 1];
    const p = easeOutCubic(clamp((t - newest.born) / 0.35, 0, 1));
    // The whole stack slides up as the newest comment arrives.
    let bottom = C.bottom + (1 - p) * (newest.h + gap);
    const fade = 70 * s;
    g.save();
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      const top = bottom - c.h;
      let alpha = i === list.length - 1 ? p : 1;
      alpha *= clamp((top - (C.top - fade)) / fade, 0, 1); // fade out at the top
      if (alpha > 0.01) this.drawComment(g, c, C.x, top, alpha);
      bottom = top - gap;
      if (bottom < C.top - fade - 10) break;
    }
    g.restore();
  }

  drawComment(g, c, x, y, alpha) {
    const { s } = this.L;
    g.globalAlpha = alpha;
    rr(g, x, y, c.w, c.h, 24 * s);
    g.fillStyle = 'rgba(20,8,45,0.66)';
    g.fill();
    // avatar
    g.fillStyle = c.color;
    g.beginPath();
    g.arc(x + 40 * s, y + 40 * s, 25 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = WHITE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    font(g, 26 * s, 700, UI_FONT);
    g.fillText(c.initial, x + 40 * s, y + 42 * s);
    // name + text
    g.textAlign = 'left';
    font(g, c.name.size, 700, UI_FONT);
    g.fillStyle = YELLOW;
    g.fillText(c.name.text, x + 80 * s, y + 30 * s);
    font(g, 28 * s, 500, UI_FONT);
    g.fillStyle = WHITE;
    c.lines.forEach((line, i) => g.fillText(line, x + 80 * s, y + (64 + i * 34) * s));
    g.globalAlpha = 1;
  }

  drawReactions(g, t) {
    const baseY = this.L.react.y;
    for (const r of this.reactions) {
      const age = t - r.born;
      if (age < 0) continue;
      const k = age / r.life;
      const y = baseY - r.speed * age;
      const x = r.x0 + Math.sin(age * 3 + r.phase) * r.amp;
      const sz = r.size * (age < 0.22 ? easeOutBack(age / 0.22) : 1);
      g.globalAlpha = k > 0.7 ? clamp((1 - k) / 0.3, 0, 1) : 1;
      g.drawImage(r.sprite, x - sz / 2, y - sz / 2, sz, sz);
    }
    g.globalAlpha = 1;
  }

  drawProgress(g, t) {
    const { s, w: W, barY } = this.L;
    const elapsed = (t - this.t0) % SHOW_SECONDS;
    const k = elapsed / SHOW_SECONDS;
    const x0 = 24 * s;
    const x1 = W - 24 * s;
    const bh = 8 * s;
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.3)';
    rr(g, x0, barY, x1 - x0, bh, bh / 2);
    g.fill();
    g.fillStyle = PINK;
    rr(g, x0, barY, Math.max(bh, (x1 - x0) * k), bh, bh / 2);
    g.fill();
    g.beginPath();
    g.arc(x0 + (x1 - x0) * k, barY + bh / 2, 12 * s, 0, Math.PI * 2);
    g.fill();
    const sec = Math.floor(elapsed);
    font(g, 24 * s, 700, UI_FONT);
    g.fillStyle = WHITE;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 6;
    g.fillText(`▶ 0:${String(sec).padStart(2, '0')} / 1:00`, x1, barY - 24 * s);
    g.restore();
  }

  drawBanner(g, t) {
    const b = this.banner;
    if (!b) return;
    const { s, w: W, bannerY, bannerMax } = this.L;
    const age = t - b.born;
    if (age > 3) { this.banner = null; return; }
    if (!b.fit) b.fit = fitText(b.text, bannerMax, 46 * s, 28 * s, 700, UI_FONT);
    const k = easeOutBack(clamp(age / 0.4, 0, 1));
    const alpha = age > 2.5 ? clamp(1 - (age - 2.5) / 0.5, 0, 1) : 1;
    const w = b.fit.width + 70 * s;
    const h = 104 * s;
    g.save();
    g.globalAlpha = alpha;
    g.translate(W / 2, bannerY);
    g.rotate(-0.04);
    g.scale(k, k);
    rr(g, -w / 2, -h / 2, w, h, 30 * s);
    const gr = g.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, '#ffe46b');
    gr.addColorStop(1, '#ffad1f');
    g.fillStyle = gr;
    g.shadowColor = 'rgba(0,0,0,0.4)';
    g.shadowBlur = 20;
    g.fill();
    g.shadowBlur = 0;
    g.lineWidth = 5 * s;
    g.strokeStyle = WHITE;
    g.stroke();
    font(g, b.fit.size, 700, UI_FONT);
    g.fillStyle = '#3a0f6b';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(b.fit.text, 0, 3 * s);
    g.restore();
  }

  drawConfetti(g, t) {
    for (const c of this.confetti) {
      const left = c.life - (t - c.born);
      g.globalAlpha = clamp(left / 0.4, 0, 1);
      g.save();
      g.translate(c.x, c.y);
      g.rotate(c.rot);
      g.fillStyle = c.color;
      g.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * Math.abs(Math.cos(c.rot * 1.7)) + 2);
      g.restore();
    }
    g.globalAlpha = 1;
  }
}

// ------------------------------------------------------------ helpers & scenery

// Pick from a list without repeating any of the last `memory` picks (when possible).
function pickFresh(list, recent, memory) {
  const options = list.filter((x) => !recent.includes(x));
  const pool = options.length ? options : list;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  recent.push(pick);
  while (recent.length > Math.min(memory, list.length - 1)) recent.shift();
  return pick;
}

function colorFor(name) {
  const colors = ['#ff5c8a', '#3fa9ff', '#2ecc71', '#ff9f1c', '#b26bff', '#00c2b8', '#ff6b4a', '#e84393'];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return colors[h % colors.length];
}

function heartPath(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y + s * 0.35);
  g.bezierCurveTo(x - s * 0.9, y - s * 0.3, x - s * 0.45, y - s * 0.95, x, y - s * 0.45);
  g.bezierCurveTo(x + s * 0.45, y - s * 0.95, x + s * 0.9, y - s * 0.3, x, y + s * 0.35);
  g.closePath();
}

function starPath(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  g.closePath();
}

function neon(g, color, width, draw) {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.shadowColor = color;
  for (const blur of [30, 12]) {
    g.shadowBlur = blur;
    draw();
    g.stroke();
  }
  g.shadowBlur = 0;
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.lineWidth = width * 0.35;
  draw();
  g.stroke();
  g.restore();
}

// A creator's bedroom studio: LED strip, ring light, neon signs, shelves.
function renderRoom(L) {
  const { w: W, h: H, s, room: R } = L;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const rnd = seededRandom(11);

  const wall = g.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, '#24094f');
  wall.addColorStop(0.5, '#561a92');
  wall.addColorStop(1, '#9a2c7d');
  g.fillStyle = wall;
  g.fillRect(0, 0, W, H);

  // LED strip along the ceiling, washing the wall
  const led = g.createLinearGradient(0, 0, W, 0);
  led.addColorStop(0, '#29e6ff');
  led.addColorStop(0.5, '#8a5cff');
  led.addColorStop(1, '#ff3fa4');
  const band = H * 0.014;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = led;
  for (let i = 0; i < 24; i++) {
    g.globalAlpha = 0.05 * (1 - i / 24);
    g.fillRect(0, i * band, W, band);
  }
  g.restore();
  g.fillStyle = led;
  g.fillRect(0, 0, W, 12 * s);

  // Fairy lights
  const { end, mid } = R.lights;
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, end);
  g.quadraticCurveTo(W / 2, mid, W, end);
  g.stroke();
  const bulbs = Math.round(W / 50);
  for (let i = 0; i <= bulbs; i++) {
    const k = i / bulbs;
    const x = k * W;
    const y = (1 - k) * (1 - k) * end + 2 * (1 - k) * k * mid + k * k * end;
    const col = CONFETTI[i % CONFETTI.length];
    g.fillStyle = col;
    g.shadowColor = col;
    g.shadowBlur = 16;
    g.beginPath();
    g.arc(x, y + 8 * s, 7 * s, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // Ring light behind the star
  const { ring } = R;
  const glow = g.createRadialGradient(ring.x, ring.y, 60, ring.x, ring.y, ring.r * 1.35);
  glow.addColorStop(0, 'rgba(255,240,230,0.20)');
  glow.addColorStop(1, 'rgba(255,240,230,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.save();
  g.strokeStyle = '#fff4ea';
  g.lineWidth = 20 * s;
  g.shadowColor = 'rgba(255,250,240,0.95)';
  g.shadowBlur = 40;
  g.beginPath();
  g.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
  g.stroke();
  g.restore();

  // Neon signs
  neon(g, PINK, 9 * s, () => heartPath(g, R.heart.x, R.heart.y, R.heart.size));
  neon(g, YELLOW, 8 * s, () => starPath(g, R.star.x, R.star.y, R.star.r));

  // Shelves with toys and books
  const shelf = (x, y, w) => {
    g.fillStyle = '#2a0d4d';
    g.fillRect(x, y, w, 14 * s);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(x, y, w, 3);
  };
  const T = R.toys;
  shelf(T.x, T.y, T.w);
  [['#ff5c8a', 0.1, 40], ['#3fa9ff', 0.37, 34], ['#ffd23f', 0.6, 44]].forEach(([col, fx, sz]) => {
    g.fillStyle = col;
    rr(g, T.x + T.w * fx, T.y - sz * s, sz * s, sz * s, 6 * s);
    g.fill();
  });
  g.fillStyle = '#2ecc71';
  g.beginPath();
  g.arc(T.x + T.w * 0.88, T.y - 18 * s, 18 * s, 0, Math.PI * 2);
  g.fill();

  const B = R.books;
  shelf(B.x, B.y, B.w);
  let bx = B.x + 12;
  while (bx < B.x + B.w - 8) {
    const bw = (14 + rnd() * 12) * s;
    const bh = (50 + rnd() * 40) * s;
    g.fillStyle = CONFETTI[Math.floor(rnd() * CONFETTI.length)];
    g.globalAlpha = 0.85;
    g.fillRect(bx, B.y - bh, bw, bh);
    g.globalAlpha = 1;
    bx += bw + 3;
  }

  // Floor
  const floor = g.createLinearGradient(0, R.floorY, 0, H);
  floor.addColorStop(0, 'rgba(20,4,40,0)');
  floor.addColorStop(1, 'rgba(20,4,40,0.85)');
  g.fillStyle = floor;
  g.fillRect(0, R.floorY, W, H - R.floorY);
  return c;
}
