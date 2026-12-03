// format-news.js — NEWS DESK show format.
//
// Every format file exports { id, name, emoji, color, create(settings, sfx, shape) }.
// shape is "tall" (720x1280 phone) or "wide" (1280x720 TV). create() returns an object with:
//   start(t)          studio opened (play intro animations)
//   onRecordStart(t)  the show starts: recording or Free Play (replay intro)
//   drawBack(ctx, t)  everything BEHIND the kid
//   drawFront(ctx, t) everything IN FRONT of the kid
//   buttons           [{ id, emoji, label, color?, isOn?(), tap() }] shown under the preview

import {
  clamp, lerp, easeOutCubic, easeOutBack, makeCanvas, rr, font, fitText,
  Toggle, seededRandom, now, MEASURE,
} from './gfx.js';
import { DEFAULTS } from './settings.js';

const NAVY = '#0b1f4d';
const RED = '#e3141b';
const WHITE = '#ffffff';
const OFFWHITE = '#f3f6ff';
const GOLD = '#ffc93c';
const CYAN = '#3fd0ff';

// Positions on the video. s = text/graphics scale for that shape.
const LAYOUTS = {
  tall: {
    w: 720, h: 1280, s: 1,
    globe: { x: 360, y: 450, r: 240 },
    beams: { xs: [70, 650], to: 950 },
    skyline: { base: 960, min: 70, range: 180, glowTop: 620 },
    walls: { xs: [18, 610], y0: 230, rows: 5, dy: 112, w: 92, h: 100 },
    deskY: 940,
    live: { x: 28, y: 52 },
    fromY: 122,
    lowerY: 1012,
    breakY: 1000,
    ticker: { y: 1196, h: 84, label: 168, speed: 120 },
    nameMax: 600, roleMax: 560, locMax: 520,
  },
  wide: {
    w: 1280, h: 720, s: 0.8,
    globe: { x: 640, y: 260, r: 190 },
    beams: { xs: [150, 1130], to: 520 },
    skyline: { base: 500, min: 50, range: 130, glowTop: 280 },
    walls: { xs: [30, 136, 1052, 1158], y0: 120, rows: 3, dy: 104, w: 92, h: 92 },
    deskY: 470,
    live: { x: 28, y: 26 },
    fromY: 84,
    lowerY: 540,
    breakY: 522,
    ticker: { y: 654, h: 66, label: 150, speed: 140 },
    nameMax: 700, roleMax: 640, locMax: 520,
  },
};

export default {
  id: 'news',
  name: 'News Desk',
  emoji: '📺',
  color: '#2f7bff',
  create(settings, sfx, shape = 'tall') {
    return new NewsDesk(settings, sfx, LAYOUTS[shape] || LAYOUTS.tall);
  },
};

class NewsDesk {
  constructor(settings, sfx, L) {
    this.sfx = sfx;
    this.L = L;
    const scene = renderScene(L);
    this.bgBack = scene.back;   // sky, beams, glow (globe spins in front of this)
    this.bgFront = scene.front; // skyline + video walls
    this.desk = renderDesk(L);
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
    const { s } = this.L;
    const d = DEFAULTS.news;
    const n = { ...d, ...(settings.news || {}) };
    for (const k of ['station', 'location', 'reporter', 'reporterTitle', 'breaking']) {
      if (!String(n[k] || '').trim()) n[k] = d[k];
    }

    // "LIVE from PHOENIXVILLE"
    font(MEASURE, 30 * s, 500);
    this.fromLabelW = MEASURE.measureText('from ').width;
    this.loc = fitText(n.location.toUpperCase(), this.L.locMax * s - this.fromLabelW, 38 * s, 24 * s);
    this.fromW = 28 * s + this.fromLabelW + this.loc.width + 26 * s;

    // Name plate
    this.name = fitText(n.reporter.toUpperCase(), this.L.nameMax * s, 56 * s, 32 * s);
    this.nameW = clamp(this.name.width + 96 * s, 360 * s, this.L.nameMax * s + 100);
    this.role = fitText(n.reporterTitle, this.L.roleMax * s, 32 * s, 22 * s, 500);
    this.roleW = clamp(this.role.width + 84 * s, 300 * s, this.L.roleMax * s + 100);

    // Breaking story
    this.story = fitText(n.breaking, this.L.w - 64 * s, 44 * s, 26 * s, 500);

    // Ticker
    const heads = (n.headlines && n.headlines.length ? n.headlines : d.headlines)
      .map((x) => x.trim()).filter(Boolean);
    this.tickFont = Math.round(40 * s);
    font(MEASURE, this.tickFont, 500);
    this.items = heads.map((text) => ({ text, w: MEASURE.measureText(text).width }));
    this.sepW = 64 * s;
    this.cycleW = this.items.reduce((sum, it) => sum + it.w + this.sepW, 0) || this.L.w;

    this.bug = renderBug(n.station, s);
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
    g.drawImage(this.bgBack, 0, 0);
    drawGlobe(g, t, this.L.globe);
    g.drawImage(this.bgFront, 0, 0);
  }

  drawFront(g, t) {
    const dt = this.lastT == null ? 0 : clamp(t - this.lastT, 0, 0.1);
    this.lastT = t;

    g.drawImage(this.desk, 0, this.L.deskY);
    this.drawLower(g, t);
    this.drawBreaking(g, t);
    this.drawTicker(g, t, dt);
    this.drawTitle(g, t);

    const f = t - this.flashT;
    if (f >= 0 && f < 0.35) {
      g.fillStyle = `rgba(255,255,255,${(1 - f / 0.35) * 0.6})`;
      g.fillRect(0, 0, this.L.w, this.L.h);
    }
  }

  drawTitle(g, t) {
    const p = this.title.value(t);
    if (p <= 0) return;
    const { s, live, fromY, w: W } = this.L;
    const liveW = 156 * s;
    const liveH = 62 * s;
    const fromH = 54 * s;
    const k1 = easeOutBack(clamp(p / 0.55, 0, 1));
    const k2 = easeOutCubic(clamp((p - 0.35) / 0.65, 0, 1));
    g.save();
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    // ● LIVE
    const x = lerp(-liveW - 20, live.x, k1);
    rr(g, x, live.y, liveW, liveH, 12 * s);
    g.fillStyle = RED;
    g.fill();
    const blink = Math.sin(t * 6) > -0.3 ? 1 : 0.25;
    g.fillStyle = `rgba(255,255,255,${blink})`;
    g.beginPath();
    g.arc(x + 34 * s, live.y + liveH / 2, 11 * s, 0, Math.PI * 2);
    g.fill();
    font(g, 42 * s, 700);
    g.fillStyle = WHITE;
    g.fillText('LIVE', x + 58 * s, live.y + liveH / 2 + 2 * s);

    // from PHOENIXVILLE (wipes open)
    if (k2 > 0) {
      g.save();
      g.beginPath();
      g.rect(live.x, fromY - 4, this.fromW * k2, fromH + 8);
      g.clip();
      rr(g, live.x, fromY, this.fromW, fromH, 10 * s);
      g.fillStyle = 'rgba(8,24,70,0.9)';
      g.fill();
      g.fillStyle = GOLD;
      g.fillRect(live.x, fromY, 8 * s, fromH);
      const cy = fromY + fromH / 2 + 2 * s;
      font(g, 30 * s, 500);
      g.fillStyle = GOLD;
      g.fillText('from', live.x + 24 * s, cy);
      font(g, this.loc.size, 700);
      g.fillStyle = WHITE;
      g.fillText(this.loc.text, live.x + 24 * s + this.fromLabelW, cy);
      g.restore();
    }

    // Station logo, top right (fades in with the title)
    g.globalAlpha = clamp(p * 1.5, 0, 1);
    g.drawImage(this.bug, W - this.bug.width - 24 * s, live.y);
    g.restore();
  }

  drawLower(g, t) {
    const p = this.lower.value(t);
    if (p <= 0) return;
    const { s, lowerY } = this.L;
    const nameH = 84 * s;
    const roleH = 52 * s;
    const k1 = easeOutCubic(clamp(p / 0.7, 0, 1));
    const k2 = easeOutCubic(clamp((p - 0.25) / 0.75, 0, 1));
    g.save();
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    // Role strip (drawn first so the name bar sits on top)
    const y2 = lowerY + nameH;
    const x2 = lerp(-this.roleW - 40, 0, k2);
    slant(g, x2, y2, this.roleW, roleH, 18 * s);
    g.fillStyle = OFFWHITE;
    g.fill();
    font(g, this.role.size, 500);
    g.fillStyle = NAVY;
    g.fillText(this.role.text, x2 + 40 * s, y2 + roleH / 2 + 2 * s);

    // Name bar
    const x1 = lerp(-this.nameW - 40, 0, k1);
    slant(g, x1, lowerY, this.nameW, nameH, 26 * s);
    const gr = g.createLinearGradient(0, lowerY, 0, lowerY + nameH);
    gr.addColorStop(0, '#2a62e8');
    gr.addColorStop(1, '#0f2f8f');
    g.fillStyle = gr;
    g.fill();
    g.fillStyle = RED;
    g.fillRect(x1, lowerY, 18 * s, nameH);
    font(g, this.name.size, 700);
    g.fillStyle = WHITE;
    g.fillText(this.name.text, x1 + 40 * s, lowerY + nameH / 2 + 3 * s);
    g.restore();
  }

  drawBreaking(g, t) {
    const p = this.breaking.value(t);
    if (p <= 0) return;
    const { s, breakY, w: W } = this.L;
    const barH = 90 * s;
    const storyH = 72 * s;
    const k1 = easeOutBack(clamp(p / 0.55, 0, 1));
    const k2 = easeOutCubic(clamp((p - 0.3) / 0.7, 0, 1));
    g.save();
    g.textBaseline = 'middle';

    // Headline bar slides down from behind the red bar
    if (k2 > 0) {
      const hy = lerp(breakY + 20 * s, breakY + barH, k2);
      g.globalAlpha = clamp(k2 * 1.4, 0, 1);
      g.fillStyle = OFFWHITE;
      g.fillRect(0, hy, W, storyH);
      g.fillStyle = GOLD;
      g.fillRect(0, hy, 12 * s, storyH);
      font(g, this.story.size, 500);
      g.fillStyle = NAVY;
      g.textAlign = 'left';
      g.fillText(this.story.text, 32 * s, hy + storyH / 2 + 2 * s);
      g.globalAlpha = 1;
    }

    // Red BREAKING NEWS bar wipes in from the left
    g.save();
    g.beginPath();
    g.rect(0, breakY, W * Math.max(0, k1), barH);
    g.clip();
    g.fillStyle = RED;
    g.fillRect(0, breakY, W, barH);
    const pulse = 0.5 + 0.5 * Math.sin(t * 7);
    g.fillStyle = `rgba(255,90,90,${pulse * 0.35})`;
    g.fillRect(0, breakY, W, barH);
    // moving stripes
    g.fillStyle = 'rgba(255,255,255,0.08)';
    const step = 70 * s;
    const off = (t * 90 * s) % step;
    for (let sx = -120 + off; sx < W + 60; sx += step) {
      g.beginPath();
      g.moveTo(sx, breakY + barH);
      g.lineTo(sx + 30 * s, breakY + barH);
      g.lineTo(sx + 70 * s, breakY);
      g.lineTo(sx + 40 * s, breakY);
      g.closePath();
      g.fill();
    }
    font(g, 66 * s, 700);
    g.textAlign = 'center';
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillText('BREAKING NEWS', W / 2 + 3 * s, breakY + barH / 2 + 5 * s);
    g.fillStyle = WHITE;
    g.fillText('BREAKING NEWS', W / 2, breakY + barH / 2 + 2 * s);
    g.restore();
    g.restore();
  }

  drawTicker(g, t, dt) {
    const { s, w: W } = this.L;
    const { y, h, label: lw, speed } = this.L.ticker;
    g.save();
    g.textBaseline = 'middle';
    g.textAlign = 'left';

    g.fillStyle = OFFWHITE;
    g.fillRect(0, y, W, h);
    g.fillStyle = RED;
    g.fillRect(0, y - 5 * s, W, 5 * s);

    // scrolling headlines
    this.tickX -= speed * dt;
    while (this.tickX <= -this.cycleW) this.tickX += this.cycleW;
    g.beginPath();
    g.rect(lw, y, W - lw, h);
    g.clip();
    font(g, this.tickFont, 500);
    let x = lw + 24 * s + this.tickX;
    const n = this.items.length;
    const d = 9 * s;
    for (let i = 0; n && x < W && i < 200; i++) {
      const it = this.items[i % n];
      if (x + it.w > lw) {
        g.fillStyle = NAVY;
        g.fillText(it.text, x, y + h / 2 + 2 * s);
      }
      x += it.w;
      // separator diamond
      const cx = x + this.sepW / 2;
      const cy = y + h / 2;
      g.fillStyle = RED;
      g.beginPath();
      g.moveTo(cx, cy - d);
      g.lineTo(cx + d, cy);
      g.lineTo(cx, cy + d);
      g.lineTo(cx - d, cy);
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
    g.fillRect(0, y + h * 0.643, lw, h * 0.357);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = WHITE;
    font(g, 40 * s, 700);
    g.fillText('NEWS', lw / 2, y + h * 0.333);
    if (t - this.clockAt > 1) {
      this.clockAt = t;
      this.clock = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    font(g, 22 * s, 500);
    g.fillText(this.clock, lw / 2, y + h * 0.833);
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

function drawGlobe(g, t, { x, y, r }) {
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

// Two layers so the spinning globe sits between the sky and the city/video walls.
function renderScene(L) {
  const { w: W, h: H } = L;
  const back = makeCanvas(W, H);
  let g = back.getContext('2d');
  const rnd = seededRandom(7);

  // Night-blue studio
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#050d2b');
  gr.addColorStop(0.45, '#0c2766');
  gr.addColorStop(1, '#06123a');
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);

  // Spotlight beams
  g.save();
  g.globalCompositeOperation = 'lighter';
  L.beams.xs.forEach((x0, i) => {
    const dir = i === 0 ? 1 : -1;
    const to = L.beams.to;
    const b = g.createLinearGradient(x0, 0, x0 + dir * 200, to);
    b.addColorStop(0, 'rgba(140,190,255,0.20)');
    b.addColorStop(1, 'rgba(140,190,255,0)');
    g.fillStyle = b;
    g.beginPath();
    g.moveTo(x0 - 30, 0);
    g.lineTo(x0 + 30, 0);
    g.lineTo(x0 + dir * 420, to);
    g.lineTo(x0 + dir * 120, to);
    g.closePath();
    g.fill();
  });
  g.restore();

  // Glow behind the globe
  const { x: gx, y: gy, r: gr0 } = L.globe;
  const glow = g.createRadialGradient(gx, gy, 30, gx, gy, gr0 * 1.65);
  glow.addColorStop(0, 'rgba(60,150,255,0.55)');
  glow.addColorStop(0.5, 'rgba(30,90,220,0.22)');
  glow.addColorStop(1, 'rgba(20,60,180,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);

  // Sunset over the city
  const sk = L.skyline;
  const hz = g.createLinearGradient(0, sk.glowTop, 0, sk.base);
  hz.addColorStop(0, 'rgba(255,120,80,0)');
  hz.addColorStop(0.7, 'rgba(255,140,90,0.30)');
  hz.addColorStop(1, 'rgba(255,190,120,0.5)');
  g.fillStyle = hz;
  g.fillRect(0, sk.glowTop, W, sk.base - sk.glowTop);

  // ---- front layer: skyline + video walls
  const front = makeCanvas(W, H);
  g = front.getContext('2d');
  let x = -10;
  while (x < W) {
    const bw = 44 + rnd() * 70;
    const bh = sk.min + rnd() * sk.range;
    const top = sk.base - bh;
    g.fillStyle = rnd() < 0.5 ? '#0a1640' : '#0d1c4d';
    g.fillRect(x, top, bw, bh);
    if (rnd() < 0.25) g.fillRect(x + bw / 2 - 2, top - 30, 4, 30); // antenna
    g.fillStyle = 'rgba(255,215,120,0.75)';
    for (let wy = top + 12; wy < sk.base - 10; wy += 18) {
      for (let wx = x + 7; wx < x + bw - 10; wx += 14) {
        if (rnd() < 0.3) g.fillRect(wx, wy, 6, 9);
      }
    }
    x += bw + 4;
  }

  const wl = L.walls;
  for (const wx of wl.xs) {
    for (let r = 0; r < wl.rows; r++) {
      const wy = wl.y0 + r * wl.dy;
      const hue = 195 + rnd() * 45;
      g.fillStyle = `hsl(${hue}, 80%, ${22 + rnd() * 20}%)`;
      rr(g, wx, wy, wl.w, wl.h, 10);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.08)';
      rr(g, wx + 6, wy + 6, wl.w - 12, wl.h * 0.32, 6);
      g.fill();
      g.strokeStyle = 'rgba(120,180,255,0.45)';
      g.lineWidth = 2;
      rr(g, wx, wy, wl.w, wl.h, 10);
      g.stroke();
    }
  }
  return { back, front };
}

function renderDesk(L) {
  const { w: W, h: H, deskY } = L;
  const h = H - deskY;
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
  for (const f of [0.21, 0.4, 0.6, 0.79]) {
    g.beginPath();
    g.moveTo(W * f, 60);
    g.lineTo(W * f, h);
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

function renderBug(station, s) {
  const f = fitText(station.toUpperCase(), 240 * s, 34 * s, 20 * s, 700);
  const w = Math.ceil(f.width + 44 * s);
  const h = Math.round(62 * s);
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  rr(g, 2, 2, w - 4, h - 4, 12 * s);
  g.fillStyle = 'rgba(8,24,70,0.85)';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.stroke();
  g.fillStyle = RED;
  g.fillRect(16 * s, h - 15 * s, w - 32 * s, 4 * s);
  font(g, f.size, 700);
  g.fillStyle = WHITE;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(f.text, w / 2, h / 2 - 3 * s);
  return c;
}
