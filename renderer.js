// renderer.js — draws every frame onto one 720x1280 canvas (that canvas IS the video):
//   1. format background  2. the kid (background removed)  3. format foreground (desk, graphics)

import { W, H, now } from './gfx.js';

export const FPS = 30;

export class Renderer {
  constructor(canvas, camera, remover) {
    this.canvas = canvas;
    canvas.width = W;
    canvas.height = H;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.camera = camera;
    this.remover = remover;

    this.person = document.createElement('canvas');
    this.person.width = W;
    this.person.height = H;
    this.pctx = this.person.getContext('2d');

    this.format = null;
    this.bgRemoval = true;
    this.running = false;
    this.last = 0;
    this.loop = this.loop.bind(this);
  }

  setFormat(format) {
    this.format = format;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this.raf = requestAnimationFrame(this.loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  loop(ts) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    // Cap at ~30 fps even on 90/120 Hz screens (saves battery, matches the recording).
    if (ts - this.last < 1000 / FPS - 4) return;
    this.last = ts;
    try {
      this.draw(ts);
    } catch (e) {
      console.error('draw error', e);
    }
  }

  draw(ts) {
    const ctx = this.ctx;
    const fmt = this.format;
    const t = now();

    if (fmt) fmt.drawBack(ctx, t);
    else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); }

    if (this.camera.ready) {
      const r = this.remover;
      if (this.bgRemoval && r.ready) {
        const hasMask = r.process((c, w, h) => this.drawVideo(c, w, h), ts);
        if (hasMask) this.drawPerson();
      } else {
        // No green screen (loading, turned off, or not supported): show the real camera.
        this.drawVideo(ctx, W, H);
      }
    }

    if (fmt) fmt.drawFront(ctx, t);
  }

  // Draw the camera frame cropped to fill w x h (9:16), mirrored for the selfie camera.
  drawVideo(c, w, h) {
    const v = this.camera.video;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    const target = w / h;
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (vw / vh > target) { sw = vh * target; sx = (vw - sw) / 2; }
    else { sh = vw / target; sy = (vh - sh) / 2; }
    c.save();
    if (this.camera.mirrored) { c.translate(w, 0); c.scale(-1, 1); }
    c.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
    c.restore();
  }

  // Cut the kid out with the mask and paste them over the background.
  drawPerson() {
    const p = this.pctx;
    p.globalCompositeOperation = 'copy';
    p.imageSmoothingEnabled = true;
    p.imageSmoothingQuality = 'high';
    p.drawImage(this.remover.mask, 0, 0, W, H);
    p.globalCompositeOperation = 'source-in';
    this.drawVideo(p, W, H);
    p.globalCompositeOperation = 'source-over';
    this.ctx.drawImage(this.person, 0, 0);
  }
}
