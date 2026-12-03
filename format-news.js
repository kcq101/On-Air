// format-news.js — NEWS DESK show format.
//
// Every format file exports { id, name, emoji, color, create(settings, sfx) }.
// create() returns an object with:
//   start(t)          studio opened (play intro animations)
//   onRecordStart(t)  countdown finished, recording begins (replay intro)
//   drawBack(ctx, t)  everything BEHIND the kid
//   drawFront(ctx, t) everything IN FRONT of the kid
//   buttons           [{ id, emoji, label, isOn(), tap() }] shown under the preview

import {
  W, H, clamp, lerp, easeOutCubic, easeOutBack, makeCanvas, rr, font, fitText,
  Toggle, seededRandom, now, MEASURE,
} from './gfx.js';
import { DEFAULTS } from './settings.js';

const NAVY = '#0b1f4d';
const RED = '#e3141b';
const WHITE = '#ffffff';
const OFFWHITE = '#f3f6ff';
const GOLD = '#ffc93c';
const CYAN = '#3fd0ff';

// Layout (pixels on the 720x1280 video)
const GLOBE = { x: 360, y: 450, r: 240 };
const DESK_Y = 940;
const LIVE = { x: 28, y: 52, w: 156, h: 62 };
const FROM = { x: 28, y: 122, h: 54 };
const LOWER_Y = 1012;
const BREAK_Y = 1000;
const TICKER = { y: 1196, h: 84, label: 168, speed: 120 };

export default {
  id: 'news',
  name: 'News Desk',
  emoji: '📺',
  color: '#2f7bff',
  create(settings, sfx) {
    return new NewsDesk(settings, sfx);
  },
};

class NewsDesk {
  constructor(settings, sfx) {
    this.sfx = sfx;
    this.bg = renderBackground();
    this.desk = renderDesk();
    this.title = new Toggle(1.0);
    this.lower = new Toggle(0.8);
    this.breaking = new Toggle(0.8);
    this.flashT = -10;
    this.tickX = 0;
    this.lastT = null;
    this.clock = '';
    this.clockAt = 0;
    this.applySettings(settings);

    this.buttons = [
      {
        id: 'breaking',
        emoji: '🚨',
        label: 'BREAKING NEWS',
        isOn: () => this.breaking.on,
        tap: () => this.toggleBreaking(),
      },
    ];
  }

  applySettings(settings) {
    const d = DEFAULTS.news;
    const n = { ...d, ...(settings.news || {}) };
    for (const k of ['station', 'location', 'reporter', 'reporterTitle', 'breaking']) {
      if (!String(n[k] || '').trim()) n[k] = d[k];
    }

    // "LIVE from PHOENIXVILLE"
    font(MEASURE, 30, 500);
    this.fromLabelW = MEASURE.measureText('from ').width;
    this.loc = fitText(n.location.toUpperCase(), 520 - this.fromLabelW, 38, 24);
    this.fromW = 28 + this.fromLabelW + this.loc.width + 26;

    // Name plate
    this.name = fitText(n.reporter.toUpperCase(), 600, 56, 32);
    this.nameW = clamp(this.name.width + 96, 360, 700);
    this.role = fitText(n.reporterTitle, 560, 32, 22, 500);
    this.roleW = clamp(this.role.width + 84, 300, 660);

    // Breaking story
    this.story = fitText(n.breaking, W - 64, 44, 26, 500);

    // Ticker
    const heads = (n.headlines && n.headlines.length ? n.headlines : d.headlines)
      .map((s) => s.trim()).filter(Boolean);
    font(MEASURE, 40, 500);
    this.items = heads.map((text) => ({ text, w: MEASURE.measureText(text).width }));
    this.sepW = 64;
    this.cycleW = this.items.reduce((s, it) => s + it.w + this.sepW, 0) || W;

    this.bug = renderBug(n.station);
  }

  start(t) {
    this.title.replay(t + 0.2);
    this.lower.snap(false);
    this.lower.set(!this.breaking.on, t + 1.1);
  }

  onRecordStart(t) {
    this.breaking.snap(false);
    this.title.replay(t);
    this.lower.snap(false);
    this.lower.set(true, t + 0.9);
  }

  toggleBreaking() {
    const t = now();
    const on = !this.breaking.on;
    this.breaking.set(on, t);
    this.lower.set(!on, on ? t : t + 0.4);
    if (on) {
      this.flashT = t;
      this.sfx && this.sfx.sting();
    }
  }

  // ------------------------------------------------------------ drawing

  drawBack(g, t) {
    g.drawImage(this.bg, 0, 0);
    drawGlobe(g, t);
  }

  drawFront(g, t) {
    const dt = this.lastT == null ? 0 : clamp(t - this.lastT, 0, 0.1);
    this.lastT = t;

    g.drawImage(this.desk, 0, DESK_Y);
    this.drawLower(g, t);
    this.drawBreaking(g, t);
    this.drawTicker(g, t, dt);
    this.drawTitle(g, t);

    const f = t - this.flashT;
    if (f >= 0 && f < 0.35) {
      g.fillStyle = `rgba(255,255,255,${(1 - f / 0.35) * 0.6})`;
      g.fillRect(0, 0, W, H);
    }
  }

  drawTitle(g, t) {
    const p = this.title.value(t);
    if (p <= 0) return;
    const k1 = easeOutBack(clamp(p / 0.55, 0, 1));
    const k2 = easeOutCubic(clamp((p - 0.35) / 0.65, 0, 1));
    g.save();
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    // ● LIVE
    const x = lerp(-LIVE.w - 20, LIVE.x, k1);
    rr(g, x, LIVE.y, LIVE.w, LIVE.h, 12);
    g.fillStyle = RED;
    g.fill();
    const blink = Math.sin(t * 6) > -0.3 ? 1 : 0.25;
    g.fillStyle = `rgba(255,255,255,${blink})`;
    g.beginPath();
    g.arc(x + 34, LIVE.y + LIVE.h / 2, 11, 0, Math.PI * 2);
    g.fill();
    font(g, 42, 700);
    g.fillStyle = WHITE;
    g.fillText('LIVE', x + 58, LIVE.y + LIVE.h / 2 + 2);

    // from PHOENIXVILLE (wipes open)
    if (k2 > 0) {
      g.save();
      g.beginPath();
      g.rect(FROM.x, FROM.y - 4, this.fromW * k2, FROM.h + 8);
      g.clip();
      rr(g, FROM.x, FROM.y, this.fromW, FROM.h, 10);
      g.fillStyle = 'rgba(8,24,70,0.9)';
      g.fill();
      g.fillStyle = GOLD;
      g.fillRect(FROM.x, FROM.y, 8, FROM.h);
      const cy = FROM.y + FROM.h / 2 + 2;
      font(g, 30, 500);
      g.fillStyle = GOLD;
      g.fillText('from', FROM.x + 24, cy);
      font(g, this.loc.size, 700);
      g.fillStyle = WHITE;
      g.fillText(this.loc.text, FROM.x + 24 + this.fromLabelW, cy);
      g.restore();
    }

    // Station logo, top right (fades in with the title)
    g.globalAlpha = clamp(p * 1.5, 0, 1);
    g.drawImage(this.bug, W - this.bug.width - 24, LIVE.y);
    g.restore();
  }

  drawLower(g, t) {
    const p = this.lower.value(t);
    if (p <= 0) return;
    const k1 = easeOutCubic(clamp(p / 0.7, 0, 1));
    const k2 = easeOutCubic(clamp((p - 0.25) / 0.75, 0, 1));
    g.save();
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    // Role strip (drawn first so the name bar sits on top)
    const y2 = LOWER_Y + 84;
    const x2 = lerp(-this.roleW - 40, 0, k2);
    slant(g, x2, y2, this.roleW, 52, 18);
    g.fillStyle = OFFWHITE;
    g.fill();
    font(g, this.role.size, 500);
    g.fillStyle = NAVY;
    g.fillText(this.role.text, x2 + 40, y2 + 28);

    // Name bar
    const x1 = lerp(-this.nameW - 40, 0, k1);
    slant(g, x1, LOWER_Y, this.nameW, 84, 26);
    const gr = g.createLinearGradient(0, LOWER_Y, 0, LOWER_Y + 84);
    gr.addColorStop(0, '#2a62e8');
    gr.addColorStop(1, '#0f2f8f');
    g.fillStyle = gr;
    g.fill();
    g.fillStyle = RED;
    g.fillRect(x1, LOWER_Y, 18, 84);
    font(g, this.name.size, 700);
    g.fillStyle = WHITE;
    g.fillText(this.name.text, x1 + 40, LOWER_Y + 45);
    g.restore();
  }

  drawBreaking(g, t) {
    const p = this.breaking.value(t);
    if (p <= 0) return;
    const k1 = easeOutBack(clamp(p / 0.55, 0, 1));
    const k2 = easeOutCubic(clamp((p - 0.3) / 0.7, 0, 1));
    g.save();
    g.textBaseline = 'middle';

    // Headline bar slides down from behind the red bar
    if (k2 > 0) {
      const hy = lerp(BREAK_Y + 20, BREAK_Y + 90, k2);
      g.globalAlpha = clamp(k2 * 1.4, 0, 1);
      g.fillStyle = OFFWHITE;
      g.fillRect(0, hy, W, 72);
      g.fillStyle = GOLD;
      g.fillRect(0, hy, 12, 72);
      font(g, this.story.size, 500);
      g.fillStyle = NAVY;
      g.textAlign = 'left';
      g.fillText(this.story.text, 32, hy + 38);
      g.globalAlpha = 1;
    }

    // Red BREAKING NEWS bar wipes in from the left
    g.save();
    g.beginPath();
    g.rect(0, BREAK_Y, W * Math.max(0, k1), 90);
    g.clip();
    g.fillStyle = RED;
    g.fillRect(0, BREAK_Y, W, 90);
    const pulse = 0.5 + 0.5 * Math.sin(t * 7);
    g.fillStyle = `rgba(255,90,90,${pulse * 0.35})`;
    g.fillRect(0, BREAK_Y, W, 90);
    // moving stripes
    g.fillStyle = 'rgba(255,255,255,0.08)';
    const off = (t * 90) % 70;
    for (let sx = -120 + off; sx < W + 60; sx += 70) {
      g.beginPath();
      g.moveTo(sx, BREAK_Y + 90);
      g.lineTo(sx + 30, BREAK_Y + 90);
      g.lineTo(sx + 70, BREAK_Y);
      g.lineTo(sx + 40, BREAK_Y);
      g.closePath();
      g.fill();
    }
    font(g, 66, 700);
    g.textAlign = 'center';
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillText('BREAKING NEWS', W / 2 + 3, BREAK_Y + 50);
    g.fillStyle = WHITE;
    g.fillText('BREAKING NEWS', W / 2, BREAK_Y + 47);
    g.restore();
    g.restore();
  }

  drawTicker(g, t, dt) {
    const { y, h, label: lw, speed } = TICKER;
    g.save();
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    g.fillStyle = OFFWHITE;
    g.fillRect(0, y, W, h);
    g.fillStyle = RED;
    g.fillRect(0, y - 5, W, 5);

    // scrolling headlines
    this.tickX -= speed * dt;
    while (this.tickX <= -this.cycleW) this.tickX += this.cycleW;
    g.beginPath();
    g.rect(lw, y, W - lw, h);
    g.clip();
    font(g, 40, 500);
    let x = lw + 24 + this.tickX;
    const n = this.items.length;
    for (let i = 0; n && x < W && i < 200; i++) {
      const it = this.items[i % n];
      if (x + it.w > lw) {
        g.fillStyle = NAVY;
        g.fillText(it.text, x, y + h / 2 + 2);
      }
      x += it.w;
      // separator diamond
      const cx = x + this.sepW / 2;
      const cy = y + h / 2;
      g.fillStyle = RED;
      g.beginPath();
      g.moveTo(cx, cy - 9);
      g.lineTo(cx + 9, cy);
      g.lineTo(cx, cy + 9);
      g.lineTo(cx - 9, cy);
      g.closePath();
      g.fill();
      x += this.sepW;
    }
    g.restore();

    // NEWS label + clock
    g.save();
    g.fillStyle = RED;
    g.fillRect(0, y, lw, h);
    g.fillStyle = 'rgba(0,0,0,0.2)';
    g.fillRect(0, y + 54, lw, h - 54);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = WHITE;
    font(g, 40, 700);
    g.fillText('NEWS', lw / 2, y + 28);
    if (t - this.clockAt > 1) {
      this.clockAt = t;
      this.clock = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    font(g, 22, 500);
    g.fillText(this.clock, lw / 2, y + 70);
    g.restore();
  }
}

// ------------------------------------------------------------ helpers & scenery

// Bar with a slanted right edge.
function slant(g, x, y, w, h, s) {
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w - s, y + h);
  g.lineTo(x, y + h);
  g.closePath();
}

function drawGlobe(g, t) {
  const { x, y, r } = GLOBE;
  g.save();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(150,205,255,0.32)';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  for (const lat of [-60, -30, 0, 30, 60]) {
    const a = (lat * Math.PI) / 180;
    const hw = r * Math.cos(a);
    g.beginPath();
    g.ellipse(x, y - r * Math.sin(a), hw, hw * 0.12, 0, 0, Math.PI * 2);
    g.stroke();
  }
  const N = 6;
  for (let k = 0; k < N; k++) {
    const a = ((k / N) * Math.PI + t * 0.35) % Math.PI;
    g.beginPath();
    g.ellipse(x, y, Math.abs(r * Math.cos(a)) + 0.5, r, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

function renderBackground() {
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const rnd = seededRandom(7);

  // Night-blue studio
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#050d2b');
  gr.addColorStop(0.45, '#0c2766');
  gr.addColorStop(1, '#06123a');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);

  // Spotlight beams
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (const [x0, dir] of [[70, 1], [650, -1]]) {
    const b = g.createLinearGradient(x0, 0, x0 + dir * 200, 950);
    b.addColorStop(0, 'rgba(140,190,255,0.20)');
    b.addColorStop(1, 'rgba(140,190,255,0)');
    g.fillStyle = b;
    g.beginPath();
    g.moveTo(x0 - 30, 0);
    g.lineTo(x0 + 30, 0);
    g.lineTo(x0 + dir * 420, 950);
    g.lineTo(x0 + dir * 120, 950);
    g.closePath();
    g.fill();
  }
  g.restore();

  // Glow behind the globe
  const glow = g.createRadialGradient(GLOBE.x, GLOBE.y, 30, GLOBE.x, GLOBE.y, 400);
  glow.addColorStop(0, 'rgba(60,150,255,0.55)');
  glow.addColorStop(0.5, 'rgba(30,90,220,0.22)');
  glow.addColorStop(1, 'rgba(20,60,180,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  // Sunset over the city
  const hz = g.createLinearGradient(0, 620, 0, 960);
  hz.addColorStop(0, 'rgba(255,120,80,0)');
  hz.addColorStop(0.7, 'rgba(255,140,90,0.30)');
  hz.addColorStop(1, 'rgba(255,190,120,0.5)');
  g.fillStyle = hz;
  g.fillRect(0, 620, W, 340);

  // Skyline with lit windows
  let x = -10;
  while (x < W) {
    const bw = 44 + rnd() * 70;
    const bh = 70 + rnd() * 180;
    const top = 960 - bh;
    g.fillStyle = rnd() < 0.5 ? '#0a1640' : '#0d1c4d';
    g.fillRect(x, top, bw, bh);
    if (rnd() < 0.25) g.fillRect(x + bw / 2 - 2, top - 30, 4, 30); // antenna
    g.fillStyle = 'rgba(255,215,120,0.75)';
    for (let wy = top + 12; wy < 950; wy += 18) {
      for (let wx = x + 7; wx < x + bw - 10; wx += 14) {
        if (rnd() < 0.3) g.fillRect(wx, wy, 6, 9);
      }
    }
    x += bw + 4;
  }

  // Video walls on both sides
  for (const wx of [18, W - 18 - 92]) {
    for (let r = 0; r < 5; r++) {
      const wy = 230 + r * 112;
      const hue = 195 + rnd() * 45;
      g.fillStyle = `hsl(${hue}, 80%, ${22 + rnd() * 20}%)`;
      rr(g, wx, wy, 92, 100, 10);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.08)';
      rr(g, wx + 6, wy + 6, 80, 32, 6);
      g.fill();
      g.strokeStyle = 'rgba(120,180,255,0.45)';
      g.lineWidth = 2;
      rr(g, wx, wy, 92, 100, 10);
      g.stroke();
    }
  }
  return c;
}

function renderDesk() {
  const h = H - DESK_Y;
  const c = makeCanvas(W, h);
  const g = c.getContext('2d');

  // Desk front
  g.beginPath();
  g.moveTo(-10, 40);
  g.quadraticCurveTo(W / 2, 0, W + 10, 40);
  g.lineTo(W + 10, h);
  g.lineTo(-10, h);
  g.closePath();
  const front = g.createLinearGradient(0, 30, 0, h);
  front.addColorStop(0, '#1d4fb8');
  front.addColorStop(1, '#081a52');
  g.fillStyle = front;
  g.fill();

  // Panel seams
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 3;
  for (const px of [150, 290, 430, 570]) {
    g.beginPath();
    g.moveTo(px, 60);
    g.lineTo(px, h);
    g.stroke();
  }

  // Glowing stripe
  g.save();
  g.strokeStyle = CYAN;
  g.lineWidth = 5;
  g.shadowColor = CYAN;
  g.shadowBlur = 18;
  g.beginPath();
  g.moveTo(-10, 92);
  g.quadraticCurveTo(W / 2, 52, W + 10, 92);
  g.stroke();
  g.restore();

  // Glossy desktop edge
  g.beginPath();
  g.moveTo(-10, 40);
  g.quadraticCurveTo(W / 2, 0, W + 10, 40);
  g.lineTo(W + 10, 64);
  g.quadraticCurveTo(W / 2, 24, -10, 64);
  g.closePath();
  const top = g.createLinearGradient(0, 0, 0, 64);
  top.addColorStop(0, '#ffffff');
  top.addColorStop(1, '#8fa8de');
  g.fillStyle = top;
  g.fill();
  return c;
}

function renderBug(station) {
  const f = fitText(station.toUpperCase(), 240, 34, 20, 700);
  const w = Math.ceil(f.width + 44);
  const h = 62;
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  rr(g, 2, 2, w - 4, h - 4, 12);
  g.fillStyle = 'rgba(8,24,70,0.85)';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.stroke();
  g.fillStyle = RED;
  g.fillRect(16, h - 15, w - 32, 4);
  font(g, f.size, 700);
  g.fillStyle = WHITE;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(f.text, w / 2, h / 2 - 3);
  return c;
}
