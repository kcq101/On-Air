// camera.js — front/back camera, microphone, and the "magic green screen"
// (MediaPipe selfie segmentation, run on a small copy of each frame).

const MP_VERSION = '1.2.3';
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URLS = [
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
  'https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Square/resolve/main/selfie_segmenter.tflite',
];

// Segmentation size (9:16; flipped to 448x252 for widescreen). The model itself works at 256x256;
// a 252x448 mask keeps edges smooth (only ~2.9x stretch to 720x1280) while staying fast on phones.
export const SEG_W = 252;
export const SEG_H = 448;

// Soften the mask edge a touch before it's stretched (Chrome supports canvas filters).
const EDGE_BLUR = 'blur(1px)';
const CAN_FILTER = (() => {
  try {
    const c = document.createElement('canvas').getContext('2d');
    c.filter = EDGE_BLUR;
    return c.filter === EDGE_BLUR;
  } catch (e) { return false; }
})();

const MIC = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

// MediaPipe is downloaded once and shared by the green screen and the face props.
let visionPromise = null;
export function loadVision() {
  if (!visionPromise) {
    visionPromise = (async () => {
      const vision = await import(`${MP_BASE}/vision_bundle.mjs`);
      const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
      return { vision, fileset };
    })();
    visionPromise.catch(() => { visionPromise = null; }); // allow a retry later
  }
  return visionPromise;
}

// ---------------------------------------------------------------- Camera

export class Camera {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.facing = 'user';
    this.mirrored = true;
  }

  get ready() {
    const v = this.video;
    return !!this.stream && v.readyState >= 2 && v.videoWidth > 0;
  }

  get live() {
    const t = this.stream && this.stream.getVideoTracks()[0];
    return !!t && t.readyState === 'live';
  }

  // Starts the camera. If withMic is true, also asks for the mic (one permission prompt)
  // and returns the mic as its own MediaStream (or null if the mic isn't available).
  async start(facing = this.facing, withMic = false) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const e = new Error('Camera API not available');
      e.name = window.isSecureContext ? 'NotSupportedError' : 'InsecureContextError';
      throw e;
    }
    // Android can't open a second camera while one is open, so release first.
    this.stopVideo();

    const video = {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30, max: 30 },
    };

    let stream;
    if (withMic) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: MIC });
      } catch (e) {
        console.warn('Camera+mic failed, trying camera only', e);
        stream = await navigator.mediaDevices.getUserMedia({ video });
      }
    } else {
      stream = await navigator.mediaDevices.getUserMedia({ video });
    }

    const track = stream.getVideoTracks()[0];
    this.facing = facing;
    const s = track.getSettings ? track.getSettings() : {};
    this.mirrored = s.facingMode ? s.facingMode === 'user' : facing === 'user';
    this.stream = new MediaStream([track]);
    this.video.muted = true;
    this.video.setAttribute('playsinline', '');
    this.video.srcObject = this.stream;
    try { await this.video.play(); } catch (e) { console.warn('video.play blocked', e); }

    const mic = stream.getAudioTracks();
    return mic.length ? new MediaStream(mic) : null;
  }

  flip() {
    return this.start(this.facing === 'user' ? 'environment' : 'user', false);
  }

  stopVideo() {
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  stop() {
    this.stopVideo();
  }
}

// ---------------------------------------------------------------- Background remover

export class BackgroundRemover {
  constructor() {
    this.ready = false;
    this.failed = false;
    this.loading = null;
    this.seg = null;
    this.delegate = '';
    this.vision = null;
    this.fileset = null;
    this.model = null;

    // Small canvas we draw each camera frame into, then segment.
    this.input = document.createElement('canvas');
    this.input.width = SEG_W;
    this.input.height = SEG_H;
    this.inCtx = this.input.getContext('2d');

    // Mask: white pixels whose alpha = "how much this is a person".
    // raw = straight from the model; mask = feathered copy the renderer uses.
    this.raw = document.createElement('canvas');
    this.rawCtx = this.raw.getContext('2d');
    this.mask = document.createElement('canvas');
    this.maskCtx = this.mask.getContext('2d');
    this.resizeMask(SEG_W, SEG_H);

    this.hasMask = false;
    this.lastTs = 0;
    this.frame = 0;
    this.avgMs = 0;
    this.skip = false;
    this.errors = 0;
  }

  // Match the shape of the area the kid is drawn into (long side 448):
  // tall picture = 252x448, wide = 448x252, a 4:3 webcam box = 448x336.
  setAspect(aspect) {
    const w = aspect >= 1 ? SEG_H : Math.round(SEG_H * aspect);
    const h = aspect >= 1 ? Math.round(SEG_H / aspect) : SEG_H;
    if (w === this.input.width && h === this.input.height) return;
    this.input.width = w;
    this.input.height = h;
    this.hasMask = false;
  }

  resizeMask(w, h) {
    this.raw.width = this.mask.width = w;
    this.raw.height = this.mask.height = h;
    this.maskImg = this.rawCtx.createImageData(w, h);
    this.maskImg.data.fill(255);
    this.prev = new Float32Array(w * h);
  }

  load() {
    if (this.loading) return this.loading;
    this.loading = (async () => {
      try {
        const { vision, fileset } = await loadVision();
        this.vision = vision;
        this.fileset = fileset;
        this.model = await fetchFirst(MODEL_URLS);
        try {
          this.seg = await this.create('GPU');
        } catch (e) {
          console.warn('GPU segmenter failed, using CPU', e);
          this.seg = await this.create('CPU');
        }
        this.ready = true;
      } catch (e) {
        console.warn('Background removal unavailable', e);
        this.failed = true;
      }
      return this.ready;
    })();
    return this.loading;
  }

  async create(delegate) {
    const opts = {
      baseOptions: { modelAssetBuffer: this.model.slice(), delegate },
      runningMode: 'VIDEO',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    };
    if (delegate === 'GPU') opts.canvas = document.createElement('canvas');
    const seg = await this.vision.ImageSegmenter.createFromOptions(this.fileset, opts);
    this.delegate = delegate;
    return seg;
  }

  // drawFrame(ctx, w, h) must draw the (cropped, mirrored) camera frame at w x h.
  // Returns true when there's a usable mask.
  process(drawFrame, nowMs) {
    if (!this.ready || this.switching) return this.hasMask;
    this.frame++;
    if (this.skip && this.frame % 2) return this.hasMask; // slow phone: segment every other frame

    drawFrame(this.inCtx, this.input.width, this.input.height);
    const ts = Math.max(Math.round(nowMs), this.lastTs + 1);
    this.lastTs = ts;
    const t0 = performance.now();
    try {
      this.seg.segmentForVideo(this.input, ts, (res) => {
        const masks = res.confidenceMasks;
        if (!masks || !masks.length) return;
        // Selfie model: one mask = person confidence. (If a model gives [background, person], use the last.)
        const m = masks[masks.length - 1];
        this.writeMask(m.getAsFloat32Array(), m.width, m.height);
      });
      this.errors = 0;
    } catch (e) {
      console.warn('segment error', e);
      if (++this.errors >= 5) this.fallBack();
    }
    const ms = performance.now() - t0;
    this.avgMs = this.avgMs * 0.9 + ms * 0.1;
    this.skip = this.avgMs > 22;
    return this.hasMask;
  }

  writeMask(data, w, h) {
    if (w !== this.mask.width || h !== this.mask.height) this.resizeMask(w, h);
    const px = this.maskImg.data;
    const prev = this.prev;
    const n = w * h;
    for (let i = 0, j = 3; i < n; i++, j += 4) {
      // a little smoothing over time to stop edge flicker
      const v = (prev[i] = prev[i] * 0.35 + data[i] * 0.65);
      // sharpen the edge: 0.25 → transparent, 0.75 → solid
      let a = (v - 0.25) * 2;
      a = a < 0 ? 0 : a > 1 ? 1 : a;
      px[j] = a * a * (3 - 2 * a) * 255;
    }
    this.rawCtx.putImageData(this.maskImg, 0, 0);
    const m = this.maskCtx;
    m.globalCompositeOperation = 'copy';
    if (CAN_FILTER) m.filter = EDGE_BLUR;
    m.drawImage(this.raw, 0, 0);
    if (CAN_FILTER) m.filter = 'none';
    this.hasMask = true;
  }

  // GPU path broke at runtime (e.g., graphics context lost): try CPU once, otherwise give up.
  async fallBack() {
    if (this.switching) return;
    this.switching = true;
    try { this.seg && this.seg.close(); } catch (e) { /* ignore */ }
    this.seg = null;
    if (this.delegate === 'GPU') {
      try {
        this.seg = await this.create('CPU');
        this.errors = 0;
        this.switching = false;
        return;
      } catch (e) {
        console.warn('CPU fallback failed', e);
      }
    }
    this.ready = false;
    this.failed = true;
    this.hasMask = false;
    this.switching = false;
  }
}

export async function fetchFirst(urls) {
  let last;
  for (const url of urls) {
    try {
      const r = await fetch(url, { mode: 'cors' });
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
      return new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('Model download failed');
}
