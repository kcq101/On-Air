// recorder.js — records the canvas + audio, then saves or shares the file.

import { FPS } from './renderer.js';

// Best first. MP4 with H.264 + AAC plays everywhere, including family iPhones.
// Plain "video/mp4" is NOT first on purpose: some Chrome builds put VP9 inside it.
const TYPES = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,opus',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

// "video/mp4;codecs=avc1.42E01F,mp4a.40.2" → { label: "MP4 · H.264 + AAC", iphoneSafe: true }
export function describeType(mime) {
  const m = (mime || '').toLowerCase();
  const container = m.includes('mp4') ? 'MP4' : 'WEBM';
  const v = /avc|h264/.test(m) ? 'H.264' : m.includes('vp9') ? 'VP9' : m.includes('vp8') ? 'VP8' : m.includes('av01') ? 'AV1' : '';
  const a = m.includes('mp4a') ? 'AAC' : m.includes('opus') ? 'Opus' : '';
  const parts = [v, a].filter(Boolean).join(' + ');
  return {
    label: parts ? `${container} · ${parts}` : container,
    iphoneSafe: container === 'MP4' && v === 'H.264' && a !== 'Opus',
  };
}

export function pickMimeType() {
  if (!window.MediaRecorder) return null;
  for (const t of TYPES) {
    try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) { /* ignore */ }
  }
  return '';
}

export function canRecord() {
  return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
}

export class Recorder {
  constructor(canvas) {
    this.canvas = canvas;
    this.chunks = [];
  }

  start(audioTrack) {
    const mime = pickMimeType();
    const vStream = this.canvas.captureStream(FPS);
    const tracks = vStream.getVideoTracks();
    if (audioTrack) tracks.push(audioTrack);
    this.stream = new MediaStream(tracks);

    const opts = { videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 };
    if (mime) opts.mimeType = mime;
    this.rec = new MediaRecorder(this.stream, opts);
    this.mime = this.rec.mimeType || mime || 'video/webm';

    this.chunks = [];
    this.rec.ondataavailable = (e) => { if (e.data && e.data.size) this.chunks.push(e.data); };
    this.done = new Promise((resolve) => { this.rec.onstop = () => resolve(this.finish()); });
    this.rec.start(1000);
    this.startedAt = performance.now();
  }

  stop() {
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    return this.done;
  }

  finish() {
    // Stop only the canvas track; the audio track is shared and reused for the next take.
    this.stream.getVideoTracks().forEach((t) => t.stop());
    const full = this.rec.mimeType || this.mime;
    const type = full.split(';')[0] || 'video/webm';
    const blob = new Blob(this.chunks, { type });
    this.chunks = [];
    return {
      blob,
      mime: type,
      fullMime: full,
      ext: type.includes('mp4') ? 'mp4' : 'webm',
      seconds: (performance.now() - this.startedAt) / 1000,
    };
  }
}

export function makeFileName(formatId, ext) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `on-air-${formatId}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
}

export function canShareFile(file) {
  try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); }
  catch (e) { return false; }
}

export function shareFile(file) {
  return navigator.share({ files: [file] });
}

export function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
