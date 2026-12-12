// Signal type: a neon sign. The letters hang there as dark outlines (the unlit tube), then come on one at a time with a
// short flicker, and stay lit with a soft violet glow. A port of the owner's SignalType (React) to plain DOM: three
// layers to a letter (the outline, the glow, the lit tube), each letter lit on a time of its own. The settings are ours.
//
//   <link rel="stylesheet" href="css/fx/signal-type.css">
//   <h1 data-fx-signal>Lost in the void.</h1>
//   <script type="module" src="js/fx/signal-type.js"></script>
//
// It happens once, in under a second, and then nothing moves: there is no idle stutter, no flicker near the mouse, no
// click that cycles it (the original has all three). The words stay the heading's own words: the letters are drawn
// from the heading's text, the heading is named with an aria-label of the same words, and what it says to a search
// engine is the plain text the page was sent with. The letters are laid out where the plain letters were (the pairs a
// font kerns are kept), so the heading takes the same box before, during and after.
//
// With reduced motion the heading is left as plain text. Until the sign is built the heading is held invisible by
// css/fx/signal-type.css, for at most two and a half seconds, so that plain white text never flashes before the tube;
// if the page was that slow the heading has already been shown and is left alone.
// The state is on the heading as data-fx-state: off (built, dark), play (flickering on), on (lit), plain (left alone);
// data-fx-flicker is when the last letter catches, in seconds (under one).

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const SVG = 'http://www.w3.org/2000/svg';

// Ours: a short, quiet power-on. `budget` is when the last letter has finished flickering, in seconds.
const LOOK = {
  glow: 0.8,          // 0 to 1: how much glow the lit tube carries (the resting glow is 45% of this)
  flash: 0.55,        // how far the glow flares as a letter catches (the original's 1 is a hard ping)
  delay: 0.1,         // seconds before the first letter
  stagger: 0.022,     // seconds between one letter's start and the next one's (in a shuffled order)
  budget: 0.78,       // the last flicker is over by this time
  settle: 0.4,        // and the glow has eased to its resting level this long after a letter's last step
  outline: 1.25,      // how thick the unlit outline is, in pixels
  outlineOpacity: 0.34,
  seed: 11,
};

const random = (seed) => {
  let state = (Math.floor(seed * 7919) ^ 0x5bd1e995) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const segment = (text) => (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment)
  : Array.from(text));

/** One letter's power-on: one or two quick catches (some only half-bright), then on for good. Steps are { at, level, flash }. */
function ignition(next, start) {
  const steps = [];
  let at = start;
  const catches = next() < 0.55 ? 2 : 1;
  for (let k = 0; k < catches; k++) {
    const on = 0.02 + next() * 0.05, gap = 0.035 + next() * 0.1;
    steps.push({ at, level: next() < 0.4 ? 0.3 + next() * 0.3 : 0.7 + next() * 0.3, flash: 0.55 });
    steps.push({ at: at + on, level: 0 });
    at += on + gap;
  }
  steps.push({ at, level: 1, flash: 1 });
  return steps;
}

let counter = 0;

/** Turns the heading `el` into the sign. Returns { destroy } or null (the heading is left as it was). */
export function mountSignal(el, options = {}) {
  if (!el || el.dataset.fxState) return null;
  const look = { ...LOOK, ...options };
  const node = el.firstChild;
  const late = el.getAnimations().some((a) => a.animationName === 'fx-signal-failsafe' && a.playState === 'finished');   // the page was slow: the heading is already on show
  if (calm.matches || late || el.childNodes.length !== 1 || node.nodeType !== Node.TEXT_NODE || !node.data.trim()) { el.dataset.fxState = 'plain'; return null; }
  const text = node.data;
  const steady = clamp(look.glow * 0.45, 0, 1);

  // Where each letter is now, so that the sign can be set exactly there.
  const parts = segment(text);
  const range = document.createRange();
  const was = [];
  let at = 0;
  for (const part of parts) {
    range.setStart(node, at); range.setEnd(node, at + part.length); at += part.length;
    const box = range.getBoundingClientRect();
    was.push({ left: box.left, top: box.top });
  }

  // The letters: a word is one unbreakable piece; a letter holds its own character (so the heading's text is the same
  // text) and draws the dark outline and the glow from two pseudo-elements that repeat it (css/fx/signal-type.css).
  const id = `fx-signal-ring-${++counter}`;
  const wrap = document.createElement('span');
  wrap.className = 'fx-sg-text';
  wrap.setAttribute('aria-hidden', 'true');
  const glyphs = [];
  let word = null;
  parts.forEach((part, index) => {
    if (/^\s+$/.test(part)) { wrap.append(document.createTextNode(part)); word = null; return; }
    if (!word) { word = document.createElement('span'); word.className = 'fx-sw'; wrap.append(word); }
    const letter = document.createElement('span');
    letter.className = 'fx-sg';
    letter.dataset.ch = part;
    letter.textContent = part;
    word.append(letter);
    glyphs.push({ el: letter, index, steps: [], lit: -1, glow: -1 });
  });
  // The outline is the letter's shape grown by a pixel, minus the letter: a ring in the tube's colour.
  const defs = document.createElementNS(SVG, 'svg');
  defs.setAttribute('class', 'fx-sg-defs');
  defs.setAttribute('width', '0'); defs.setAttribute('height', '0');
  defs.setAttribute('aria-hidden', 'true'); defs.setAttribute('focusable', 'false');
  defs.innerHTML = `<filter id="${id}" x="-25%" y="-25%" width="150%" height="150%" color-interpolation-filters="sRGB">`
    + `<feMorphology in="SourceAlpha" operator="dilate" radius="${look.outline}" result="grown"/>`
    + '<feComposite in="grown" in2="SourceAlpha" operator="out" result="ring"/>'
    + `<feFlood flood-color="currentColor" flood-opacity="${look.outlineOpacity}"/><feComposite in2="ring" operator="in"/></filter>`;

  const before = el.getBoundingClientRect();
  el.style.setProperty('--fx-ring', `url(#${id})`);
  el.style.setProperty('--fx-steady', steady.toFixed(3));
  el.setAttribute('aria-label', text.trim());
  el.dataset.fxState = 'off';
  el.replaceChildren(defs, wrap);

  // Kerning: a letter in a box of its own has lost the font's pairing with its neighbour. Put it back, so every
  // letter sits where it did and the heading is no wider or narrower than it was.
  const now = glyphs.map((g) => g.el.getBoundingClientRect());
  glyphs.forEach((g, k) => {
    const next = glyphs[k + 1];
    if (!next || next.index !== g.index + 1 || Math.abs(was[g.index].top - was[next.index].top) > 2) return;
    const fix = (was[next.index].left - was[g.index].left) - (now[k + 1].left - now[k].left);
    if (Math.abs(fix) > 0.04 && Math.abs(fix) < 12) g.el.style.marginRight = `${fix.toFixed(3)}px`;
  });
  const after = el.getBoundingClientRect();
  if (Math.abs(after.height - before.height) > 1.5) console.warn('signal type: the heading changed height', before.height, after.height);

  // The timeline. Every letter gets its own flicker, in a shuffled order; if it runs long it is squeezed to the budget.
  const next = random(look.seed);
  const order = glyphs.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  glyphs.forEach((g, k) => { g.steps = ignition(next, look.delay + order.indexOf(k) * look.stagger + next() * look.stagger * 0.8); });
  const lastCatch = Math.max(...glyphs.map((g) => g.steps.at(-1).at));
  const squeeze = lastCatch > look.budget ? look.budget / lastCatch : 1;
  for (const g of glyphs) for (const s of g.steps) s.at *= squeeze;
  const total = lastCatch * squeeze + look.settle;
  el.dataset.fxFlicker = (lastCatch * squeeze).toFixed(3);

  /** A letter at time t: how lit it is, and how much it glows (it flares as it catches, then eases back to rest). */
  const sample = (steps, t) => {
    let i = -1;
    while (i + 1 < steps.length && steps[i + 1].at <= t) i++;
    if (i < 0 || steps[i].level <= 0) return [0, 0];
    const s = steps[i], rest = s.level * steady;
    const peak = clamp(rest + s.level * look.flash * 0.55 * (s.flash ?? 1), 0, 1);
    return [s.level, rest + (peak - rest) * Math.exp(-(t - s.at) / 0.09)];
  };

  let raf = 0, t0 = 0, finished = false;
  const paint = (t) => {
    for (const g of glyphs) {
      const [lit, glow] = sample(g.steps, t);
      const l = Math.round(lit * 100) / 100, w = Math.round(glow * 100) / 100;
      if (l !== g.lit) { g.lit = l; g.el.style.setProperty('--lit', String(l)); }
      if (w !== g.glow) { g.glow = w; g.el.style.setProperty('--glow', String(w)); }
    }
  };
  const settle = () => {
    finished = true;
    for (const g of glyphs) { g.el.style.removeProperty('--lit'); g.el.style.removeProperty('--glow'); }
    el.dataset.fxState = 'on';
  };
  const frame = (stamp) => {
    raf = 0;
    if (!t0) t0 = stamp;   // the clock starts at the first picture shown (a tab opened in the background waits)
    const t = (stamp - t0) / 1000;
    if (t >= total) { settle(); return; }
    paint(t);
    raf = requestAnimationFrame(frame);
  };
  const ignite = () => {
    if (finished || raf) return;
    el.dataset.fxState = 'play';
    paint(0);
    raf = requestAnimationFrame(frame);
  };
  ignite();

  return {
    destroy() {
      cancelAnimationFrame(raf); raf = 0;
      el.replaceChildren(document.createTextNode(text));
      el.removeAttribute('aria-label');
      el.style.removeProperty('--fx-ring'); el.style.removeProperty('--fx-steady');
      el.dataset.fxState = 'plain';
    },
  };
}

const kit = new Map();
const start = () => { for (const el of document.querySelectorAll('[data-fx-signal]')) { const one = mountSignal(el); if (one) kit.set(el, one); } };
const waitForFonts = () => Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]);
// The letters are measured, so the font must be there: the heading is held invisible (css) until it is.
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => waitForFonts().then(start), { once: true });
else waitForFonts().then(start);
