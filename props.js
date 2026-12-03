// props.js — fun props drawn on faces: hats, glasses, masks, ears, noses.
//
// Each prop draws in "face units": the origin is between the eyes, x points from the
// screen-left eye to the screen-right eye (eyes sit at x = -0.5 and +0.5), y points down
// the face, and 1 unit = the distance between the eyes. So props tilt and scale with the head.
// The face object passed to draw() has, in those units:
//   top (forehead), chin, nose (tip), lipTop, lipBot, cheekL, cheekR,
//   hatY (where a hat sits), mouthOpen (0 closed … ~0.4 wide open)

export const PROPS = [
  { id: 'none', emoji: '🚫', name: 'Off' },
  { id: 'party', emoji: '🥳', name: 'Party', draw: party },
  { id: 'crown', emoji: '👑', name: 'Crown', draw: crown },
  { id: 'fancy', emoji: '🎩', name: 'Fancy', draw: fancy },
  { id: 'shades', emoji: '😎', name: 'Shades', draw: shades },
  { id: 'hearts', emoji: '😍', name: 'Hearts', draw: hearts },
  { id: 'disguise', emoji: '🥸', name: 'Disguise', draw: disguise },
  { id: 'kitty', emoji: '🐱', name: 'Kitty', draw: kitty },
  { id: 'puppy', emoji: '🐶', name: 'Puppy', draw: puppy },
  { id: 'hero', emoji: '🦸', name: 'Hero', draw: hero },
  { id: 'pirate', emoji: '🏴‍☠️', name: 'Pirate', draw: pirate },
  { id: 'wizard', emoji: '🧙', name: 'Wizard', draw: wizard },
  { id: 'clown', emoji: '🤡', name: 'Clown', draw: clown },
];

const BY_ID = Object.fromEntries(PROPS.map((p) => [p.id, p]));

// faces: from FaceTracker.list(); points are 0..1 of the kid's area (cam rect).
export function drawProps(g, id, faces, cam, t) {
  const prop = BY_ID[id];
  if (!prop || !prop.draw || !faces.length) return;
  g.save();
  g.beginPath();
  g.rect(cam.x, cam.y, cam.w, cam.h);
  g.clip();
  for (const f of faces) {
    const P = (q) => ({ x: cam.x + q.x * cam.w, y: cam.y + q.y * cam.h });
    let a = P(f.pts.eye1);
    let b = P(f.pts.eye2);
    if (a.x > b.x) [a, b] = [b, a];
    const u = Math.hypot(b.x - a.x, b.y - a.y);
    if (u < 6) continue;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const cos = Math.cos(-ang);
    const sin = Math.sin(-ang);
    const L = (q) => {
      const p = P(q);
      const dx = p.x - mx;
      const dy = p.y - my;
      return { x: (dx * cos - dy * sin) / u, y: (dx * sin + dy * cos) / u };
    };
    const top = L(f.pts.top);
    const lipTop = L(f.pts.lipTop);
    const lipBot = L(f.pts.lipBot);
    let cheekL = L(f.pts.cheek1);
    let cheekR = L(f.pts.cheek2);
    if (cheekL.x > cheekR.x) [cheekL, cheekR] = [cheekR, cheekL];
    const face = {
      top, chin: L(f.pts.chin), nose: L(f.pts.nose), lipTop, lipBot, cheekL, cheekR,
      hatY: top.y - 0.3,
      mouthOpen: Math.max(0, lipBot.y - lipTop.y),
    };
    g.save();
    g.globalAlpha *= f.alpha;
    g.translate(mx, my);
    g.rotate(ang);
    g.scale(u, u);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    prop.draw(g, face, t);
    g.restore();
  }
  g.restore();
}

// ------------------------------------------------------------ hats

function party(g, f, t) {
  const w = 0.72;
  const h = 1.9;
  g.save();
  g.translate(0, f.hatY + 0.3);
  g.rotate(-0.12);
  g.beginPath();
  g.moveTo(-w, 0);
  g.lineTo(0, -h);
  g.lineTo(w, 0);
  g.quadraticCurveTo(0, 0.18, -w, 0);
  g.closePath();
  g.save();
  g.clip();
  g.fillStyle = '#ff4f9a';
  g.fillRect(-w, -h, 2 * w, h + 0.3);
  const cols = ['#ffd23f', '#3fd0ff'];
  for (let i = 0; i < 12; i++) {
    const y0 = -h + i * 0.34 - 0.4;
    g.fillStyle = cols[i % 2];
    g.beginPath();
    g.moveTo(-w - 0.2, y0 + 0.55);
    g.lineTo(w + 0.2, y0);
    g.lineTo(w + 0.2, y0 + 0.14);
    g.lineTo(-w - 0.2, y0 + 0.69);
    g.closePath();
    g.fill();
  }
  g.restore();
  g.strokeStyle = '#ffffff';
  g.lineWidth = 0.12;
  g.beginPath();
  g.moveTo(-w, 0);
  g.quadraticCurveTo(0, 0.18, w, 0);
  g.stroke();
  // pom-pom
  const bob = Math.sin(t * 5) * 0.03;
  g.fillStyle = '#ffd23f';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.beginPath();
    g.arc(Math.cos(a) * 0.1, -h + bob + Math.sin(a) * 0.1, 0.1, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#fff6c2';
  g.beginPath();
  g.arc(-0.03, -h + bob - 0.04, 0.06, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function crown(g, f) {
  const b = f.hatY + 0.4;
  const w = 0.85;
  g.beginPath();
  g.moveTo(-w, b);
  g.lineTo(-w, b - 0.85);
  g.lineTo(-w * 0.75, b - 0.48);
  g.lineTo(-w * 0.5, b - 0.95);
  g.lineTo(-w * 0.25, b - 0.48);
  g.lineTo(0, b - 1.12);
  g.lineTo(w * 0.25, b - 0.48);
  g.lineTo(w * 0.5, b - 0.95);
  g.lineTo(w * 0.75, b - 0.48);
  g.lineTo(w, b - 0.85);
  g.lineTo(w, b);
  g.quadraticCurveTo(0, b + 0.12, -w, b);
  g.closePath();
  const gold = g.createLinearGradient(0, b - 1.1, 0, b);
  gold.addColorStop(0, '#fff2a8');
  gold.addColorStop(0.5, '#f5b700');
  gold.addColorStop(1, '#c98a00');
  g.fillStyle = gold;
  g.fill();
  g.strokeStyle = '#a86f00';
  g.lineWidth = 0.04;
  g.stroke();
  g.fillStyle = 'rgba(120,70,0,0.18)';
  g.fillRect(-w, b - 0.3, 2 * w, 0.24);
  [[-0.5, '#e63946'], [0, '#3a86ff'], [0.5, '#2ec4b6']].forEach(([x, col]) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, b - 0.17, 0.09, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.arc(x - 0.03, b - 0.2, 0.03, 0, Math.PI * 2);
    g.fill();
  });
  g.fillStyle = '#fff6cc';
  [[-w, b - 0.85], [-w * 0.5, b - 0.95], [0, b - 1.12], [w * 0.5, b - 0.95], [w, b - 0.85]].forEach(([x, y]) => {
    g.beginPath();
    g.arc(x, y, 0.07, 0, Math.PI * 2);
    g.fill();
  });
}

function fancy(g, f) {
  // top hat
  const b = f.hatY + 0.4;
  const hw = 0.62;
  const body = g.createLinearGradient(-hw, 0, hw, 0);
  body.addColorStop(0, '#111116');
  body.addColorStop(0.35, '#3a3a46');
  body.addColorStop(1, '#111116');
  g.fillStyle = body;
  g.fillRect(-hw, b - 1.5, 2 * hw, 1.5);
  g.fillStyle = '#2a2a33';
  g.beginPath();
  g.ellipse(0, b - 1.5, hw, 0.12, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c1121f';
  g.fillRect(-hw, b - 0.36, 2 * hw, 0.22);
  g.fillStyle = '#0d0d10';
  g.beginPath();
  g.ellipse(0, b, 1.1, 0.2, 0, 0, Math.PI * 2);
  g.fill();
  // mustache
  mustache(g, f.nose.x, (f.nose.y + f.lipTop.y) / 2 + 0.03, 1.0, '#3b2416');
  // monocle on the screen-right eye
  g.fillStyle = 'rgba(200,230,255,0.25)';
  g.strokeStyle = '#d4a017';
  g.lineWidth = 0.06;
  g.beginPath();
  g.arc(0.5, 0, 0.33, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.lineWidth = 0.025;
  g.beginPath();
  g.moveTo(0.8, 0.14);
  g.quadraticCurveTo(1.1, 0.5, 0.95, 1.0);
  g.stroke();
}

function pirate(g, f) {
  const b = f.hatY + 0.45;
  // eye patch + strap (drawn first so the hat sits on the strap)
  g.strokeStyle = '#111';
  g.lineWidth = 0.06;
  g.beginPath();
  g.moveTo(-1.15, 0.22);
  g.lineTo(1.1, -0.62);
  g.stroke();
  g.fillStyle = '#111';
  g.beginPath();
  g.ellipse(-0.5, 0.03, 0.3, 0.24, 0, 0, Math.PI * 2);
  g.fill();
  // tricorn hat
  g.beginPath();
  g.moveTo(-1.4, b - 0.55);
  g.quadraticCurveTo(-0.9, b - 0.25, -0.75, b - 0.6);
  g.quadraticCurveTo(-0.5, b - 1.35, 0, b - 1.3);
  g.quadraticCurveTo(0.5, b - 1.35, 0.75, b - 0.6);
  g.quadraticCurveTo(0.9, b - 0.25, 1.4, b - 0.55);
  g.quadraticCurveTo(1.2, b + 0.1, 0, b + 0.05);
  g.quadraticCurveTo(-1.2, b + 0.1, -1.4, b - 0.55);
  g.closePath();
  g.fillStyle = '#151515';
  g.fill();
  g.strokeStyle = '#d4a017';
  g.lineWidth = 0.06;
  g.beginPath();
  g.moveTo(1.4, b - 0.55);
  g.quadraticCurveTo(1.2, b + 0.1, 0, b + 0.05);
  g.quadraticCurveTo(-1.2, b + 0.1, -1.4, b - 0.55);
  g.stroke();
  // skull and crossbones
  const sy = b - 0.62;
  g.fillStyle = '#f5f5f5';
  for (const r of [0.7, -0.7]) {
    g.save();
    g.translate(0, sy + 0.05);
    g.rotate(r);
    roundRect(g, -0.32, -0.04, 0.64, 0.08, 0.04);
    g.fill();
    g.restore();
  }
  g.beginPath();
  g.arc(0, sy, 0.18, 0, Math.PI * 2);
  g.fill();
  g.fillRect(-0.1, sy + 0.1, 0.2, 0.12);
  g.fillStyle = '#151515';
  g.beginPath();
  g.arc(-0.07, sy - 0.01, 0.05, 0, Math.PI * 2);
  g.arc(0.07, sy - 0.01, 0.05, 0, Math.PI * 2);
  g.fill();
}

function wizard(g, f, t) {
  const b = f.hatY + 0.35;
  const cone = g.createLinearGradient(-0.7, 0, 0.7, 0);
  cone.addColorStop(0, '#1f2a8a');
  cone.addColorStop(0.4, '#3346c9');
  cone.addColorStop(1, '#1a2272');
  g.fillStyle = cone;
  g.beginPath();
  g.moveTo(-0.72, b);
  g.quadraticCurveTo(-0.2, b - 1.2, 0.3, b - 2.3);
  g.quadraticCurveTo(0.25, b - 1.2, 0.72, b);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffd23f';
  g.beginPath();
  g.moveTo(-0.66, b - 0.2);
  g.lineTo(0.66, b - 0.2);
  g.lineTo(0.7, b - 0.06);
  g.lineTo(-0.7, b - 0.06);
  g.closePath();
  g.fill();
  [[-0.25, b - 0.6, 0.13], [0.22, b - 1.05, 0.1], [0.12, b - 1.6, 0.08], [-0.05, b - 0.35, 0.06]].forEach(([x, y, r], i) => {
    star(g, x, y, r * (0.85 + 0.15 * Math.sin(t * 4 + i)));
    g.fill();
  });
  g.fillStyle = '#18206b';
  g.beginPath();
  g.ellipse(0, b, 1.2, 0.2, 0, 0, Math.PI * 2);
  g.fill();
}

// ------------------------------------------------------------ glasses & masks

function shades(g, f) {
  temples(g, '#111');
  const lens = g.createLinearGradient(0, -0.25, 0, 0.28);
  lens.addColorStop(0, '#0b0b14');
  lens.addColorStop(1, '#2e3150');
  for (const cx of [-0.5, 0.5]) {
    roundRect(g, cx - 0.42, -0.24, 0.84, 0.52, 0.2);
    g.fillStyle = lens;
    g.fill();
    g.strokeStyle = '#111';
    g.lineWidth = 0.06;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 0.05;
    g.beginPath();
    g.moveTo(cx - 0.25, -0.12);
    g.lineTo(cx - 0.05, -0.12);
    g.stroke();
  }
  bridge(g, '#111');
}

function hearts(g, f) {
  temples(g, '#c2185b');
  for (const cx of [-0.5, 0.5]) {
    heart(g, cx, 0.03, 0.5);
    g.fillStyle = 'rgba(255,64,150,0.85)';
    g.fill();
    g.strokeStyle = '#c2185b';
    g.lineWidth = 0.05;
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.45)';
    g.beginPath();
    g.ellipse(cx - 0.17, -0.1, 0.07, 0.04, -0.6, 0, Math.PI * 2);
    g.fill();
  }
  bridge(g, '#c2185b');
}

function disguise(g, f) {
  mustache(g, f.nose.x, (f.nose.y + f.lipTop.y) / 2 + 0.05, 0.95, '#1d1d1d');
  // big nose
  const nose = g.createRadialGradient(f.nose.x - 0.06, f.nose.y - 0.15, 0.02, f.nose.x, f.nose.y - 0.05, 0.32);
  nose.addColorStop(0, '#ffd0c4');
  nose.addColorStop(1, '#e07a6a');
  g.fillStyle = nose;
  g.beginPath();
  g.ellipse(f.nose.x, f.nose.y - 0.06, 0.23, 0.3, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(90,30,30,0.6)';
  g.beginPath();
  g.ellipse(f.nose.x - 0.08, f.nose.y + 0.15, 0.05, 0.03, 0, 0, Math.PI * 2);
  g.ellipse(f.nose.x + 0.08, f.nose.y + 0.15, 0.05, 0.03, 0, 0, Math.PI * 2);
  g.fill();
  // round glasses
  temples(g, '#111');
  for (const cx of [-0.5, 0.5]) {
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.strokeStyle = '#111';
    g.lineWidth = 0.09;
    g.beginPath();
    g.arc(cx, 0, 0.33, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  bridge(g, '#111');
  // bushy eyebrows
  g.strokeStyle = '#222';
  g.lineWidth = 0.15;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 0.18, -0.46);
    g.quadraticCurveTo(s * 0.5, -0.66, s * 0.86, -0.44);
    g.stroke();
  }
}

function hero(g, f) {
  g.beginPath();
  g.moveTo(-1.08, -0.12);
  g.bezierCurveTo(-0.95, -0.45, -0.45, -0.5, 0, -0.26);
  g.bezierCurveTo(0.45, -0.5, 0.95, -0.45, 1.08, -0.12);
  g.bezierCurveTo(1.0, 0.25, 0.7, 0.42, 0.4, 0.3);
  g.bezierCurveTo(0.2, 0.22, 0.1, 0.12, 0, 0.14);
  g.bezierCurveTo(-0.1, 0.12, -0.2, 0.22, -0.4, 0.3);
  g.bezierCurveTo(-0.7, 0.42, -1.0, 0.25, -1.08, -0.12);
  g.closePath();
  for (const cx of [-0.48, 0.48]) {
    g.moveTo(cx + 0.27, 0);
    g.ellipse(cx, 0, 0.27, 0.17, 0, 0, Math.PI * 2);
  }
  const red = g.createLinearGradient(0, -0.5, 0, 0.4);
  red.addColorStop(0, '#ff5a5a');
  red.addColorStop(1, '#b3121c');
  g.fillStyle = red;
  g.fill('evenodd');
  g.strokeStyle = '#7a0a10';
  g.lineWidth = 0.035;
  g.stroke();
}

// ------------------------------------------------------------ animal & silly faces

function kitty(g, f) {
  for (const s of [-1, 1]) {
    const tip = { x: s * 0.85, y: f.hatY - 0.5 };
    g.beginPath();
    g.moveTo(s * 0.3, f.hatY + 0.5);
    g.lineTo(tip.x, tip.y);
    g.lineTo(s * 1.05, f.hatY + 0.7);
    g.closePath();
    g.fillStyle = '#f4f4f4';
    g.fill();
    g.strokeStyle = '#555';
    g.lineWidth = 0.04;
    g.stroke();
    g.beginPath();
    g.moveTo(s * 0.45, f.hatY + 0.45);
    g.lineTo(s * 0.83, f.hatY - 0.22);
    g.lineTo(s * 0.92, f.hatY + 0.55);
    g.closePath();
    g.fillStyle = '#ffb6c9';
    g.fill();
  }
  const n = f.nose;
  g.fillStyle = 'rgba(255,120,160,0.3)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * 0.72, n.y + 0.05, 0.18, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = '#333';
  g.lineWidth = 0.025;
  for (const s of [-1, 1]) {
    for (const k of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(n.x + s * 0.28, n.y + 0.1 + k * 0.05);
      g.lineTo(n.x + s * 1.1, n.y + 0.03 + k * 0.2);
      g.stroke();
    }
  }
  g.fillStyle = '#ff7aa8';
  g.beginPath();
  g.moveTo(n.x - 0.13, n.y - 0.06);
  g.lineTo(n.x + 0.13, n.y - 0.06);
  g.lineTo(n.x, n.y + 0.09);
  g.closePath();
  g.fill();
}

function puppy(g, f, t) {
  for (const s of [-1, 1]) {
    const swing = Math.sin(t * 3 + s) * 0.06;
    g.save();
    g.translate(s * 0.95, f.hatY + 0.35);
    g.rotate(-s * (0.3 + swing)); // swing outward, away from the face
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(s * 0.5, 0.05, s * 0.6, 1.0, s * 0.18, 1.3);
    g.bezierCurveTo(s * -0.12, 1.42, s * -0.32, 0.7, 0, 0);
    g.fillStyle = '#8b5a2b';
    g.fill();
    g.beginPath();
    g.moveTo(s * 0.05, 0.15);
    g.bezierCurveTo(s * 0.38, 0.2, s * 0.42, 0.95, s * 0.16, 1.12);
    g.bezierCurveTo(s * -0.02, 1.2, s * -0.15, 0.7, s * 0.05, 0.15);
    g.fillStyle = '#a8703a';
    g.fill();
    g.restore();
  }
  // tongue when the mouth opens wide (say "woof!"); a big smile alone doesn't trigger it
  if (f.mouthOpen > 0.25) {
    const len = Math.min(0.75, 0.3 + (f.mouthOpen - 0.25) * 1.4);
    const x = f.lipBot.x;
    const y0 = f.lipBot.y - 0.06;
    const r = 0.17;
    g.beginPath();
    g.moveTo(x - r, y0);
    g.lineTo(x - r, y0 + len - r);
    g.arc(x, y0 + len - r, r, Math.PI, 0, true);
    g.lineTo(x + r, y0);
    g.closePath();
    g.fillStyle = '#ff6b8a';
    g.fill();
    g.strokeStyle = '#d94a6a';
    g.lineWidth = 0.03;
    g.beginPath();
    g.moveTo(x, y0 + 0.05);
    g.lineTo(x, y0 + len * 0.6);
    g.stroke();
  }
  const n = f.nose;
  g.fillStyle = '#1b1b1b';
  g.beginPath();
  g.ellipse(n.x, n.y - 0.02, 0.21, 0.15, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.beginPath();
  g.ellipse(n.x - 0.07, n.y - 0.08, 0.06, 0.03, -0.3, 0, Math.PI * 2);
  g.fill();
}

function clown(g, f) {
  const hair = ['#ff4757', '#ffa502', '#2ed573', '#1e90ff', '#a55eea'];
  let i = 0;
  for (const s of [-1, 1]) {
    for (const [x, y, r] of [[0.95, 0.2, 0.3], [1.15, 0.55, 0.32], [1.2, 0.95, 0.3], [0.7, -0.05, 0.28]]) {
      g.fillStyle = hair[i++ % hair.length];
      g.beginPath();
      g.arc(s * x, f.hatY + y, r, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = 'rgba(255,80,120,0.35)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * 0.72, f.nose.y, 0.22, 0, Math.PI * 2);
    g.fill();
  }
  const n = f.nose;
  const red = g.createRadialGradient(n.x - 0.07, n.y - 0.1, 0.02, n.x, n.y - 0.02, 0.25);
  red.addColorStop(0, '#ff8a8a');
  red.addColorStop(1, '#c0001a');
  g.fillStyle = red;
  g.beginPath();
  g.arc(n.x, n.y - 0.02, 0.23, 0, Math.PI * 2);
  g.fill();
}

// ------------------------------------------------------------ shapes

function temples(g, col) {
  g.strokeStyle = col;
  g.lineWidth = 0.05;
  g.beginPath();
  g.moveTo(-0.9, -0.1);
  g.lineTo(-1.18, -0.06);
  g.moveTo(0.9, -0.1);
  g.lineTo(1.18, -0.06);
  g.stroke();
}

function bridge(g, col) {
  g.strokeStyle = col;
  g.lineWidth = 0.06;
  g.beginPath();
  g.moveTo(-0.1, -0.1);
  g.quadraticCurveTo(0, -0.2, 0.1, -0.1);
  g.stroke();
}

function mustache(g, x, y, w, col) {
  g.fillStyle = col;
  for (const s of [-1, 1]) {
    g.save();
    g.translate(x, y);
    g.scale(s, 1);
    g.beginPath();
    g.moveTo(0, -0.06);
    g.bezierCurveTo(-w * 0.15, -0.2, -w * 0.42, -0.14, -w * 0.5, 0.0);
    g.bezierCurveTo(-w * 0.56, 0.1, -w * 0.64, -0.02, -w * 0.6, -0.12);
    g.bezierCurveTo(-w * 0.7, -0.02, -w * 0.6, 0.2, -w * 0.38, 0.14);
    g.bezierCurveTo(-w * 0.2, 0.1, -w * 0.07, 0.09, 0, 0.05);
    g.closePath();
    g.fill();
    g.restore();
  }
}

function heart(g, x, y, s) {
  g.beginPath();
  g.moveTo(x, y + s * 0.5);
  g.bezierCurveTo(x - s * 1.05, y - s * 0.1, x - s * 0.6, y - s * 0.85, x, y - s * 0.35);
  g.bezierCurveTo(x + s * 0.6, y - s * 0.85, x + s * 1.05, y - s * 0.1, x, y + s * 0.5);
  g.closePath();
}

function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  g.closePath();
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
