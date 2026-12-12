// Letter reels: the letters of a heading roll like the reels of a slot machine and settle, left to right, on their own
// letters. A port of the "GlyphLottery" component the owner picked, as plain DOM (no React, no library), made short.
//
//   import { glyphLottery } from './fx/glyph-lottery.js';     (and css/fx/glyph-lottery.css)
//   const reels = glyphLottery(heading, { accent: '#5cc8f5' });   // null where reduced motion is asked for
//   reels?.spin({ delay: 600 });   // nothing is seen of the letters until then
//   await reels?.done;             // the letters have landed, and the heading is plain text again
//
// The heading's words are the real ones all through. While the reels run, a screen reader is given them in a clipped
// span (.gl-sr) and the reels are hidden from it; when the last letter has landed the heading is put back to its
// plain text, exactly the words it began with. finish() lands everything at once (a press, closing) and destroy() puts
// the heading back without waiting.
//
// Each reel is as wide as the letter it will land on, measured in the plain text first (kerning and all), and the
// letter sits where it sits in plain text (the letters it rolls through are centred on it), so the line breaks and
// the letters beside it do not move. The whole thing takes at most `maxMs` (860) from spin(): the
// letters start together and stop one after another, then each one eases into place over a quarter of a second,
// turning from the colour of `accent` to the heading's own as it lands.
//
// Options: text (default: the heading's text), accent (a colour), maxMs, reduced (default: what the visitor asked for).

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', LOWER = 'abcdefghijklmnopqrstuvwxyz', DIGITS = '0123456789';
const SPIN = 30;       // cells a second, at full speed
const SETTLE = 240;    // ms each letter takes to ease into place
const BASE = 190;      // ms before the first letter starts to stop

const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const poolOf = (glyph) => (/^\d$/.test(glyph) ? DIGITS : /^\p{Lu}$/u.test(glyph) ? UPPER : LOWER);
const easeOutBack = (t) => { const c1 = 0.9, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; };

export function glyphLottery(heading, options = {}) {
  const doc = heading.ownerDocument, view = doc.defaultView;
  const text = options.text ?? heading.textContent;
  const calm = options.reduced ?? view.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (calm || !text.trim() || typeof view.requestAnimationFrame !== 'function') return null;
  const maxMs = options.maxMs ?? 860;

  // ---- measure the plain text first: how wide each letter is, and what the font is --------------------------------
  const style = view.getComputedStyle(heading);
  const px = parseFloat(style.fontSize) || 16;
  const lh = Number.isFinite(parseFloat(style.lineHeight)) ? parseFloat(style.lineHeight) / px : 1.2;
  const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const own = heading.childNodes.length === 1 && heading.firstChild.nodeType === 3 && heading.firstChild.data === text ? heading.firstChild : null;
  const widths = [];
  if (own) {
    const range = doc.createRange();
    for (let i = 0; i < text.length; i++) { range.setStart(own, i); range.setEnd(own, i + 1); widths.push(range.getBoundingClientRect().width); }
  }
  let ruler = null;
  const measure = (glyph) => {
    ruler ??= doc.createElement('canvas').getContext('2d');
    ruler.font = font;
    return Math.max(ruler.measureText(glyph).width, 1);
  };
  /** Letters of about the same width as `target` to roll through (so a thin letter is not replaced by a wide one). */
  const matched = (target) => {
    const goal = measure(target);
    const ranked = [...poolOf(target)].filter((g) => g !== target).map((g) => ({ g, gap: Math.abs(Math.log(measure(g) / goal)) })).sort((a, b) => a.gap - b.gap);
    const close = ranked.filter((item) => item.gap < 0.28).map((item) => item.g);
    return (close.length >= 5 ? close : ranked.slice(0, 6).map((item) => item.g));
  };

  // ---- build: the real words for a screen reader, and the reels for everyone else -------------------------------------
  const make = (tag, cls, content) => { const node = doc.createElement(tag); node.className = cls; if (content != null) node.textContent = content; return node; };
  const sr = make('span', 'gl-sr', text), shell = make('span', 'gl-reels');
  shell.setAttribute('aria-hidden', 'true');
  const reels = [];
  let at = 0;   // where in the text we are
  for (const part of text.split(/(\s+)/).filter(Boolean)) {
    if (/^\s+$/.test(part)) { shell.append(doc.createTextNode(part)); at += part.length; continue; }
    const word = make('span', 'gl-word');
    for (const glyph of part) {
      const width = widths[at];
      at += glyph.length;
      if (!/^[\p{L}\p{N}]$/u.test(glyph)) { word.append(doc.createTextNode(glyph)); continue; }
      const root = make('span', 'gl-reel');
      root.dataset.state = 'wait';
      if (width) root.style.width = `${width.toFixed(2)}px`; else root.append(make('span', 'gl-size', glyph));
      const strip = make('span', 'gl-strip'), cells = [make('span', 'gl-cell', ''), make('span', 'gl-cell', glyph), make('span', 'gl-cell', '')];
      strip.append(...cells);
      root.append(strip);
      word.append(root);
      reels.push({ root, strip, cells, target: glyph, pool: null, seed: 0, order: 0, pos: 0, goal: 0, mode: 'wait', stopAt: 0, settleAt: 0, from: 0, travel: 0, shown: NaN });
    }
    shell.append(word);
  }
  if (!reels.length) return null;
  heading.style.setProperty('--gl-lh', `${lh}em`);
  heading.replaceChildren(sr, shell);
  reels.forEach((reel, i) => { reel.order = reels.length > 1 ? i / (reels.length - 1) : 0; reel.seed = hash(i * 3.17 + 0.5) * 1000; });

  // ---- the show -------------------------------------------------------------------------------------------------------
  let frame = 0, startAt = Infinity, last = 0, over = false, resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  const accent = options.accent ?? null;

  const glyphAt = (reel, index) => {
    if (reel.mode === 'settle' && index === reel.goal) return reel.target;
    reel.pool ??= matched(reel.target);
    const pick = Math.floor(hash(reel.seed * 91.7 + index * 13.13) * reel.pool.length);
    return reel.pool[pick] ?? reel.target;
  };
  const paint = (reel) => {
    const whole = Math.floor(reel.pos), frac = reel.pos - whole;
    if (whole !== reel.shown) {
      reel.shown = whole;
      reel.cells[0].textContent = glyphAt(reel, whole - 1);
      reel.cells[1].textContent = glyphAt(reel, whole);
      reel.cells[2].textContent = glyphAt(reel, whole + 1);
    }
    reel.strip.style.transform = frac > 0.0005 ? `translate3d(0, ${(-frac * lh).toFixed(3)}em, 0)` : '';
  };
  const land = (reel) => {
    reel.mode = 'rest';
    reel.pos = reel.goal;
    reel.shown = NaN;
    reel.cells[0].textContent = '';
    reel.cells[2].textContent = '';
    reel.cells[1].textContent = reel.target;
    reel.strip.style.transform = '';
    reel.root.style.color = '';
    reel.root.dataset.state = 'done';
  };
  const restore = () => {
    if (over) return;
    over = true;
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    heading.replaceChildren(doc.createTextNode(text));
    heading.style.removeProperty('--gl-lh');
    resolveDone();
  };

  const tick = (now) => {
    frame = 0;
    if (over) return;
    if (now < startAt) { frame = view.requestAnimationFrame(tick); return; }
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60, since = (now - startAt) / 1000;
    last = now;
    let busy = false;
    for (const reel of reels) {
      if (reel.mode === 'wait') {
        reel.mode = 'spin';
        reel.goal = NaN;
        reel.shown = NaN;
        reel.root.dataset.state = 'roll';
        if (accent) reel.root.style.color = accent;
      }
      if (reel.mode === 'spin') {
        reel.pos += SPIN * (1 - Math.exp(-since / 0.06)) * dt;
        if (now >= reel.stopAt) {
          reel.mode = 'settle';
          reel.from = reel.pos;
          reel.goal = Math.ceil(reel.pos) + 2;
          reel.travel = reel.goal - reel.pos;
          reel.shown = NaN;
          reel.settleAt = now;
        }
      }
      if (reel.mode === 'settle') {
        const t = Math.min((now - reel.settleAt) / SETTLE, 1);
        if (t >= 1) land(reel);
        else {
          reel.pos = reel.from + reel.travel * easeOutBack(t);
          if (accent) reel.root.style.color = `color-mix(in srgb, currentColor ${(t * 100).toFixed(0)}%, ${accent})`;
        }
      }
      if (reel.mode !== 'rest') { paint(reel); busy = true; }
    }
    if (busy) frame = view.requestAnimationFrame(tick); else restore();
  };

  return {
    done,
    get active() { return !over; },
    /** The letters begin to roll `delay` ms from now (until then they are not seen, and take up their room). */
    spin({ delay = 0 } = {}) {
      if (over || startAt !== Infinity) return;
      if (doc.hidden) { this.finish(); return; }
      const now = view.performance.now(), spread = Math.min(42 * (reels.length - 1), Math.max(0, maxMs - BASE - SETTLE));
      startAt = now + delay;
      reels.forEach((reel) => { reel.stopAt = startAt + BASE + reel.order * spread; });
      frame = view.requestAnimationFrame(tick);
    },
    /** Every letter lands at once and the heading is plain text again. */
    finish() { restore(); },
    destroy() { restore(); },
  };
}
