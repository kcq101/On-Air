// renderer.js — draws every frame onto one canvas (that canvas IS the video), 720x1280 or 1280x720:
//   1. format background  2. the kid (background removed)  3. face props  4. format foreground
// The kid fills the whole picture, unless the show sets `camRect` (e.g. a webcam box).

import { SHAPES, now } from './gfx.js';
import { drawProps } from './props.js';

export const FPS = 30;

export class Renderer {
  constructor(canvas, camera, remover, faces) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.camera = camera;
    this.remover = remover;
    this.faces = faces;
    this.prop = null; // id of the prop to draw on faces, or null

    this.person = document.createElement('canvas');
    this.pctx = this.person.getContext('2d');
    this.setShape('tall');

    this.format = null;
    this.bgRemoval = true;
    this.running = false;
    this.last = 0;
    this.loop = this.loop.bind(this);
  }

  // "tall" (720x1280) or "wide" (1280x720). Only change it when not recording.
  setShape(name) {
    const { w, h } = SHAPES[name];
    this.shape = name;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.syncCamRect();
  }

  setFormat(format) {
    this.format = format;
    this.syncCamRect();
  }

  // Where the kid appears: the whole picture, or the box the show asks for.
  syncCamRect() {
    const r = this.format && this.format.camRect;
    this.cam = r
      ? { x: r.x, y: r.y, w: r.w, h: r.h, focusY: r.focusY == null ? 0.45 : r.focusY }
      : { x: 0, y: 0, w: this.w, h: this.h, focusY: 0.5 };
    if (this.person.width !== this.cam.w) this.person.width = this.cam.w;
    if (this.person.height !== this.cam.h) this.person.height = this.cam.h;
    this.remover.setAspect(this.cam.w / this.cam.h);
    if (this.faces) this.faces.setAspect(this.cam.w / this.cam.h);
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
    else { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.w, this.h); }

    if (this.camera.ready) {
      const r = this.remover;
      const cam = this.cam;
      if (this.bgRemoval && r.ready) {
        const hasMask = r.process((c, w, h) => this.drawVideo(c, w, h, cam.focusY), ts);
        if (hasMask) this.drawPerson();
      } else {
        // No green screen (loading, turned off, or not supported): show the real camera.
        ctx.save();
        ctx.translate(cam.x, cam.y);
        this.drawVideo(ctx, cam.w, cam.h, cam.focusY);
        ctx.restore();
      }
      // Props ride on the kid's face (face tracking only runs while a prop is on).
      if (this.prop && this.faces && this.faces.ready) {
        this.faces.process((c, w, h) => this.drawVideo(c, w, h, cam.focusY), ts);
        drawProps(ctx, this.prop, this.faces.list(ts), cam, t);
      }
    }

    if (fmt) fmt.drawFront(ctx, t);
  }

  // Draw the camera frame cropped to fill w x h, mirrored for the selfie camera.
  // focusY picks which part of a tall frame to keep when cropping (0 = top, 0.5 = middle).
  drawVideo(c, w, h, focusY = 0.5) {
    const v = this.camera.video;
    const vw = v.videoWidth;
    const vh = v.videoHeight;
    const target = w / h;
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (vw / vh > target) { sw = vh * target; sx = (vw - sw) / 2; }
    else { sh = vw / target; sy = (vh - sh) * focusY; }
    c.save();
    if (this.camera.mirrored) { c.translate(w, 0); c.scale(-1, 1); }
    c.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
    c.restore();
  }

  // Cut the kid out with the mask and paste them over the background.
  drawPerson() {
    const p = this.pctx;
    const cam = this.cam;
    p.globalCompositeOperation = 'copy';
    p.imageSmoothingEnabled = true;
    p.imageSmoothingQuality = 'high';
    p.drawImage(this.remover.mask, 0, 0, cam.w, cam.h);
    p.globalCompositeOperation = 'source-in';
    this.drawVideo(p, cam.w, cam.h, cam.focusY);
    p.globalCompositeOperation = 'source-over';
    this.ctx.drawImage(this.person, cam.x, cam.y);
  }
}
