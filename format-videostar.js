// format-videostar.js — VIDEO STAR show format (a parody video channel).
// Same interface as format-news.js: { id, name, emoji, color, create(settings, sfx) }.

import {
  W, H, UI_FONT, clamp, easeOutCubic, easeOutBack, makeCanvas, rr, font, fitText, wrapText,
  emojiSprite, seededRandom, now,
} from './gfx.js';
import { DEFAULTS } from './settings.js';

const PINK = '#ff2e88';
const PURPLE = '#7b2ff7';
const YELLOW = '#ffd23f';
const WHITE = '#ffffff';
const CONFETTI = ['#ff2e88', '#ffd23f', '#3fd0ff', '#7bff6a', '#ffffff', '#b26bff'];

// Layout (pixels on the 720x1280 video)
const TOP = { x: 20, y: 36, w: 680, h: 120 };
const AVATAR = { x: 88, y: 96, r: 46 };
const SUB_BTN = { cx: 584, cy: 96, w: 210, h: 70 };
const COMMENTS = { x: 20, maxW: 460, bottom: 1176, top: 700 };
const REACT = { x: 630, y: 1170 };
const BAR_Y = 1250;
const SHOW_SECONDS = 60;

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
  create(settings, sfx) {
    return new VideoStar(settings, sfx);
  },
};

class VideoStar {
  constructor(settings, sfx) {
    this.sfx = sfx;
    this.bg = renderRoom();
    this.sprites = { thumb: emojiSprite('👍'), heart: emojiSprite('❤️'), laugh: emojiSprite('😂'), star: emojiSprite('⭐') };
    this.applySettings(settings);
    this.reset(now());

    this.buttons = [
      { id: 'subscribe', emoji: '🔔', label: 'SUBSCRIBE', color: PINK, tap: () => this.subscribe() },
      { id: 'like', emoji: '❤️', label: 'LIKE', color: PURPLE, tap: () => this.like() },
    ];
  }

  applySettings(settings) {
    const d = DEFAULTS.star;
    const s = { ...d, ...(settings.star || {}) };
    const channel = String(s.channel || '').trim() || d.channel;
    this.channel = fitText(channel, 300, 40, 26, 700, UI_FONT);
    this.initial = (Array.from(channel)[0] || '★').toUpperCase();
    const clean = (list, fallback) => {
      const out = (Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter(Boolean);
      return out.length ? out : fallback;
    };
    this.names = clean(s.commenters, d.commenters);
    this.lines = clean(s.comments, d.comments);
    this.subFit = { on: fitText('SUBSCRIBED ✓', SUB_BTN.w - 28, 28, 18, 700, UI_FONT), off: fitText('SUBSCRIBE', SUB_BTN.w - 28, 30, 18, 700, UI_FONT) };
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
    this.subs *= 1.3;
    this.burst(SUB_BTN.cx, SUB_BTN.cy, 45, t, false);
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
      c.vy += 900 * dt;
      c.vx *= 1 - 0.6 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
    }
    this.confetti = this.confetti.filter((c) => t - c.born < c.life && c.y < H + 40);
  }

  celebrate(label, t) {
    this.banner = { text: `🎉 ${label} SUBSCRIBERS! 🎉`, born: t };
    this.burst(W / 2, 330, 90, t, true);
    this.sfx && this.sfx.fanfare();
  }

  burst(x, y, count, t, wide) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * (wide ? 2.8 : 2.2);
      const sp = 300 + Math.random() * (wide ? 700 : 500);
      this.confetti.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
        w: 10 + Math.random() * 8, h: 16 + Math.random() * 10,
        color: CONFETTI[i % CONFETTI.length], born: t, life: 1.8 + Math.random() * 0.8,
      });
    }
    if (this.confetti.length > 260) this.confetti.splice(0, this.confetti.length - 260);
  }

  spawnReaction(t, kind, big = false) {
    const pool = ['thumb', 'heart', 'heart', 'thumb', 'laugh', 'star'];
    const k = kind || pool[Math.floor(Math.random() * pool.length)];
    this.reactions.push({
      sprite: this.sprites[k],
      born: t,
      life: 2.4 + Math.random() * 0.6,
      x0: REACT.x + (Math.random() - 0.5) * (big ? 120 : 70),
      speed: 230 + Math.random() * 120,
      amp: 14 + Math.random() * 22,
      phase: Math.random() * 6.28,
      size: (big ? 84 : 64) + Math.random() * 22,
    });
  }

  addComment(t) {
    const name = pickFresh(this.names, this.recentNames, 3);
    let text;
    if (/dog|pup/i.test(name)) text = DOG_LINES[Math.floor(Math.random() * DOG_LINES.length)];
    else if (/cat|kitt/i.test(name)) text = CAT_LINES[Math.floor(Math.random() * CAT_LINES.length)];
    else text = pickFresh(this.lines, this.recentLines, 4);

    const nameFit = fitText(name, 300, 24, 18, 700, UI_FONT);
    const wrap = wrapText(text, 340, 28, 2, 500, UI_FONT);
    const w = Math.min(COMMENTS.maxW, Math.max(nameFit.width, wrap.width) + 104);
    const h = 54 + wrap.lines.length * 34;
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
    g.save();
    rr(g, TOP.x, TOP.y, TOP.w, TOP.h, 30);
    g.fillStyle = 'rgba(15,5,35,0.62)';
    g.fill();

    // Avatar with a gradient ring
    const ring = g.createLinearGradient(AVATAR.x - 50, AVATAR.y - 50, AVATAR.x + 50, AVATAR.y + 50);
    ring.addColorStop(0, PINK);
    ring.addColorStop(1, YELLOW);
    g.fillStyle = ring;
    g.beginPath();
    g.arc(AVATAR.x, AVATAR.y, AVATAR.r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PURPLE;
    g.beginPath();
    g.arc(AVATAR.x, AVATAR.y, AVATAR.r - 6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = WHITE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    font(g, 44, 700, UI_FONT);
    g.fillText(this.initial, AVATAR.x, AVATAR.y + 2);

    // Channel name + subscribers
    g.textAlign = 'left';
    font(g, this.channel.size, 700, UI_FONT);
    g.fillText(this.channel.text, 152, 80);
    const subText = `${Math.floor(this.subs).toLocaleString('en-US')} subscribers`;
    font(g, 26, 500, UI_FONT);
    const tw = g.measureText(subText).width;
    if (tw > 300) font(g, Math.floor((26 * 300) / tw), 500, UI_FONT); // big numbers: shrink to fit
    g.fillStyle = 'rgba(255,255,255,0.82)';
    g.fillText(subText, 152, 124);

    this.drawSubButton(g, t);
    g.restore();
  }

  drawSubButton(g, t) {
    const age = t - this.subPopT;
    const subscribed = t < this.subscribedUntil;
    let s = 1 + 0.035 * Math.sin(t * 4); // gentle "tap me" pulse
    if (age >= 0 && age < 1.2) s = 1 + 0.32 * Math.exp(-age * 6) * Math.cos(age * 20);
    const { cx, cy, w, h } = SUB_BTN;

    // Ring burst on tap
    if (age >= 0 && age < 0.5) {
      g.strokeStyle = `rgba(255,210,63,${1 - age / 0.5})`;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(cx, cy, 50 + age * 260, 0, Math.PI * 2);
      g.stroke();
    }

    g.save();
    g.translate(cx, cy);
    g.scale(s, s);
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
    g.fillText(f.text, 0, 2);
    g.restore();
  }

  drawComments(g, t) {
    const list = this.comments;
    if (!list.length) return;
    const newest = list[list.length - 1];
    const p = easeOutCubic(clamp((t - newest.born) / 0.35, 0, 1));
    // The whole stack slides up as the newest comment arrives.
    let bottom = COMMENTS.bottom + (1 - p) * (newest.h + 12);
    g.save();
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i];
      const top = bottom - c.h;
      let alpha = i === list.length - 1 ? p : 1;
      alpha *= clamp((top - (COMMENTS.top - 70)) / 70, 0, 1); // fade out at the top
      if (alpha > 0.01) this.drawComment(g, c, COMMENTS.x, top, alpha);
      bottom = top - 12;
      if (bottom < COMMENTS.top - 80) break;
    }
    g.restore();
  }

  drawComment(g, c, x, y, alpha) {
    g.globalAlpha = alpha;
    rr(g, x, y, c.w, c.h, 24);
    g.fillStyle = 'rgba(20,8,45,0.66)';
    g.fill();
    // avatar
    g.fillStyle = c.color;
    g.beginPath();
    g.arc(x + 40, y + 40, 25, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = WHITE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    font(g, 26, 700, UI_FONT);
    g.fillText(c.initial, x + 40, y + 42);
    // name + text
    g.textAlign = 'left';
    font(g, c.name.size, 700, UI_FONT);
    g.fillStyle = YELLOW;
    g.fillText(c.name.text, x + 80, y + 30);
    font(g, 28, 500, UI_FONT);
    g.fillStyle = WHITE;
    c.lines.forEach((line, i) => g.fillText(line, x + 80, y + 64 + i * 34));
    g.globalAlpha = 1;
  }

  drawReactions(g, t) {
    for (const r of this.reactions) {
      const age = t - r.born;
      if (age < 0) continue;
      const k = age / r.life;
      const y = REACT.y - r.speed * age;
      const x = r.x0 + Math.sin(age * 3 + r.phase) * r.amp;
      const s = r.size * (age < 0.22 ? easeOutBack(age / 0.22) : 1);
      g.globalAlpha = k > 0.7 ? clamp((1 - k) / 0.3, 0, 1) : 1;
      g.drawImage(r.sprite, x - s / 2, y - s / 2, s, s);
    }
    g.globalAlpha = 1;
  }

  drawProgress(g, t) {
    const elapsed = (t - this.t0) % SHOW_SECONDS;
    const k = elapsed / SHOW_SECONDS;
    const x0 = 24;
    const x1 = W - 24;
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.3)';
    rr(g, x0, BAR_Y, x1 - x0, 8, 4);
    g.fill();
    g.fillStyle = PINK;
    rr(g, x0, BAR_Y, Math.max(8, (x1 - x0) * k), 8, 4);
    g.fill();
    g.beginPath();
    g.arc(x0 + (x1 - x0) * k, BAR_Y + 4, 12, 0, Math.PI * 2);
    g.fill();
    const sec = Math.floor(elapsed);
    font(g, 24, 700, UI_FONT);
    g.fillStyle = WHITE;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 6;
    g.fillText(`▶ 0:${String(sec).padStart(2, '0')} / 1:00`, x1, BAR_Y - 24);
    g.restore();
  }

  drawBanner(g, t) {
    const b = this.banner;
    if (!b) return;
    const age = t - b.born;
    if (age > 3) { this.banner = null; return; }
    if (!b.fit) b.fit = fitText(b.text, 600, 46, 28, 700, UI_FONT);
    const s = easeOutBack(clamp(age / 0.4, 0, 1));
    const alpha = age > 2.5 ? clamp(1 - (age - 2.5) / 0.5, 0, 1) : 1;
    const w = b.fit.width + 70;
    const h = 104;
    g.save();
    g.globalAlpha = alpha;
    g.translate(W / 2, 330);
    g.rotate(-0.04);
    g.scale(s, s);
    rr(g, -w / 2, -h / 2, w, h, 30);
    const gr = g.createLinearGradient(0, -h / 2, 0, h / 2);
    gr.addColorStop(0, '#ffe46b');
    gr.addColorStop(1, '#ffad1f');
    g.fillStyle = gr;
    g.shadowColor = 'rgba(0,0,0,0.4)';
    g.shadowBlur = 20;
    g.fill();
    g.shadowBlur = 0;
    g.lineWidth = 5;
    g.strokeStyle = WHITE;
    g.stroke();
    font(g, b.fit.size, 700, UI_FONT);
    g.fillStyle = '#3a0f6b';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(b.fit.text, 0, 3);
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
function renderRoom() {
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
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = led;
  for (let i = 0; i < 24; i++) {
    g.globalAlpha = 0.05 * (1 - i / 24);
    g.fillRect(0, i * 18, W, 18);
  }
  g.restore();
  g.fillStyle = led;
  g.fillRect(0, 0, W, 12);

  // Fairy lights
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 196);
  g.quadraticCurveTo(W / 2, 270, W, 196);
  g.stroke();
  for (let i = 0; i <= 14; i++) {
    const k = i / 14;
    const x = k * W;
    const y = (1 - k) * (1 - k) * 196 + 2 * (1 - k) * k * 270 + k * k * 196;
    const col = CONFETTI[i % CONFETTI.length];
    g.fillStyle = col;
    g.shadowColor = col;
    g.shadowBlur = 16;
    g.beginPath();
    g.arc(x, y + 8, 7, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  // Ring light behind the star
  const glow = g.createRadialGradient(360, 480, 60, 360, 480, 340);
  glow.addColorStop(0, 'rgba(255,240,230,0.20)');
  glow.addColorStop(1, 'rgba(255,240,230,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.save();
  g.strokeStyle = '#fff4ea';
  g.lineWidth = 20;
  g.shadowColor = 'rgba(255,250,240,0.95)';
  g.shadowBlur = 40;
  g.beginPath();
  g.arc(360, 480, 255, 0, Math.PI * 2);
  g.stroke();
  g.restore();

  // Neon signs
  neon(g, PINK, 9, () => heartPath(g, 100, 360, 70));
  neon(g, YELLOW, 8, () => starPath(g, 630, 350, 58));

  // Shelves with toys and books
  const shelf = (x, y, w) => {
    g.fillStyle = '#2a0d4d';
    g.fillRect(x, y, w, 14);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(x, y, w, 3);
  };
  shelf(0, 640, 170);
  [['#ff5c8a', 18, 40], ['#3fa9ff', 64, 34], ['#ffd23f', 104, 44]].forEach(([col, x, s]) => {
    g.fillStyle = col;
    rr(g, x, 640 - s, s, s, 6);
    g.fill();
  });
  g.fillStyle = '#2ecc71';
  g.beginPath();
  g.arc(150, 622, 18, 0, Math.PI * 2);
  g.fill();

  shelf(550, 720, 170);
  let bx = 562;
  while (bx < 712) {
    const bw = 14 + rnd() * 12;
    const bh = 50 + rnd() * 40;
    g.fillStyle = CONFETTI[Math.floor(rnd() * CONFETTI.length)];
    g.globalAlpha = 0.85;
    g.fillRect(bx, 720 - bh, bw, bh);
    g.globalAlpha = 1;
    bx += bw + 3;
  }

  // Floor
  const floor = g.createLinearGradient(0, 1040, 0, H);
  floor.addColorStop(0, 'rgba(20,4,40,0)');
  floor.addColorStop(1, 'rgba(20,4,40,0.85)');
  g.fillStyle = floor;
  g.fillRect(0, 1040, W, H - 1040);
  return c;
}
