// app.js — screens and the record flow: Home → Studio → (3-2-1) → Recording → Review.

import { loadSettings, saveSettings, resetSettings, getPath, setPath, MAX_HEADLINES } from './settings.js';
import * as audio from './audio.js';
import { Camera, BackgroundRemover } from './camera.js';
import { FaceTracker } from './faces.js';
import { PROPS } from './props.js';
import { Renderer } from './renderer.js';
import { Recorder, canRecord, describeType, makeFileName, canShareFile, shareFile, downloadFile } from './recorder.js';
import { now } from './gfx.js';
import NewsDesk from './format-news.js';
import VideoStar from './format-videostar.js';
import LiveStream from './format-live.js';

const APP_VERSION = 'v1.6';
const MAX_SECONDS = 60;

// Add new formats here as they're built.
const FORMATS = [NewsDesk, VideoStar, LiveStream];
const COMING_SOON = [];

const $ = (sel) => document.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let settings = loadSettings();
const camera = new Camera($('#cam'));
const remover = new BackgroundRemover();
const faces = new FaceTracker();
const renderer = new Renderer($('#out'), camera, remover, faces);

let screen = 'home';
let shape = settings.wide ? 'wide' : 'tall'; // tall = phone 9:16, wide = TV 16:9
let fmtDef = null;   // format definition (e.g. NewsDesk)
let fmt = null;      // running format instance
let micStream = null;
let mode = 'idle';   // idle | countdown | recording | stopping
let session = 0;     // bumps each time the studio opens/closes (cancels stale async work)
let cdToken = 0;
let recorder = null;
let recStart = 0;
let recTimer = 0;
let take = null;     // { blob, file, url, kept, ... }
let wakeLock = null;
let propId = settings.prop || 'none';
let trayTimer = 0;
let playing = false;  // Free Play: show mode without recording
let playIdle = 0;

// Wait (briefly) for the fonts so graphics measure correctly.
const fontsReady = Promise.race([
  Promise.all([
    document.fonts.load('700 40px Oswald'),
    document.fonts.load('500 40px Oswald'),
    document.fonts.load('700 40px Fredoka'),
    document.fonts.load('500 40px Fredoka'),
  ]),
  sleep(2500),
]).catch(() => {});

// ------------------------------------------------------------ screens

function show(name) {
  screen = name;
  for (const id of ['home', 'studio', 'review', 'settings']) {
    $('#' + id).classList.toggle('hidden', id !== name);
  }
}

let toastTimer = 0;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

function setStatus(msg, isError = false) {
  const s = $('#status');
  s.textContent = msg;
  s.classList.toggle('error', isError);
  s.classList.remove('hidden');
}
function clearStatus() {
  $('#status').classList.add('hidden');
}

async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (e) { /* not supported or not allowed: fine */ }
}

// ------------------------------------------------------------ home

function buildHome() {
  const list = $('#show-list');
  list.innerHTML = '';
  for (const def of FORMATS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'show-card';
    b.style.setProperty('--card', def.color);
    b.innerHTML = `<span class="emoji">${def.emoji}</span><span>${def.name}</span>`;
    b.addEventListener('click', () => openStudio(def));
    list.appendChild(b);
  }
  for (const s of COMING_SOON) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'show-card soon';
    b.disabled = true;
    b.innerHTML = `<span class="emoji">${s.emoji}</span><span>${s.name}<small>Coming soon</small></span>`;
    list.appendChild(b);
  }
  $('#version').textContent = `On Air ${APP_VERSION}`;
}

// ------------------------------------------------------------ studio

async function openStudio(def) {
  const my = ++session;
  if (shape === 'wide') applyOrientation(); // full screen + sideways; must happen during the tap
  audio.initAudio(); // must happen during the tap
  audio.setSoundsEnabled(settings.sounds);
  show('studio');
  setMode('idle');
  setStatus('🎬 Warming up the studio…');

  await fontsReady;
  if (my !== session) return;

  fmtDef = def;
  renderer.bgRemoval = settings.bgRemoval;
  applyShape();
  renderer.start();
  keepAwake(true);

  // Camera + mic (one permission prompt the first time)
  try {
    const mic = await camera.start('user', true); // always open on the selfie camera
    if (my !== session) { camera.stop(); stopMic(mic); return; }
    micStream = mic;
    audio.connectMic(micStream);
    if (!micStream) toast('🎤 No microphone, so videos will be silent', 3500);
  } catch (e) {
    if (my !== session) return;
    console.error(e);
    showCameraError(e);
    return;
  }

  // Magic green screen (downloads once, then cached)
  if (settings.bgRemoval && !remover.failed) {
    if (!remover.ready) setStatus('✨ Loading the magic green screen…');
    const ok = await remover.load();
    if (my !== session) return;
    if (!ok) toast("Green screen didn't load. Using the real background.", 4000);
  }
  clearStatus();

  // Bring back the last prop, if any
  renderer.prop = propId === 'none' ? null : propId;
  if (renderer.prop) ensureFaces();
}

function closeStudio() {
  toggleTray(false);
  exitPlay(true);
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  session++;
  cancelCountdown();
  renderer.stop();
  camera.stop();
  stopMic(micStream);
  micStream = null;
  audio.connectMic(null);
  keepAwake(false);
  clearStatus();
  show('home');
}

function stopMic(stream) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
}

function showCameraError(e) {
  const name = e && e.name;
  let msg = "📷 The camera didn't start. Tap Home and try again.";
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    msg = '📷 Camera is blocked. Tap the icon left of the web address → Permissions → allow Camera and Microphone. Then tap Home and try again.';
  } else if (name === 'NotReadableError' || name === 'AbortError') {
    msg = '📷 Another app is using the camera. Close it, then tap Home and try again.';
  } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    msg = '📷 No camera found on this device.';
  } else if (name === 'InsecureContextError' || !window.isSecureContext) {
    msg = '📷 The camera needs the https:// GitHub Pages link.';
  }
  setStatus(msg, true);
}

// The show's buttons appear in two places: under the preview, and floating in Free Play.
// The 🎭 props button comes first in both.
function buildFormatButtons() {
  for (const wrap of [$('#fmt-buttons'), $('#play-buttons')]) {
    wrap.innerHTML = '';
    const pb = document.createElement('button');
    pb.type = 'button';
    pb.className = 'fmt-btn props-btn';
    pb.textContent = '🎭';
    pb.setAttribute('aria-label', 'Props');
    pb.addEventListener('click', () => {
      toggleTray();
      if (playing) wakePlayUI();
    });
    wrap.appendChild(pb);
    for (const btn of fmt.buttons || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fmt-btn';
      b.textContent = `${btn.emoji} ${btn.label}`;
      if (btn.color) b.style.setProperty('--btn', btn.color);
      b.addEventListener('click', () => {
        btn.tap();
        refreshFormatButtons();
        if (playing) wakePlayUI();
      });
      b._def = btn;
      wrap.appendChild(b);
    }
  }
  refreshFormatButtons();
}

function refreshFormatButtons() {
  for (const b of document.querySelectorAll('.fmt-btn')) {
    if (b._def) b.classList.toggle('on', !!(b._def.isOn && b._def.isOn()));
    else b.classList.toggle('active', propId !== 'none');
  }
}

// ------------------------------------------------------------ props

function buildPropTray() {
  const list = $('#prop-list');
  list.innerHTML = '';
  for (const p of PROPS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'prop-tile';
    b.dataset.id = p.id;
    b.innerHTML = `<span>${p.emoji}</span><small>${p.name}</small>`;
    b.addEventListener('click', () => {
      setProp(p.id);
      armTray();
      if (playing) wakePlayUI();
    });
    list.appendChild(b);
  }
  refreshPropTray();
}

function refreshPropTray() {
  for (const b of $('#prop-list').children) b.classList.toggle('on', b.dataset.id === propId);
  refreshFormatButtons();
}

// open = true/false, or leave out to flip it. It closes by itself after a few seconds.
function toggleTray(open) {
  const tray = $('#prop-tray');
  const show = open === undefined ? tray.classList.contains('hidden') : open;
  tray.classList.toggle('hidden', !show);
  clearTimeout(trayTimer);
  if (show) armTray();
}

function armTray() {
  clearTimeout(trayTimer);
  trayTimer = setTimeout(() => toggleTray(false), 6000);
}

function setProp(id) {
  propId = id;
  settings.prop = id;
  saveSettings(settings);
  renderer.prop = id === 'none' ? null : id;
  refreshPropTray();
  if (renderer.prop) ensureFaces();
}

// Face tracking downloads once (about 4 MB), the first time a prop is used.
async function ensureFaces() {
  if (faces.ready) return true;
  if (faces.failed) {
    toast("Props aren't working on this phone 😢", 3000);
    return false;
  }
  if (!faces.loading) toast('🎭 Getting the props ready…', 2500);
  const ok = await faces.load();
  if (!ok) toast("Props didn't load. Check the internet and try again.", 3500);
  return ok;
}

// ------------------------------------------------------------ TV shape (widescreen)

// Rebuild the show for the current shape (canvas size, layout; the renderer matches the green-screen crop).
function applyShape() {
  renderer.setShape(shape);
  fmt = fmtDef.create(settings, audio, shape);
  renderer.setFormat(fmt);
  buildFormatButtons();
  fmt.start(now());
  document.body.classList.toggle('wide', shape === 'wide');
  $('#btn-wide').textContent = shape === 'wide' ? '📱' : '📺';
  $('#wide-label').textContent = shape === 'wide' ? 'Phone' : 'TV';
}

function toggleWide() {
  if (mode !== 'idle' || !fmtDef) return;
  shape = shape === 'wide' ? 'tall' : 'wide';
  settings.wide = shape === 'wide';
  saveSettings(settings);
  applyOrientation(); // first, while we still have the tap
  applyShape();
}

// Wide (and Free Play) use full screen, which lets the app turn itself sideways even when
// the phone's auto-rotate is off. Tall without Free Play leaves full screen.
function applyOrientation() {
  const wide = shape === 'wide';
  const o = screen.orientation;
  const lock = () => {
    if (o && o.lock && document.fullscreenElement) o.lock(wide ? 'landscape' : 'portrait').catch(() => {});
  };
  if (wide || playing) {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {});
    } else {
      lock();
    }
  } else if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
}

// ------------------------------------------------------------ free play

function enterPlay() {
  if (mode !== 'idle' || !fmt || playing) return;
  playing = true;
  document.body.classList.add('playing');
  $('#play-ui').classList.remove('hidden');
  applyOrientation(); // full screen (needs the tap)
  fmt.onRecordStart && fmt.onRecordStart(now()); // the show "starts": replay the intro
  refreshFormatButtons();
  wakePlayUI();
}

// fromSystem: the phone already left full screen (back gesture), so don't touch it.
function exitPlay(fromSystem = false) {
  if (!playing) return;
  playing = false;
  clearTimeout(playIdle);
  document.body.classList.remove('playing');
  $('#play-ui').classList.add('hidden');
  if (!fromSystem) applyOrientation();
}

function wakePlayUI() {
  const ui = $('#play-ui');
  ui.classList.remove('idle');
  clearTimeout(playIdle);
  playIdle = setTimeout(() => {
    ui.classList.add('idle');
    toggleTray(false);
  }, 4000);
}

// In Free Play, tapping the picture shows the buttons (or hides them if they're showing).
function onStageTap(e) {
  if (!playing) return;
  const ui = $('#play-ui');
  if (ui.classList.contains('idle')) { wakePlayUI(); return; }
  if (!e.target.closest('button') && !e.target.closest('#prop-tray')) {
    clearTimeout(playIdle);
    ui.classList.add('idle');
    toggleTray(false);
  }
}

async function flipCamera() {
  if (mode !== 'idle') return;
  const btn = $('#btn-flip');
  btn.disabled = true;
  try {
    await camera.flip();
  } catch (e) {
    console.warn(e);
    toast("Couldn't switch cameras");
    try { await camera.start(camera.facing, false); } catch (e2) { showCameraError(e2); }
  }
  btn.disabled = false;
}

async function restartCameraIfNeeded() {
  if (camera.live) return;
  try { await camera.start(camera.facing, false); } catch (e) { showCameraError(e); }
}

// ------------------------------------------------------------ recording

function setMode(m) {
  mode = m;
  const rec = $('#btn-rec');
  rec.classList.toggle('counting', m === 'countdown');
  rec.classList.toggle('recording', m === 'recording');
  rec.disabled = m === 'stopping';
  $('#rec-label').textContent = m === 'recording' ? 'Stop' : m === 'countdown' ? 'Cancel' : 'Record';
  const busy = m !== 'idle';
  $('#ctl-home').classList.toggle('invisible', busy);
  $('#ctl-flip').classList.toggle('invisible', busy);
  $('#ctl-play').classList.toggle('invisible', busy);
  $('#ctl-wide').classList.toggle('invisible', busy);
  $('#rec-pill').classList.toggle('hidden', m !== 'recording');
  $('#rec-bar').classList.toggle('hidden', m !== 'recording');
}

function onRecordTap() {
  if (mode === 'idle') startCountdown();
  else if (mode === 'countdown') cancelCountdown();
  else if (mode === 'recording') stopRecording();
}

async function startCountdown() {
  if (!canRecord()) { toast("This browser can't record video 😢", 3500); return; }
  if (!camera.ready) { toast('The camera is still starting…'); return; }
  audio.initAudio();
  const token = ++cdToken;
  setMode('countdown');
  const cd = $('#countdown');
  cd.classList.remove('hidden');
  for (const n of [3, 2, 1]) {
    cd.textContent = n;
    cd.classList.remove('pop');
    void cd.offsetWidth; // restart the animation
    cd.classList.add('pop');
    audio.beep(false);
    await sleep(1000);
    if (token !== cdToken) return;
  }
  cd.classList.add('hidden');
  audio.beep(true);
  beginRecording();
}

function cancelCountdown() {
  cdToken++;
  $('#countdown').classList.add('hidden');
  if (mode === 'countdown') setMode('idle');
}

function beginRecording() {
  fmt.onRecordStart && fmt.onRecordStart(now());
  refreshFormatButtons();
  recorder = new Recorder($('#out'));
  const track = audio.getRecordingAudioTrack() || (micStream && micStream.getAudioTracks()[0]) || null;
  try {
    recorder.start(track);
  } catch (e) {
    console.error(e);
    toast('Recording failed to start: ' + e.message, 4000);
    recorder = null;
    setMode('idle');
    return;
  }
  recStart = performance.now();
  setMode('recording');
  updateRecUI();
  recTimer = setInterval(updateRecUI, 200);
}

function updateRecUI() {
  const secs = (performance.now() - recStart) / 1000;
  const shown = Math.min(MAX_SECONDS, Math.floor(secs));
  $('#rec-time').textContent = `0:${String(shown).padStart(2, '0')}`;
  $('#rec-fill').style.width = `${Math.min(100, (secs / MAX_SECONDS) * 100)}%`;
  const ending = secs >= MAX_SECONDS - 10;
  $('#rec-pill').classList.toggle('ending', ending);
  $('#rec-bar').classList.toggle('ending', ending);
  if (secs >= MAX_SECONDS) stopRecording();
}

async function stopRecording() {
  if (mode !== 'recording' || !recorder) return;
  clearInterval(recTimer);
  setMode('stopping');
  const result = await recorder.stop();
  recorder = null;
  setMode('idle');
  if (!result.blob.size) {
    toast('Oops, nothing got recorded. Try again!', 3500);
    return;
  }
  showReview(result);
}

// ------------------------------------------------------------ review

function showReview(result) {
  toggleTray(false);
  renderer.stop();
  const file = new File([result.blob], makeFileName(fmtDef.id, result.ext), { type: result.mime });
  take = { ...result, file, url: URL.createObjectURL(result.blob), kept: false };
  const v = $('#playback');
  v.src = take.url;
  v.play().catch(() => {});
  const mb = (result.blob.size / 1e6).toFixed(1);
  const kind = describeType(result.fullMime);
  $('#review-info').textContent =
    `${Math.round(result.seconds)} sec · ${kind.label} · ${mb} MB` + (kind.iphoneSafe ? '' : ' · may not play on iPhone');
  $('#btn-share').classList.toggle('hidden', !canShareFile(file));
  show('review');
}

function discardTake() {
  const v = $('#playback');
  v.pause();
  v.removeAttribute('src');
  v.load();
  if (take) URL.revokeObjectURL(take.url);
  take = null;
}

async function onShare() {
  if (!take) return;
  try {
    await shareFile(take.file);
    take.kept = true;
  } catch (e) {
    if (e && e.name === 'AbortError') return; // closed the share sheet
    console.warn(e);
    toast("Couldn't share, so it was saved instead", 3500);
    downloadFile(take.file);
    take.kept = true;
  }
}

function onSave() {
  if (!take) return;
  downloadFile(take.file);
  take.kept = true;
  toast("💾 Saved! It's in your Downloads.", 3500);
}

async function onAgain() {
  if (take && !take.kept && !confirm('Throw away this video?')) return;
  discardTake();
  show('studio');
  setMode('idle');
  await restartCameraIfNeeded();
  renderer.start();
  fmt.start(now());
  refreshFormatButtons();
}

// ------------------------------------------------------------ settings

let saveTimer = 0;

function openSettings() {
  fillSettingsForm();
  show('settings');
}

function fillSettingsForm() {
  for (const el of $('#settings-form').elements) {
    if (!el.name) continue;
    const v = getPath(settings, el.name);
    if (el.type === 'checkbox') el.checked = !!v;
    else if (Array.isArray(v)) el.value = v.join('\n');
    else el.value = v == null ? '' : v;
  }
}

function onSettingsInput(e) {
  const el = e.target;
  if (!el.name) return;
  let v;
  if (el.type === 'checkbox') v = el.checked;
  else if (el.dataset.list) {
    const max = parseInt(el.dataset.list, 10) || MAX_HEADLINES;
    v = el.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, max);
  }
  else v = el.value;
  setPath(settings, el.name, v);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveSettings(settings), 300);
}

function closeSettings() {
  clearTimeout(saveTimer);
  saveSettings(settings);
  show('home');
}

function onReset() {
  if (!confirm('Reset all settings to the defaults?')) return;
  settings = resetSettings();
  saveSettings(settings);
  fillSettingsForm();
  toast('Settings reset');
}

// ------------------------------------------------------------ app lifecycle

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (mode === 'recording') stopRecording();
    else if (mode === 'countdown') cancelCountdown();
  } else if (screen === 'studio') {
    keepAwake(true);
    restartCameraIfNeeded();
  }
});

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && playing) exitPlay(true); // Android back gesture leaves Free Play
});

$('#btn-home').addEventListener('click', closeStudio);
$('#btn-play').addEventListener('click', enterPlay);
$('#btn-wide').addEventListener('click', toggleWide);
$('#btn-play-exit').addEventListener('click', () => exitPlay());
$('#studio .stage').addEventListener('pointerdown', onStageTap);
$('#btn-flip').addEventListener('click', flipCamera);
$('#btn-rec').addEventListener('click', onRecordTap);
$('#btn-share').addEventListener('click', onShare);
$('#btn-save').addEventListener('click', onSave);
$('#btn-again').addEventListener('click', onAgain);
$('#btn-open-settings').addEventListener('click', openSettings);
$('#btn-settings-done').addEventListener('click', closeSettings);
$('#btn-reset').addEventListener('click', onReset);
$('#settings-form').addEventListener('input', onSettingsInput);

buildHome();
buildPropTray();
