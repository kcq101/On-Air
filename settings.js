// settings.js — defaults + saving on this device (localStorage). Nothing leaves the phone.

const KEY = 'onair.settings.v1';

export const DEFAULTS = {
  bgRemoval: true, // "magic green screen"
  sounds: true,    // countdown beeps + show sound effects
  wide: false,     // widescreen (16:9) for TVs; remembered between visits
  prop: 'none',    // face prop (see props.js); remembered between visits
  news: {
    station: 'ON AIR NEWS',
    location: 'Phoenixville',
    reporter: 'Super Reporter',
    reporterTitle: 'Chief News Anchor',
    breaking: 'Ice cream truck spotted on our street!',
    headlines: [
      'Local kid says broccoli is "not that bad"',
      'Dog caught napping on the couch again',
      'Scientists agree: bedtime is way too early',
      'Pancakes for dinner? Experts say YES',
      'Cat knocks cup off table for the 100th time',
      'Weather today: 100% chance of fun',
      'Lego found the hard way: with a bare foot',
      'Family votes for extra recess, motion passes',
    ],
  },
  star: {
    channel: 'Super Fun Channel',
    commenters: ['Grandma', 'Grandpa', 'Mom', 'Dad', 'Uncle', 'Aunt', 'The Dog', 'Best Friend'],
    comments: [
      'This is the BEST video ever!!',
      'Subscribed! 🔔',
      'LOL 😂😂😂',
      'So cool 😎',
      'Part 2 please!!',
      'First!',
      'You are my favorite video star ⭐',
      'I watched this 10 times',
      'Epic! 🔥',
      'Love this ❤️',
      'Say hi to me next time!',
      'Best channel ever 👍',
    ],
  },
  live: {
    channel: 'SuperGamerKid',
    chatters: [
      'Grandma', 'Grandpa', 'Mom', 'Dad', 'Uncle', 'The Dog',
      'PizzaNinja42', 'xX_DinoKing_Xx', 'BananaBoss', 'LaserLlama',
      'WaffleWizard', 'TacoTurtle', 'SockMonster7', 'NoodleHero',
    ],
    messages: [
      'LETS GOOO 🔥',
      'nice jump!!',
      'GG',
      'lol 😂',
      'W streamer',
      'can you say hi to me?',
      'that was EPIC',
      'so many coins 🪙',
      'first time here, love it!',
      'how are you so good',
      'best stream ever ⭐',
      'ooh that was close',
      'go go go!!',
      'wave at the camera 👋',
      '10/10',
      'can I play next?',
    ],
  },
};

// Default limit for one-per-line lists in Settings (a textarea's data-list can override it).
export const MAX_HEADLINES = 12;

const clone = (o) => JSON.parse(JSON.stringify(o));
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

// Copy saved values over the defaults, keeping only keys/types we know about.
function merge(base, saved) {
  if (!isObj(saved)) return base;
  for (const k of Object.keys(base)) {
    const b = base[k];
    const s = saved[k];
    if (s === undefined) continue;
    if (isObj(b)) merge(b, s);
    else if (Array.isArray(b)) { if (Array.isArray(s)) base[k] = s.filter((x) => typeof x === 'string'); }
    else if (typeof s === typeof b) base[k] = s;
  }
  return base;
}

export function loadSettings() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* ignore */ }
  return merge(clone(DEFAULTS), saved);
}

export function saveSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* storage full or blocked */ }
}

export function resetSettings() {
  try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  return clone(DEFAULTS);
}

// Helpers for "news.station"-style paths used by the settings form.
export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}
export function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] = o[k] || {}), obj);
  target[last] = value;
}
