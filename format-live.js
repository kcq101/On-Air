// format-live.js — LIVE STREAM show format (a parody game stream).
// Same interface as format-news.js, plus `camRect`: the kid appears inside a webcam box.
//
// The "game" is a little auto-runner (Super Block Run) that plays itself: the hero jumps
// crates and spikes, stomps slimes and grabs coins. HYPE makes the hero super-jump.

import {
  UI_FONT, TV_FONT, clamp, easeOutCubic, easeOutBack, makeCanvas, rr, font, fitText,
  now, MEASURE,
} from './gfx.js';
import { DEFAULTS } from './settings.js';

const BG = '#0e0b1a';
const PANEL = 'rgba(22,17,44,0.95)';
const TEAL = '#00e0b8';
const PINK = '#ff3d8b';
const ORANGE = '#ff9f1c';
const WHITE = '#ffffff';
const CONFETTI = ['#00e0b8', '#ff3d8b', '#ffd23f', '#7bff6a', '#ffffff', '#9b5de5'];
const NAME_COLORS = ['#ff6b6b', '#4dabf7', '#51cf66', '#ffd43b', '#cc5de8', '#ff922b', '#22d3ee', '#f783ac'];
const GAME_TITLE = 'Super Block Run';

// Positions on the video. s = text/graphics scale for that shape.
const LAYOUTS = {
  tall: {
    w: 720, h: 1280, s: 1,
    top: { h: 68 },
    game: { x: 0, y: 72, w: 720, h: 405 },
    cam: { x: 16, y: 490, w: 688, h: 460, focusY: 0.4 },
    goal: { x: 16, y: 962, w: 688, h: 44 },
    chat: { x: 16, y: 1016, w: 688, h: 256 },
    info: null,
  },
  wide: {
    w: 1280, h: 720, s: 0.8,
    top: { h: 56 },
    game: { x: 16, y: 64, w: 760, h: 530 },
    cam: { x: 792, y: 64, w: 472, h: 354, focusY: 0.4 },
    goal: { x: 16, y: 606, w: 760, h: 40 },
    chat: { x: 792, y: 430, w: 472, h: 274 },
    info: { x: 16, y: 680 },
  },
};

const TREATS = [['🍪', 'cookies'], ['🍕', 'pizza slices'], ['🌮', 'tacos'], ['🍩', 'donuts'], ['🧁', 'cupcakes'], ['🍌', 'bananas']];
const THANKS = ['Thank you!!', 'So generous!', 'Yum yum!', 'You rock!', 'Best fan ever!'];
const DOG_LINES = ['woof 🐶', 'bark bark!!', '*wags tail*', 'can I have a treat 🦴'];
const CAT_LINES = ['meow 😺', 'purrrr', '*knocks controller off desk*'];
const HYPE_LINES = ['HYPE 🔥', 'HYPE TRAIN 🚂', '🔥🔥🔥', 'LETS GOOOO', 'HYPE HYPE HYPE', 'CHOO CHOO 🚂', 'W W W', '🎉🎉🎉'];

const rand = (a) => a[Math.floor(Math.random() * a.length)];

export default {
  id: 'live',
  name: 'Live Stream',
  emoji: '🎮',
  color: '#00b894',
  create(settings, sfx, shape = 'tall') {
    return new LiveStream(settings, sfx, LAYOUTS[shape] || LAYOUTS.tall);
  },
};

class LiveStream {
  constructor(settings, sfx, L) {
    this.sfx = sfx;
    this.L = L;
    this.camRect = L.cam; // the renderer draws the kid inside this box
    this.sky = renderSky(L.game.w, L.game.h);
    this.camRoom = renderCamRoom(L.cam.w, L.cam.h, L.s);
    this.applySettings(settings);
    this.reset(now());

    this.buttons = [
      { id: 'donate', emoji: '🍪', label: 'DONATE', color: ORANGE, tap: () => this.donate() },
      { id: 'hype', emoji: '🔥', label: 'HYPE', color: PINK, tap: () => this.hypeTrain() },
    ];
  }

  applySettings(settings) {
    const { s, w: W } = this.L;
    const d = DEFAULTS.live;
    const st = { ...d, ...(settings.live || {}) };
    const clean = (list, fallback) => {
      const out = (Array.isArray(list) ? list : []).map((x) => String(x).trim()).filter(Boolean);
      return out.length ? out : fallback;
    };
    this.channelName = String(st.channel || '').trim() || d.channel;
    this.channel = fitText(this.channelName, W * 0.5, 30 * s, 20 * s, 700, UI_FONT);
    this.names = clean(st.chatters, d.chatters);
    this.lines = clean(st.messages, d.messages);
    this.tag = fitText(`🎮 ${this.channelName}`, this.L.cam.w * 0.6, 24 * s, 16 * s, 700, UI_FONT);
  }

  reset(t) {
    this.t0 = t;
    this.lastT = t;
    this.viewers = 23;
    this.followers = 120 + Math.floor(Math.random() * 80);
    this.goal = 100;
    this.treats = 0;
    this.goalPending = false;
    this.alert = null;
    this.queue = [];
    this.nextAlert = t + 5;
    this.chat = [];
    this.nextChat = t + 0.3;
    this.hypeUntil = -1;
    this.hypeLevel = 0;
    this.floodUntil = -1;
    this.confetti = [];
    this.game = newGame();
    for (let i = 0; i < 4; i++) this.addChat(t - 1);
  }

  start(t) { this.reset(t); }
  onRecordStart(t) { this.reset(t); }

  // ------------------------------------------------------------ actions

  donate() {
    const a = this.makeAlert('donate');
    if (!this.alert) this.showAlert(a, now());
    else this.queue.unshift(a);
  }

  hypeTrain() {
    const t = now();
    this.hypeLevel = t < this.hypeUntil ? Math.min(5, this.hypeLevel + 1) : 1;
    this.hypeUntil = t + 6;
    this.floodUntil = t + 3.5;
    this.viewers *= 1.15;
    this.game.superJump = true;
    const g = this.L.game;
    this.burst(g.x + g.w / 2, g.y + g.h * 0.6, 40, t);
    this.sfx && this.sfx.hype();
  }

  // ------------------------------------------------------------ chat + alerts

  addChat(t) {
    const { s, chat: C } = this.L;
    const flood = t < this.floodUntil;
    const name = rand(this.names);
    let text;
    if (flood) text = rand(HYPE_LINES);
    else if (/dog|pup/i.test(name)) text = rand(DOG_LINES);
    else if (/cat|kitt/i.test(name)) text = rand(CAT_LINES);
    else text = rand(this.lines);

    const maxW = C.w - 32 * s;
    font(MEASURE, 26 * s, 700, UI_FONT);
    const nameText = trimTo(`${name}:`, maxW * 0.5);
    const nameW = MEASURE.measureText(nameText + ' ').width;
    font(MEASURE, 26 * s, 500, UI_FONT);
    const lines = wrapInline(text, maxW - nameW, maxW, 2);
    this.chat.push({
      name: nameText, nameW, lines, born: t,
      color: NAME_COLORS[hash(name) % NAME_COLORS.length],
      h: lines.length * 36 * s + 6 * s,
    });
    if (this.chat.length > 14) this.chat.shift();
  }

  makeAlert(kind) {
    const name = rand(this.names);
    if (kind === 'donate') {
      const [emoji, item] = /dog|pup/i.test(name) ? ['🦴', 'dog treats'] : rand(TREATS);
      const n = rand([3, 5, 5, 10, 10, 15, 20, 25]);
      return { emoji, title: `${name} donated ${n} ${item}!`, sub: rand(THANKS), treats: n };
    }
    if (kind === 'raid') {
      const k = 20 + Math.floor(Math.random() * 80);
      return { emoji: '🚀', title: `${name} is raiding with ${k} viewers!`, sub: 'Say hi, raiders!', raid: k };
    }
    return { emoji: '💚', title: `${name} just followed!`, sub: 'Welcome to the crew!', follow: true };
  }

  showAlert(a, t) {
    const { s, game: G } = this.L;
    const maxText = G.w - 220 * s;
    a.born = t;
    a.titleFit = fitText(a.title, maxText, 34 * s, 20 * s, 700, UI_FONT);
    a.subFit = fitText(a.sub, maxText, 24 * s, 16 * s, 500, UI_FONT);
    this.alert = a;
    if (a.treats) {
      this.treats += a.treats;
      if (this.treats >= this.goal && !this.goalPending) {
        this.goalPending = true;
        this.queue.unshift({ emoji: '🎉', title: 'TREAT GOAL REACHED!', sub: `${this.goal} treats! Thank you, chat!`, goal: true });
      }
    }
    if (a.raid) this.viewers += a.raid;
    if (a.follow) this.followers += 1;
    if (a.goal) {
      this.goal *= 2;
      this.goalPending = false;
      this.burst(G.x + G.w / 2, G.y + G.h * 0.4, 90, t);
      this.sfx && this.sfx.fanfare();
    } else {
      this.burst(G.x + G.w / 2, G.y + G.h * 0.4, 26, t);
      this.sfx && this.sfx.alertChime();
    }
  }

  burst(x, y, count, t) {
    const { s } = this.L;
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
      const sp = (280 + Math.random() * 600) * s;
      this.confetti.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14,
        w: (9 + Math.random() * 8) * s, h: (14 + Math.random() * 10) * s,
        color: CONFETTI[i % CONFETTI.length], born: t, life: 1.6 + Math.random() * 0.8,
      });
    }
    if (this.confetti.length > 240) this.confetti.splice(0, this.confetti.length - 240);
  }

  // ------------------------------------------------------------ simulation

  update(t) {
    const dt = clamp(t - this.lastT, 0, 0.1);
    this.lastT = t;
    const hyped = t < this.hypeUntil;

    // Viewers grow from ~20 to thousands over a minute; hype makes it faster.
    this.viewers = Math.min(999999, this.viewers * (1 + 0.09 * (hyped ? 2 : 1) * dt));

    if (t >= this.nextChat) {
      this.addChat(t);
      this.nextChat = t + (t < this.floodUntil ? 0.08 + Math.random() * 0.08 : 0.3 + Math.random() * 0.6);
    }

    if (this.alert && t - this.alert.born > 3.4) this.alert = null;
    if (!this.alert && this.queue.length) this.showAlert(this.queue.shift(), t);
    if (!this.alert && t >= this.nextAlert) {
      this.showAlert(this.makeAlert(rand(['follow', 'donate', 'donate', 'raid'])), t);
      this.nextAlert = t + 9 + Math.random() * 6;
    }

    this.updateGame(dt, t);

    for (const c of this.confetti) {
      c.vy += 900 * this.L.s * dt;
      c.vx *= 1 - 0.6 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
    }
    this.confetti = this.confetti.filter((c) => t - c.born < c.life && c.y < this.L.h + 40);
  }

  updateGame(dt, t) {
    const { w: gw, h: gh } = this.L.game;
    const G = this.game;
    const hero = gh * 0.11;
    const speed = gh * 0.55;
    const gravity = gh * 4.8;
    const v0 = Math.sqrt(2 * gravity * gh * 0.3);
    const heroX = gw * 0.22;

    G.scroll += speed * dt;
    G.runT += dt;
    G.score += dt * 10;

    // New things arrive from the right
    G.spawnIn -= dt;
    if (G.spawnIn <= 0) {
      const r = Math.random();
      const x = gw + hero;
      if (r < 0.32) G.things.push({ type: 'crate', x, w: hero, h: hero });
      else if (r < 0.52) G.things.push({ type: 'spike', x, w: hero * 1.3, h: hero * 0.55 });
      else if (r < 0.72) G.things.push({ type: 'slime', x, w: hero * 0.95, h: hero * 0.65, alive: true });
      else {
        const n = 3 + Math.floor(Math.random() * 3);
        const base = gh * (0.42 + Math.random() * 0.1);
        for (let i = 0; i < n; i++) {
          G.things.push({ type: 'coin', x: x + i * hero * 0.9, y: base - Math.sin((i / (n - 1)) * Math.PI) * gh * 0.08, r: hero * 0.28 });
        }
      }
      G.spawnIn = 0.9 + Math.random() * 1.1;
    }
    for (const th of G.things) th.x -= speed * dt * (th.type === 'slime' && th.alive ? 1.15 : 1);

    // Jump automatically when something is coming (or on HYPE)
    const front = heroX + hero / 2;
    const danger = G.things.find((th) => (th.type === 'crate' || th.type === 'spike' || (th.type === 'slime' && th.alive))
      && th.x + th.w > heroX - hero / 2 && th.x - front < hero);
    if (G.onGround && (danger || G.superJump)) {
      G.vUp = G.superJump ? v0 * 1.45 : v0;
      G.onGround = false;
      G.starry = G.superJump;
      G.superJump = false;
    }
    if (!G.onGround) {
      G.hgt += G.vUp * dt;
      G.vUp -= gravity * dt;
      if (G.hgt <= 0) { G.hgt = 0; G.vUp = 0; G.onGround = true; G.starry = false; }
      if (G.starry) G.stars.push({ x: heroX, y: G.hgt, born: t });
    }

    // Coins and slime stomps
    const groundY = gh * 0.82;
    const hy = groundY - G.hgt - hero / 2;
    for (const th of G.things) {
      if (th.type === 'coin' && !th.gone && Math.hypot(th.x - heroX, th.y - hy) < hero * 0.65) {
        th.gone = true;
        G.coins += 1;
        G.score += 10;
        G.pops.push({ text: '+10', x: th.x, y: th.y, born: t });
      }
      if (th.type === 'slime' && th.alive && G.vUp < 0 && G.hgt < th.h && th.x < front && th.x + th.w > heroX - hero / 2) {
        th.alive = false;
        th.squashT = t;
        G.vUp = v0 * 0.55;
        G.score += 100;
        G.pops.push({ text: '+100', x: th.x + th.w / 2, y: groundY - th.h - hero * 0.3, born: t });
      }
    }
    G.things = G.things.filter((th) => th.x > -hero * 2 && !th.gone && !(th.squashT && t - th.squashT > 0.4));
    G.pops = G.pops.filter((p) => t - p.born < 0.8);
    G.stars = G.stars.filter((st) => t - st.born < 0.6);
    if (G.stars.length > 40) G.stars.splice(0, G.stars.length - 40);
  }

  // ------------------------------------------------------------ drawing

  drawBack(g, t) {
    this.update(t);
    const { w: W, h: H, cam } = this.L;
    g.fillStyle = BG;
    g.fillRect(0, 0, W, H);
    this.drawGame(g, t);
    g.drawImage(this.camRoom, cam.x, cam.y);
  }

  drawFront(g, t) {
    this.drawCamFrame(g, t);
    this.drawTop(g, t);
    this.drawGoal(g, t);
    this.drawInfo(g, t);
    this.drawChat(g, t);
    this.drawHype(g, t);
    this.drawAlert(g, t);
    this.drawConfetti(g, t);
  }

  drawGame(g, t) {
    const { x: gx, y: gy, w: gw, h: gh } = this.L.game;
    const G = this.game;
    const hero = gh * 0.11;
    const groundY = gh * 0.82;
    const heroX = gw * 0.22;
    g.save();
    g.beginPath();
    g.rect(gx, gy, gw, gh);
    g.clip();
    g.translate(gx, gy);
    g.drawImage(this.sky, 0, 0);

    // Clouds (slow) and hills (medium) scroll at different speeds
    g.fillStyle = 'rgba(255,255,255,0.92)';
    const cp = gw + 240;
    for (let i = 0; i < 4; i++) {
      const cx = mod(i * (cp / 4) + 80 - G.scroll * 0.12, cp) - 120;
      cloud(g, cx, gh * (0.12 + (i % 2) * 0.1), gh * 0.05);
    }
    const hp = gw * 0.7;
    const off = -mod(G.scroll * 0.35, hp);
    for (let k = -1; k < gw / hp + 2; k++) {
      g.fillStyle = k % 2 ? '#3fbf6f' : '#34a862';
      g.beginPath();
      g.arc(off + k * hp + hp / 2, groundY + gh * 0.14, gh * 0.34, 0, Math.PI * 2);
      g.fill();
    }

    // Ground
    g.fillStyle = '#7a4b2a';
    g.fillRect(0, groundY, gw, gh - groundY);
    g.fillStyle = '#4cd964';
    g.fillRect(0, groundY, gw, gh * 0.035);
    g.fillStyle = 'rgba(0,0,0,0.15)';
    for (let x = -mod(G.scroll, hero); x < gw; x += hero) g.fillRect(x, groundY + gh * 0.035, 3, gh);
    g.fillRect(0, groundY + gh * 0.09, gw, 3);

    // Things
    for (const th of G.things) {
      if (th.type === 'crate') {
        const y = groundY - th.h;
        g.fillStyle = '#c8873f';
        g.fillRect(th.x, y, th.w, th.h);
        g.strokeStyle = '#8a5523';
        g.lineWidth = Math.max(2, hero * 0.08);
        g.strokeRect(th.x + 2, y + 2, th.w - 4, th.h - 4);
        g.beginPath();
        g.moveTo(th.x + 4, y + 4);
        g.lineTo(th.x + th.w - 4, y + th.h - 4);
        g.moveTo(th.x + th.w - 4, y + 4);
        g.lineTo(th.x + 4, y + th.h - 4);
        g.stroke();
      } else if (th.type === 'spike') {
        g.fillStyle = '#9aa3b5';
        const n = 3;
        const sw = th.w / n;
        for (let i = 0; i < n; i++) {
          g.beginPath();
          g.moveTo(th.x + i * sw, groundY);
          g.lineTo(th.x + i * sw + sw / 2, groundY - th.h);
          g.lineTo(th.x + (i + 1) * sw, groundY);
          g.closePath();
          g.fill();
        }
      } else if (th.type === 'slime') {
        const squash = th.alive ? 1 + Math.sin(t * 10 + th.x * 0.05) * 0.06 : 0.3;
        const h = th.h * squash;
        g.fillStyle = '#7bdc4c';
        g.beginPath();
        g.ellipse(th.x + th.w / 2, groundY - h / 2, th.w / 2, h / 2, 0, 0, Math.PI * 2);
        g.fill();
        if (th.alive) {
          g.fillStyle = '#123';
          g.beginPath();
          g.arc(th.x + th.w * 0.35, groundY - h * 0.6, th.w * 0.07, 0, Math.PI * 2);
          g.arc(th.x + th.w * 0.6, groundY - h * 0.6, th.w * 0.07, 0, Math.PI * 2);
          g.fill();
        }
      } else if (th.type === 'coin') {
        const spin = Math.abs(Math.cos(t * 6 + th.x * 0.03));
        g.fillStyle = '#ffd23f';
        g.strokeStyle = '#c99700';
        g.lineWidth = Math.max(2, th.r * 0.18);
        g.beginPath();
        g.ellipse(th.x, th.y, Math.max(1.5, th.r * spin), th.r, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }

    // Super-jump sparkle trail
    for (const st of G.stars) {
      const a = 1 - (t - st.born) / 0.6;
      g.fillStyle = `rgba(255,230,80,${a})`;
      starPath(g, st.x - (t - st.born) * gh * 0.5, groundY - st.y - hero / 2, hero * 0.22 * a + 2);
      g.fill();
    }

    // Hero: a cheerful block with legs
    const bob = G.onGround ? Math.abs(Math.sin(G.runT * 14)) * hero * 0.06 : 0;
    const top = groundY - G.hgt - hero - bob;
    const legH = hero * 0.2;
    g.fillStyle = '#2b2d42';
    if (G.onGround) {
      const swing = Math.sin(G.runT * 20) * hero * 0.12;
      g.fillRect(heroX - hero * 0.3 + swing, top + hero - legH, hero * 0.18, legH);
      g.fillRect(heroX + hero * 0.12 - swing, top + hero - legH, hero * 0.18, legH);
    } else {
      g.fillRect(heroX - hero * 0.28, top + hero - legH * 1.2, hero * 0.2, legH * 0.7);
      g.fillRect(heroX + hero * 0.08, top + hero - legH * 1.2, hero * 0.2, legH * 0.7);
    }
    rr(g, heroX - hero / 2, top, hero, hero - legH * 0.8, hero * 0.2);
    g.fillStyle = '#ff5a36';
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    rr(g, heroX - hero * 0.38, top + hero * 0.08, hero * 0.76, hero * 0.18, hero * 0.08);
    g.fill();
    g.fillStyle = WHITE;
    g.beginPath();
    g.arc(heroX + hero * 0.05, top + hero * 0.38, hero * 0.13, 0, Math.PI * 2);
    g.arc(heroX + hero * 0.32, top + hero * 0.38, hero * 0.13, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#111';
    g.beginPath();
    g.arc(heroX + hero * 0.1, top + hero * 0.4, hero * 0.06, 0, Math.PI * 2);
    g.arc(heroX + hero * 0.37, top + hero * 0.4, hero * 0.06, 0, Math.PI * 2);
    g.fill();

    // Score popups
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    font(g, gh * 0.06, 700, TV_FONT);
    for (const p of G.pops) {
      const k = (t - p.born) / 0.8;
      g.fillStyle = `rgba(255,255,255,${1 - k})`;
      g.fillText(p.text, p.x, p.y - k * gh * 0.1);
    }

    // HUD
    g.textAlign = 'left';
    font(g, gh * 0.065, 700, TV_FONT);
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 4;
    g.fillStyle = WHITE;
    g.fillText(`SCORE ${String(Math.floor(G.score)).padStart(6, '0')}`, gh * 0.04, gh * 0.08);
    const coinX = gh * 0.06;
    const coinY = gh * 0.17;
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(coinX, coinY, gh * 0.03, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = WHITE;
    g.fillText(`x ${G.coins}`, coinX + gh * 0.05, coinY + 1);
    g.restore();
  }

  drawCamFrame(g, t) {
    const { s, cam } = this.L;
    const { x, y, w, h } = cam;
    const r = 22 * s;
    g.save();
    // Round the corners by painting the page color outside the rounded box.
    g.beginPath();
    g.rect(x - 3, y - 3, w + 6, h + 6);
    rrSub(g, x, y, w, h, r);
    g.fillStyle = BG;
    g.fill('evenodd');
    // Neon border with a slowly moving gradient
    const k = (Math.sin(t * 1.2) + 1) / 2;
    const gr = g.createLinearGradient(x, y + h * k, x + w, y + h * (1 - k));
    gr.addColorStop(0, TEAL);
    gr.addColorStop(0.5, '#9b5de5');
    gr.addColorStop(1, PINK);
    g.strokeStyle = gr;
    g.lineWidth = 6 * s;
    g.shadowColor = TEAL;
    g.shadowBlur = 14;
    rr(g, x, y, w, h, r);
    g.stroke();
    g.shadowBlur = 0;

    // LIVE badge + name tag inside the box
    const pad = 14 * s;
    rr(g, x + pad, y + pad, 84 * s, 32 * s, 8 * s);
    g.fillStyle = '#e8002a';
    g.fill();
    g.fillStyle = Math.sin(t * 6) > -0.3 ? WHITE : 'rgba(255,255,255,0.3)';
    g.beginPath();
    g.arc(x + pad + 17 * s, y + pad + 16 * s, 6 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = WHITE;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    font(g, 20 * s, 700, UI_FONT);
    g.fillText('LIVE', x + pad + 30 * s, y + pad + 17 * s);

    const tw = this.tag.width + 28 * s;
    const th = 40 * s;
    rr(g, x + pad, y + h - pad - th, tw, th, th / 2);
    g.fillStyle = 'rgba(10,8,25,0.75)';
    g.fill();
    font(g, this.tag.size, 700, UI_FONT);
    g.fillStyle = WHITE;
    g.fillText(this.tag.text, x + pad + 14 * s, y + h - pad - th / 2 + 1);
    g.restore();
  }

  drawTop(g, t) {
    const { s, w: W, top } = this.L;
    const h = top.h;
    g.save();
    g.fillStyle = '#16122b';
    g.fillRect(0, 0, W, h);
    const line = g.createLinearGradient(0, 0, W, 0);
    line.addColorStop(0, TEAL);
    line.addColorStop(1, PINK);
    g.fillStyle = line;
    g.fillRect(0, h - 3, W, 3);

    const ph = 36 * s;
    const py = (h - ph) / 2;
    rr(g, 14 * s, py, 92 * s, ph, 8 * s);
    g.fillStyle = '#e8002a';
    g.fill();
    g.fillStyle = Math.sin(t * 6) > -0.3 ? WHITE : 'rgba(255,255,255,0.3)';
    g.beginPath();
    g.arc(32 * s, h / 2, 7 * s, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = WHITE;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    font(g, 22 * s, 700, UI_FONT);
    g.fillText('LIVE', 46 * s, h / 2 + 1);

    font(g, this.channel.size, 700, UI_FONT);
    g.fillText(this.channel.text, 122 * s, h / 2 + 1);

    // Viewer count (wiggles a little like a real one)
    const v = Math.max(1, Math.round(this.viewers * (1 + Math.sin(t * 2.3) * 0.01)));
    g.textAlign = 'right';
    font(g, 26 * s, 700, UI_FONT);
    g.fillStyle = '#ff6b81';
    g.fillText(`👁 ${v.toLocaleString('en-US')}`, W - 16 * s, h / 2 + 1);
    g.restore();
  }

  drawGoal(g, t) {
    const { s, goal: R } = this.L;
    const k = clamp(this.treats / this.goal, 0, 1);
    g.save();
    rr(g, R.x, R.y, R.w, R.h, R.h / 2);
    g.fillStyle = '#221c3d';
    g.fill();
    if (k > 0) {
      const gr = g.createLinearGradient(R.x, 0, R.x + R.w, 0);
      gr.addColorStop(0, '#ffd23f');
      gr.addColorStop(1, ORANGE);
      g.fillStyle = gr;
      rr(g, R.x, R.y, Math.max(R.h, R.w * k), R.h, R.h / 2);
      g.fill();
    }
    g.fillStyle = WHITE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.7)';
    g.shadowBlur = 4;
    font(g, 22 * s, 700, UI_FONT);
    g.fillText(`🍪 TREAT GOAL  ${Math.min(this.treats, this.goal)} / ${this.goal}`, R.x + R.w / 2, R.y + R.h / 2 + 1);
    g.restore();
  }

  drawInfo(g, t) {
    const { s, info } = this.L;
    if (!info) return;
    const secs = Math.floor(t - this.t0);
    const up = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    font(g, 24 * s, 500, UI_FONT);
    g.fillText(`🎮 ${GAME_TITLE}     ⏱ ${up}     💚 ${this.followers.toLocaleString('en-US')} followers`, info.x, info.y);
    g.restore();
  }

  drawChat(g, t) {
    const { s, chat: C } = this.L;
    g.save();
    rr(g, C.x, C.y, C.w, C.h, 16 * s);
    g.fillStyle = PANEL;
    g.fill();
    g.fillStyle = '#9a8fd6';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    font(g, 18 * s, 700, UI_FONT);
    g.fillText('STREAM CHAT', C.x + 16 * s, C.y + 22 * s);
    g.fillStyle = '#51cf66';
    g.beginPath();
    g.arc(C.x + C.w - 22 * s, C.y + 22 * s, 6 * s, 0, Math.PI * 2);
    g.fill();

    const top = C.y + 42 * s;
    const bottom = C.y + C.h - 10 * s;
    g.beginPath();
    g.rect(C.x, top, C.w, bottom - top);
    g.clip();
    const list = this.chat;
    if (list.length) {
      const newest = list[list.length - 1];
      const p = easeOutCubic(clamp((t - newest.born) / 0.18, 0, 1));
      let y = bottom + (1 - p) * newest.h;
      const lineH = 36 * s;
      const x0 = C.x + 16 * s;
      for (let i = list.length - 1; i >= 0 && y > top; i--) {
        const m = list[i];
        const y0 = y - m.h;
        g.globalAlpha = i === list.length - 1 ? p : 1;
        const cy = y0 + lineH / 2 + 3 * s;
        font(g, 26 * s, 700, UI_FONT);
        g.fillStyle = m.color;
        g.fillText(m.name, x0, cy);
        font(g, 26 * s, 500, UI_FONT);
        g.fillStyle = WHITE;
        m.lines.forEach((ln, j) => g.fillText(ln, j === 0 ? x0 + m.nameW : x0, cy + j * lineH));
        y = y0;
      }
      g.globalAlpha = 1;
    }
    g.restore();
  }

  drawHype(g, t) {
    if (t >= this.hypeUntil) return;
    const { s, game: G } = this.L;
    const left = this.hypeUntil - t;
    const p = easeOutBack(clamp((6 - left) / 0.35, 0, 1));
    const fade = clamp(left / 0.4, 0, 1);
    const w = G.w - 40 * s;
    const h = 58 * s;
    const x = G.x + 20 * s;
    const y = G.y + G.h - h - 16 * s + (1 - p) * 40 * s;
    g.save();
    g.globalAlpha = fade;
    rr(g, x, y, w, h, 14 * s);
    const gr = g.createLinearGradient(x, 0, x + w, 0);
    gr.addColorStop(0, '#ff3d8b');
    gr.addColorStop(1, ORANGE);
    g.fillStyle = gr;
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    rr(g, x + 10 * s, y + h - 12 * s, (w - 20 * s) * clamp(left / 6, 0, 1), 5 * s, 3 * s);
    g.fill();
    g.fillStyle = WHITE;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const pulse = 1 + Math.sin(t * 10) * 0.03;
    g.translate(x + w / 2, y + h * 0.42);
    g.scale(pulse, pulse);
    font(g, 30 * s, 700, UI_FONT);
    g.fillText(`🔥 HYPE TRAIN · LEVEL ${this.hypeLevel} 🔥`, 0, 0);
    g.restore();
  }

  drawAlert(g, t) {
    const a = this.alert;
    if (!a) return;
    const { s, game: G } = this.L;
    const age = t - a.born;
    const pop = easeOutBack(clamp(age / 0.35, 0, 1));
    const out = clamp((3.4 - age) / 0.4, 0, 1);
    const textW = Math.max(a.titleFit.width, a.subFit.width);
    const w = Math.min(G.w - 40 * s, textW + 170 * s);
    const h = 124 * s;
    const cx = G.x + G.w / 2;
    const cy = G.y + G.h * 0.4 - (1 - out) * 30 * s;
    g.save();
    g.globalAlpha = out;
    g.translate(cx, cy);
    g.scale(pop, pop);
    rr(g, -w / 2, -h / 2, w, h, 22 * s);
    g.fillStyle = '#1b1535';
    g.shadowColor = TEAL;
    g.shadowBlur = 24;
    g.fill();
    g.shadowBlur = 0;
    const gr = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    gr.addColorStop(0, TEAL);
    gr.addColorStop(1, PINK);
    g.strokeStyle = gr;
    g.lineWidth = 5 * s;
    g.stroke();
    // bouncing emoji
    const bounce = Math.abs(Math.sin(age * 7)) * 10 * s * (1 - clamp(age / 2, 0, 1));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${Math.round(62 * s)}px "Noto Color Emoji", "Apple Color Emoji", sans-serif`;
    g.fillText(a.emoji, -w / 2 + 70 * s, -bounce + 4 * s);
    // text
    g.textAlign = 'left';
    font(g, a.titleFit.size, 700, UI_FONT);
    g.fillStyle = WHITE;
    g.fillText(a.titleFit.text, -w / 2 + 130 * s, -16 * s);
    font(g, a.subFit.size, 500, UI_FONT);
    g.fillStyle = '#ffd23f';
    g.fillText(a.subFit.text, -w / 2 + 130 * s, 26 * s);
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

function newGame() {
  return {
    scroll: 0, runT: 0, score: 0, coins: 0, spawnIn: 0.8,
    hgt: 0, vUp: 0, onGround: true, superJump: false, starry: false,
    things: [], pops: [], stars: [],
  };
}

const mod = (a, n) => ((a % n) + n) % n;

function hash(str) {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

// Trim with "…" using MEASURE's current font.
function trimTo(text, maxW) {
  if (MEASURE.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && MEASURE.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

// Word-wrap where the first line is shorter (it sits after the username).
function wrapInline(text, firstW, restW, maxLines) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  let limit = firstW;
  let i = 0;
  for (; i < words.length; i++) {
    const test = cur ? `${cur} ${words[i]}` : words[i];
    if (!cur || MEASURE.measureText(test).width <= limit) {
      cur = test;
    } else {
      lines.push(cur);
      cur = words[i];
      limit = restW;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const cut = i < words.length;
  return lines.map((l, j) => {
    const w = j === 0 ? firstW : restW;
    return trimTo(cut && j === lines.length - 1 ? `${l}…` : l, w);
  });
}

// Rounded-rect sub-path (no beginPath), for even-odd fills.
function rrSub(g, x, y, w, h, r) {
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function cloud(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.arc(x + r * 1.1, y - r * 0.4, r * 1.2, 0, Math.PI * 2);
  g.arc(x + r * 2.3, y, r, 0, Math.PI * 2);
  g.fill();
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

function renderSky(w, h) {
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#4fc3ff');
  sky.addColorStop(1, '#c9f1ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // sun
  const sx = w * 0.82;
  const sy = h * 0.2;
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, h * 0.2);
  glow.addColorStop(0, 'rgba(255,240,150,0.9)');
  glow.addColorStop(1, 'rgba(255,240,150,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff3a0';
  g.beginPath();
  g.arc(sx, sy, h * 0.07, 0, Math.PI * 2);
  g.fill();
  // far mountains
  g.fillStyle = '#9fd3f0';
  g.beginPath();
  g.moveTo(0, h * 0.82);
  const peaks = 6;
  for (let i = 0; i <= peaks; i++) {
    const x = (i / peaks) * w;
    g.lineTo(x - w / peaks / 2, h * (0.5 + (i % 2) * 0.08));
    g.lineTo(x, h * 0.82);
  }
  g.lineTo(w, h * 0.82);
  g.closePath();
  g.fill();
  return c;
}

// The streamer's room behind the kid: LED strip, posters and a big gaming chair.
function renderCamRoom(w, h, s) {
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  const wall = g.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0, '#191340');
  wall.addColorStop(1, '#2e1a5e');
  g.fillStyle = wall;
  g.fillRect(0, 0, w, h);

  const led = g.createLinearGradient(0, 0, w, 0);
  led.addColorStop(0, '#00f5d4');
  led.addColorStop(0.5, '#9b5de5');
  led.addColorStop(1, '#f15bb5');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = led;
  for (let i = 0; i < 16; i++) {
    g.globalAlpha = 0.06 * (1 - i / 16);
    g.fillRect(0, i * h * 0.03, w, h * 0.03);
  }
  g.restore();
  g.fillStyle = led;
  g.fillRect(0, 0, w, 8 * s);

  // posters
  const poster = (x, y, pw, ph, col) => {
    g.fillStyle = col;
    rr(g, x, y, pw, ph, 8 * s);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath();
    g.arc(x + pw / 2, y + ph * 0.45, Math.min(pw, ph) * 0.22, 0, Math.PI * 2);
    g.fill();
  };
  poster(w * 0.05, h * 0.16, w * 0.14, h * 0.26, '#ff3d8b');
  poster(w * 0.81, h * 0.2, w * 0.14, h * 0.22, '#00b894');

  // gaming chair
  const cw = w * 0.5;
  const cx = (w - cw) / 2;
  const cy = h * 0.2;
  g.fillStyle = '#121018';
  rr(g, cx, cy, cw, h * 0.9, cw * 0.18);
  g.fill();
  g.fillStyle = '#00d1b2';
  rr(g, cx + cw * 0.08, cy + h * 0.08, cw * 0.1, h * 0.8, cw * 0.05);
  g.fill();
  rr(g, cx + cw * 0.82, cy + h * 0.08, cw * 0.1, h * 0.8, cw * 0.05);
  g.fill();
  g.fillStyle = '#26222f';
  rr(g, cx + cw * 0.3, cy + h * 0.04, cw * 0.4, h * 0.1, h * 0.04);
  g.fill();
  return c;
}
