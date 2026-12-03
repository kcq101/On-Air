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
