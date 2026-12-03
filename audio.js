// audio.js — mixes the microphone with sound effects so effects get baked into the video.
//
//   mic ───────────────┐
//                      ├──► recording bus ──► MediaRecorder audio track
//   sound effects ─────┤
//                      └──► phone speaker (so the kids hear them too)
//
// The mic is NEVER sent to the speaker (that would squeal).

let ctx = null;
let recDest = null;   // MediaStreamAudioDestinationNode → track for the recorder
let toSpeaker = null; // GainNode → speakers
let toRecord = null;  // GainNode → recDest
let micNode = null;
let enabled = true;

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    recDest = ctx.createMediaStreamDestination();
    toSpeaker = ctx.createGain();
    toSpeaker.gain.value = 0.9;
    toSpeaker.connect(ctx.destination);
    toRecord = ctx.createGain();
    toRecord.gain.value = 0.7;
    toRecord.connect(recDest);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch (e) {
    console.warn('Audio unavailable', e);
    ctx = null;
  }
  return ctx;
}

export function setSoundsEnabled(on) { enabled = !!on; }

export function connectMic(stream) {
  if (micNode) { try { micNode.disconnect(); } catch (e) { /* ignore */ } micNode = null; }
  if (!ctx || !stream || !stream.getAudioTracks().length) return;
  micNode = ctx.createMediaStreamSource(stream);
  micNode.connect(recDest);
}

// The audio track to hand to MediaRecorder (mic + effects), or null if Web Audio isn't available.
export function getRecordingAudioTrack() {
  return recDest ? recDest.stream.getAudioTracks()[0] || null : null;
}

// ---------- sound effects ----------

function ready() {
  if (!ctx || !enabled) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return true;
}

// Countdown beep (speaker only — recording hasn't started yet).
export function beep(final = false) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = final ? 1320 : 880;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + (final ? 0.45 : 0.16));
  o.connect(g).connect(toSpeaker);
  o.start(t);
  o.stop(t + 0.5);
}

// One brassy chord hit.
function stab(t0, freqs, dur, level, outs) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(level, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(2600, t0);
  f.frequency.exponentialRampToValueAtTime(500, t0 + dur);
  f.connect(g);
  outs.forEach((n) => g.connect(n));
  for (const hz of freqs) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz;
    o.detune.value = Math.random() * 12 - 6;
    o.connect(f);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
}

// Low "boom" under the last hit.
function boom(t0, outs) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(110, t0);
  o.frequency.exponentialRampToValueAtTime(40, t0 + 0.6);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
  o.connect(g);
  outs.forEach((n) => g.connect(n));
  o.start(t0);
  o.stop(t0 + 0.85);
}

// A single note with a quick attack and smooth fade.
function note(t0, hz, dur, level, type, outs) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = hz;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(level, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  outs.forEach((n) => g.connect(n));
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

// Subscribe: "bloop" + bell ding.
export function ding() {
  if (!ready()) return;
  const outs = [toSpeaker, toRecord];
  const t = ctx.currentTime + 0.01;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(260, t);
  o.frequency.exponentialRampToValueAtTime(900, t + 0.08);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o.connect(g);
  outs.forEach((n) => g.connect(n));
  o.start(t);
  o.stop(t + 0.15);
  note(t + 0.07, 1318.5, 0.9, 0.16, 'sine', outs);
  note(t + 0.07, 1975.5, 0.6, 0.07, 'sine', outs);
}

// Like: quick rising sparkle.
export function sparkle() {
  if (!ready()) return;
  const outs = [toSpeaker, toRecord];
  const t = ctx.currentTime + 0.01;
  [1568, 2093, 2637, 3136].forEach((hz, i) => note(t + i * 0.05, hz, 0.2, 0.09, 'triangle', outs));
}

// Milestone: ta-da!
export function fanfare() {
  if (!ready()) return;
  const outs = [toSpeaker, toRecord];
  const t = ctx.currentTime + 0.01;
  [523.25, 659.25, 783.99].forEach((hz, i) => note(t + i * 0.11, hz, 0.16, 0.12, 'triangle', outs));
  [523.25, 659.25, 783.99, 1046.5].forEach((hz) => note(t + 0.36, hz, 0.9, 0.08, 'triangle', outs));
  [261.63].forEach((hz) => note(t + 0.36, hz, 0.9, 0.06, 'square', outs));
}

// Stream alert: bright "ba-DING!"
export function alertChime() {
  if (!ready()) return;
  const outs = [toSpeaker, toRecord];
  const t = ctx.currentTime + 0.01;
  note(t, 1046.5, 0.22, 0.14, 'triangle', outs);
  note(t + 0.12, 1568, 0.55, 0.16, 'triangle', outs);
  note(t + 0.12, 2093, 0.4, 0.05, 'sine', outs);
}

// Hype train: rising whoosh into a big chord.
export function hype() {
  if (!ready()) return;
  const outs = [toSpeaker, toRecord];
  const t = ctx.currentTime + 0.01;
  const o = ctx.createOscillator();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(160, t);
  o.frequency.exponentialRampToValueAtTime(1300, t + 0.45);
  f.type = 'lowpass';
  f.frequency.setValueAtTime(700, t);
  f.frequency.exponentialRampToValueAtTime(4000, t + 0.45);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.1, t + 0.3);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  o.connect(f).connect(g);
  outs.forEach((n) => g.connect(n));
  o.start(t);
  o.stop(t + 0.6);
  [523.25, 659.25, 783.99, 1046.5].forEach((hz) => note(t + 0.45, hz, 0.7, 0.07, 'triangle', outs));
}

// "Dun-dun-DUNNN" breaking-news sting. Goes to the speaker AND into the recording.
export function sting() {
  if (!ready()) return;
  const outs = [toSpeaker, toRecord];
  const t = ctx.currentTime + 0.02;
  const dm = [293.66, 349.23, 440.0];  // D minor
  const bb = [233.08, 293.66, 349.23, 466.16]; // B-flat
  stab(t, dm, 0.2, 0.16, outs);
  stab(t + 0.24, dm, 0.2, 0.16, outs);
  stab(t + 0.5, bb, 1.1, 0.18, outs);
  boom(t + 0.5, outs);
}
