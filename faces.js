// faces.js — finds up to 2 faces (MediaPipe Face Landmarker) so props can sit on them.
// Only runs while a prop is switched on. Positions are smoothed so props glide, not jitter.

import { loadVision, fetchFirst } from './camera.js';

const MODEL_URLS = [
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  'https://huggingface.co/litert-community/MediaPipe-FaceLandmarker/resolve/main/face_landmarker.task',
];

const LONG_SIDE = 512; // detection image size (long side)
const LOST_AFTER = 0.5; // seconds without seeing a face before its prop fades away

// The few landmarks we need (MediaPipe face mesh numbering).
const IDX = {
  eye1a: 33, eye1b: 133, eye2a: 362, eye2b: 263,
  top: 10, chin: 152, nose: 1, lipTop: 13, lipBot: 14, cheek1: 234, cheek2: 454,
};
const KEYS = ['eye1', 'eye2', 'top', 'chin', 'nose', 'lipTop', 'lipBot', 'cheek1', 'cheek2'];

export class FaceTracker {
  constructor() {
    this.ready = false;
    this.failed = false;
    this.loading = null;
    this.lm = null;
    this.input = document.createElement('canvas');
    this.inCtx = this.input.getContext('2d');
    this.setAspect(9 / 16);
    this.tracks = [];
    this.frame = 0;
    this.every = 2;
    this.avgMs = 0;
    this.lastTs = 0;
    this.lastList = 0;
    this.errors = 0;
  }

  // Match the area the kid is drawn into (same as the green screen).
  setAspect(aspect) {
    const w = aspect >= 1 ? LONG_SIDE : Math.round(LONG_SIDE * aspect);
    const h = aspect >= 1 ? Math.round(LONG_SIDE / aspect) : LONG_SIDE;
    if (w === this.input.width && h === this.input.height) return;
    this.input.width = w;
    this.input.height = h;
    this.tracks = [];
  }

  load() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const { vision, fileset } = await loadVision();
        const model = await fetchFirst(MODEL_URLS);
        const make = (delegate) => vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetBuffer: model.slice(), delegate },
          runningMode: 'VIDEO',
          numFaces: 2,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
          ...(delegate === 'GPU' ? { canvas: document.createElement('canvas') } : {}),
        });
        try {
          this.lm = await make('GPU');
        } catch (e) {
          console.warn('GPU face tracker failed, using CPU', e);
          this.lm = await make('CPU');
        }
        this.ready = true;
      } catch (e) {
        console.warn('Face props unavailable', e);
        this.failed = true;
      }
      return this.ready;
    })();
    return this.loading;
  }

  // drawFrame(ctx, w, h) draws the (cropped, mirrored) camera frame. Runs on every other
  // frame (every third on slow phones), in between the green screen's turns.
  process(drawFrame, nowMs) {
    if (!this.ready) return;
    this.frame++;
    if (this.frame % this.every !== 1 % this.every) return;
    drawFrame(this.inCtx, this.input.width, this.input.height);
    const ts = Math.max(Math.round(nowMs), this.lastTs + 1);
    this.lastTs = ts;
    const t0 = performance.now();
    try {
      const res = this.lm.detectForVideo(this.input, ts);
      this.update(res.faceLandmarks || [], nowMs / 1000);
      this.errors = 0;
    } catch (e) {
      console.warn('face tracking error', e);
      if (++this.errors >= 5) { this.ready = false; this.failed = true; }
    }
    const ms = performance.now() - t0;
    this.avgMs = this.avgMs * 0.9 + ms * 0.1;
    this.every = this.avgMs > 25 ? 3 : 2;
  }

  update(faces, t) {
    const found = faces.map(extract);
    const used = new Set();
    for (const f of found) {
      // Match to the nearest face we already know (by nose position)
      let best = null;
      let bestD = 0.2;
      for (const tr of this.tracks) {
        if (used.has(tr)) continue;
        const d = Math.hypot(tr.target.nose.x - f.nose.x, tr.target.nose.y - f.nose.y);
        if (d < bestD) { bestD = d; best = tr; }
      }
      if (best) {
        best.target = f;
        best.seen = t;
        used.add(best);
      } else {
        const tr = { target: f, cur: clonePts(f), seen: t, born: t };
        this.tracks.push(tr);
        used.add(tr);
      }
    }
    this.tracks = this.tracks.filter((tr) => t - tr.seen < LOST_AFTER + 0.3);
  }

  // Smoothed faces for drawing: [{ pts: {eye1, eye2, ...} (0..1 of the kid's area), alpha }]
  list(nowMs) {
    const t = nowMs / 1000;
    const dt = Math.min(0.1, Math.max(0, t - (this.lastList || t)));
    this.lastList = t;
    const k = 1 - Math.exp(-dt * 20);
    const out = [];
    for (const tr of this.tracks) {
      for (const key of KEYS) {
        tr.cur[key].x += (tr.target[key].x - tr.cur[key].x) * k;
        tr.cur[key].y += (tr.target[key].y - tr.cur[key].y) * k;
      }
      const fadeIn = Math.min(1, (t - tr.born) / 0.15);
      const fadeOut = Math.min(1, Math.max(0, 1 - (t - tr.seen - LOST_AFTER) / 0.3));
      const alpha = fadeIn * fadeOut;
      if (alpha > 0.01) out.push({ pts: tr.cur, alpha });
    }
    return out;
  }
}

function extract(l) {
  const p = (i) => ({ x: l[i].x, y: l[i].y });
  const mid = (a, b) => ({ x: (l[a].x + l[b].x) / 2, y: (l[a].y + l[b].y) / 2 });
  return {
    eye1: mid(IDX.eye1a, IDX.eye1b),
    eye2: mid(IDX.eye2a, IDX.eye2b),
    top: p(IDX.top),
    chin: p(IDX.chin),
    nose: p(IDX.nose),
    lipTop: p(IDX.lipTop),
    lipBot: p(IDX.lipBot),
    cheek1: p(IDX.cheek1),
    cheek2: p(IDX.cheek2),
  };
}

function clonePts(f) {
  const o = {};
  for (const k of KEYS) o[k] = { x: f[k].x, y: f[k].y };
  return o;
}
