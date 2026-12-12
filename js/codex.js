// The Codex: every relic and crystal in data/relics.json and data/crystals.json, and every boss in data/bosses.json, as
// an index you can filter, open, compare, or leave to chance.
//
// The address says what is open: codex.html#krampus-chain opens that entry, codex.html#compare=stormbell,yeti-hammer
// puts two side by side, codex.html#steel-balls/recipe opens the panel that shows how a thing is got (its recipe, or
// the boss, the shop or the present it comes from) over its entry, and anything else after the # (a mistyped id, or
// something the site does not show) is simply the index. Opening from the index adds one step to the browser's
// history, so Back closes; moving between entries while one is open replaces that step, so Back still closes rather
// than walking back through everything you looked at. The panel is one more step, so Back puts it away.
//
// The page lays itself out three ways (css/codex.css): "page" on a desktop, "sheet" on a phone, "split" on an open
// foldable, where the index stays in the left half and the entry lives in the right. Which one is decided here, from
// the width and the shape of the screen, and only ever re-decided when the width changes: a phone's toolbars sliding
// away change the height many times a second and must not rebuild anything.
//
// What there is to play with:
//   - the two filters are slider bars with a thumb of glass, to be tapped, stepped with the arrow keys, or held and
//     dragged along;
//   - every card answers the pointer or the finger;
//   - "Roll the void" spins through the relics, lands on one, and opens it;
//   - "Compare two" (here, or from an open entry) puts two relics or two crystals side by side, both turning;
//   - an open entry's model can be spun, pinched, lit and put back (js/model-viewer.js);
//   - how a thing is got is a show (js/craft.js): a relic's or a crystal's card in the index, or "How to get it" in its
//     entry, brings up a panel that grows out of what was pressed, and the thing is made, or won, in front of you. The
//     panel's "Everything about it" goes on to the entry. (A boss's card opens its entry itself.)
import { createCraft } from './craft.js';
import { glyphLottery } from './fx/glyph-lottery.js';
import { canTilt, mountModels, tiltModels, untiltModels } from './model-viewer.js';
import { mountNav } from './nav.js';
import { mountSpace } from './space.js';
import { countTo } from './speeding.js';

const TIER = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic', santa: 'Santa' };
const TIER_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic', 'santa'];
// A tier is told by its colour: the small square by its name, and the light on its model.
// They are the colours the game gives the tiers, and here, as everywhere on the site, they are only ever light.
const LIGHT = { common: '#cfd9e6', rare: '#5cc8f5', epic: '#b08cff', legendary: '#ffd27a', mythic: '#ff5fd2', santa: '#ff5468', boss: '#ffe3f7' };
const RANK = { common: 1, rare: 2, epic: 3, legendary: 2, mythic: 3, santa: 4, boss: 3 };
const KIND = { relic: 'relic', crystal: 'crystal', boss: 'boss' };
const OBTAIN = { boss: 'Won from a boss', 'rare-drop': 'A rare drop', recipe: 'Crafted', shop: 'Sold in the shop', present: 'Found in a present', chosen: 'It chooses you' };
// The bosses whose heads are in img/boss (tools/export-models.mjs), and whether there is an angrier one to swap to.
const HEADS = { krampus: {}, 'ice-queen': {}, abominable: {}, emberclaus: {} };
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const EASE = 'cubic-bezier(.2, .7, .2, 1)';
const COMPARE = 'compare=', RECIPE = '/recipe';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const segments = matchMedia('(horizontal-viewport-segments: 2)');
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** A small element builder: el('p', { class: 'x' }, 'text', child). Null and false children are left out. */
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'style') node.style.cssText = value; else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== false && kid !== undefined));
  return node;
}

let ART = {};
/** A piece of art with its rim light behind it (see css/base.css). Pixel art keeps its hard edges. */
function lit(src, alt, { pixel = false, eager = false } = {}) {
  const meta = ART[src];
  const box = el('span', { class: pixel ? 'lit px' : 'lit', style: meta ? `--ar: ${(meta.w / meta.h).toFixed(4)}; --mx: ${meta.mx}; --my: ${meta.my}` : null });
  const load = eager ? 'eager' : 'lazy';
  if (meta?.halo) box.append(el('img', { class: 'halo', src: meta.halo, alt: '', loading: load, decoding: 'async' }));
  box.append(el('img', { class: pixel ? 'cut pixel' : 'cut', src, alt, width: meta?.w, height: meta?.h, loading: load, decoding: 'async' }));
  return box;
}
const word = (n, capital = false) => { const w = WORDS[n] ?? String(n); return capital ? w[0].toUpperCase() + w.slice(1) : w; };
const artOf = (entry) => (entry.kind !== 'crystal' && entry.render ? { src: entry.render, pixel: false } : { src: entry.art, pixel: entry.kind !== 'boss' });
const lightOf = (entry) => LIGHT[entry.tier] ?? LIGHT.boss;
const tierOf = (entry) => (entry.kind === 'boss' ? 'Boss' : TIER[entry.tier]);
const whatIs = (entry) => (entry.kind === 'boss' ? `${entry.name}, a boss` : `${entry.name}, a ${KIND[entry.kind]}`);
const firstSentence = (text) => (/^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text);

// ---- the page's parts --------------------------------------------------------------------------------------------

const root = document.documentElement, main = $('#main');
const detail = $('[data-detail]'), sheet = $('[data-sheet]'), bar = $('[data-bar]'), scroller = $('[data-scroller]');
const stage = $('[data-stage]'), words = $('[data-words]'), hint = $('[data-hint]'), where = $('[data-where]');
const stageBox = stage.closest('.stage'), stageSay = $('[data-stage-say]');
const tiltButton = $('[data-tilt]'), resetButton = $('[data-view-reset]');
const craftBox = $('[data-craft]');
const fallback = el('div', { class: 'fallback art' });
stage.append(fallback);

let entries = [], byId = new Map(), cards = new Map(), places = new Map();
let open = null;               // the entry that is open, or null
let pair = null;               // the two entries being compared, or null
let mode = '';                 // page, sheet or split
let filter = { kind: 'all', tier: 'all' };
let closing = 0, swapping = 0, turned = false, opener = null;
let sliders = [];              // the two filter bars' thumbs
let craft = null;              // the panel that shows how a thing is got (js/craft.js), once the data is here
const crafting = () => !!craft?.isOpen();

// ---- which layout ------------------------------------------------------------------------------------------------

function measure() {
  const w = window.innerWidth;
  // The height that counts is the screen's when the window is as wide as the screen (a phone): the window's own
  // height changes as its toolbars come and go.
  const h = Math.abs(screen.width - w) <= 2 && screen.height > window.innerHeight ? screen.height : window.innerHeight;
  const shape = w / h;
  // An open foldable: two screens side by side if the browser says so; otherwise a wide, tall, nearly square window.
  if (segments.matches || (w >= 600 && h >= 800 && shape >= 0.6 && shape <= 0.8)) return 'split';
  return w >= 900 ? 'page' : 'sheet';
}

function layout() {
  const next = measure();
  if (next === mode) { for (const bar of sliders) bar.sync(false); return; }
  mode = next;
  root.dataset.layout = mode;
  rest();
  for (const bar of sliders) bar.redo();
  setModal(!!pair || (!!open && mode !== 'split'));
  if (open) { sheet.style.transform = ''; cards.get(open.id)?.scrollIntoView({ block: 'nearest' }); }
}
let wide = window.innerWidth;
addEventListener('resize', () => { if (window.innerWidth !== wide) { wide = window.innerWidth; closePicker(true); layout(); } });
segments.addEventListener?.('change', layout);

/** While something covers the page (an entry, except in the split layout; a comparison; the roll), the page behind is out of reach and does not scroll. */
function setModal(on) {
  if (on === root.hasAttribute('data-modal')) { dress(); return; }
  if (on) root.style.setProperty('--oy', `${Math.round(window.scrollY + window.innerHeight / 2)}px`);
  root.toggleAttribute('data-modal', on);
  reach();
  dress();
}
/** What can be reached just now: nothing under whatever covers the page, and nothing at all under the recipe panel but the panel. */
function reach() {
  const covered = root.hasAttribute('data-modal'), under = root.hasAttribute('data-crafting');
  for (const node of [main, $('.nav'), $('.skip'), $('.foot')]) if (node) node.inert = covered || under;
  for (const node of [detail, $('[data-compare]'), $('[data-roll]')]) node.inert = under;
  root.style.overflow = covered || under ? 'hidden' : '';
}
/** Covering the page the entry is a dialog; beside the index (the split layout) it is just a part of the page. */
function dress() {
  const covering = !!open && !pair && mode !== 'split';
  if (covering) { detail.setAttribute('role', 'dialog'); detail.setAttribute('aria-modal', 'true'); } else { detail.removeAttribute('role'); detail.removeAttribute('aria-modal'); }
}

// ---- the index ----------------------------------------------------------------------------------------------------

function drawIndex() {
  for (const kind of ['relic', 'crystal', 'boss']) {
    $(`[data-cards="${kind}"]`).replaceChildren(...entries.filter((entry) => entry.kind === kind).map((entry) => {
      const { src, pixel } = artOf(entry), boss = entry.kind === 'boss';
      const card = el('a', { class: 'card', href: `#${entry.id}`, 'data-id': entry.id, 'data-kind': entry.kind, 'data-tier': entry.tier ?? 'boss', style: `--tier: ${lightOf(entry)}; --rank: ${RANK[entry.tier ?? 'boss']}` },
        el('span', { class: 'art' }, lit(src, '', { pixel })),
        el('span', { class: 'label' },
          el('span', { class: 'meta' },
            el('span', { class: 'n', 'aria-hidden': 'true' }, entry.no),
            el('img', { class: boss ? 'icon' : 'icon pixel', src: entry.art, alt: '', width: 16, height: 16, loading: 'lazy', decoding: 'async' }),
            el('span', { class: 'tier' }, tierOf(entry))),
          el('h3', {}, entry.name),
          el('span', { class: 'tagline' }, boss ? firstSentence(entry.tagline) : entry.tagline)));
      card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && fine.matches) arm(card); });
      card.addEventListener('pointerleave', () => rest(card));
      card.addEventListener('focus', () => { if (card.matches(':focus-visible') && fine.matches) arm(card); });
      card.addEventListener('blur', () => rest(card));
      cards.set(entry.id, card);
      return el('li', {}, card);
    }));
  }
}

// ---- the card under the pointer -------------------------------------------------------------------------------------
// One card at a time is lit (a flat brighter surface, --lit in css/codex.css): the one the mouse is over, or the one a
// finger is on. A live model on it (below) is lit from where the pointer is.

let litCard = null, litAt = null, litFrame = 0, litTimer = 0;
function shine(card, x, y) {
  clearTimeout(litTimer);
  if (litCard && litCard !== card) litCard.style.setProperty('--lit', '0');
  litCard = card; litAt = [x, y];
  if (!litFrame) litFrame = requestAnimationFrame(() => {
    litFrame = 0;
    if (!litCard || !litAt) return;
    litCard.style.setProperty('--lit', '1');
    if (armed === litCard) preview.__model?.aim(litAt[0], litAt[1]);
  });
}
function unshine(after = 0) {
  clearTimeout(litTimer);
  const card = litCard;
  if (!card) return;
  const off = () => { card.style.setProperty('--lit', '0'); if (litCard === card) { litCard = null; litAt = null; } preview.__model?.dim(); };
  if (after) litTimer = setTimeout(off, after); else off();
}
main.addEventListener('pointermove', (e) => { const card = e.target.closest?.('a.card'); if (card && mode !== 'split') shine(card, e.clientX, e.clientY); else if (litCard && e.pointerType === 'mouse') unshine(); });
main.addEventListener('pointerdown', (e) => { const card = e.target.closest?.('a.card'); if (card && mode !== 'split' && e.pointerType !== 'mouse') shine(card, e.clientX, e.clientY); });
main.addEventListener('pointerleave', () => unshine());
// A finger's light lingers a moment after it lifts, or after the page takes the touch to scroll.
main.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') unshine(420); });
main.addEventListener('pointercancel', () => unshine(420));

// ---- the slider bars ------------------------------------------------------------------------------------------------
// Each row of filters is a bar of choices with a thumb of glass over the chosen one. The thumb can be held and dragged:
// it follows the finger on a spring, stretching along the way it moves, and settles on the nearest choice when let go.
// What is read through it is a copy of the labels, scaled up about the thumb's middle, as through a lens. The thumb is
// a layer over the whole bar, cut to shape with clip-path (its rim, and just inside it the glass), so that nothing on
// the page is laid out again while it moves. The real buttons stay underneath: a tap, Tab and a screen reader use them.

const PAD = 10;    // how far the thumb's layer reaches past the bar, for the thumb to grow into
const RADIUS = 11;

function slider(set) {
  const rim = el('i', { class: 'thumb-rim' }), glass = el('span', { class: 'thumb-glass' }), lens = el('span', { class: 'lens' });
  glass.append(lens);
  const thumb = el('span', { class: 'thumb', 'aria-hidden': 'true' }, rim, glass);
  set.append(thumb);

  // Where the thumb is and how fast it is going: its middle, its size, and how much it is held (0 to 1).
  const now = { x: 0, y: 0, w: 0, h: 0, p: 0 }, speed = { x: 0, y: 0, w: 0, h: 0, p: 0 };
  let spots = [], size = '', frame = 0, last = 0;
  let touch = null;          // a press on the bar: { id, x, y, held, dx, dy, timer }
  let at = null;             // where a dragged thumb's middle should be
  let swallow = false;       // the click that follows a drag is not a choice

  const buttons = () => $$('button', set).filter((b) => !b.hidden);
  const chosen = () => spots.find((spot) => spot.button.getAttribute('aria-pressed') === 'true') ?? spots[0];

  /** Where the thumb is heading: the chosen button, or under the finger with the size of the choices it is between. */
  function goal() {
    const spot = chosen();
    if (!touch?.held || !at) return { x: spot.x, y: spot.y, w: spot.w, h: spot.h, p: touch?.pressed ? 1 : 0 };
    const [a, b] = [...spots].sort((m, n) => Math.hypot(m.x - at.x, m.y - at.y) - Math.hypot(n.x - at.x, n.y - at.y));
    const da = Math.hypot(a.x - at.x, a.y - at.y), db = b ? Math.hypot(b.x - at.x, b.y - at.y) : 1;
    const t = b ? da / (da + db || 1) : 0;
    return { x: at.x, y: at.y, w: a.w + ((b ?? a).w - a.w) * t, h: a.h, p: 1 };
  }

  function draw() {
    const w = set.offsetWidth + PAD * 2, h = set.offsetHeight + PAD * 2;
    // Squash and stretch: longer the way it is going, thinner across.
    const sx = Math.min(0.18, Math.abs(speed.x) / 3600), sy = Math.min(0.18, Math.abs(speed.y) / 3600);
    const wide = Math.max(8, now.w * (1 + 0.04 * now.p) * (1 + sx) / (1 + sy * 0.5));
    const tall = Math.max(8, now.h * (1 + 0.15 * now.p) * (1 + sy) / (1 + sx * 0.6));
    const cx = now.x + PAD, cy = now.y + PAD;
    const cut = (inset) => `inset(${(cy - tall / 2 + inset).toFixed(2)}px ${(w - cx - wide / 2 + inset).toFixed(2)}px ${(h - cy - tall / 2 + inset).toFixed(2)}px ${(cx - wide / 2 + inset).toFixed(2)}px round ${Math.min(RADIUS + 4 * now.p, tall / 2 - 4) - inset}px)`;
    rim.style.clipPath = cut(0);
    glass.style.clipPath = cut(1.5);
    // The gleam on the rim and in the glass goes with the thumb, up and down.
    for (const node of [rim, glass]) { node.style.backgroundSize = `100% ${tall.toFixed(1)}px`; node.style.backgroundPosition = `0 ${(cy - tall / 2).toFixed(1)}px`; }
    const m = 1 + 0.12 * Math.max(0, now.p);
    lens.style.transform = `translate(${(cx * (1 - m)).toFixed(2)}px, ${(cy * (1 - m)).toFixed(2)}px) scale(${m.toFixed(4)})`;
    thumb.style.setProperty('--held', Math.max(0, Math.min(1, now.p)).toFixed(3));
  }

  function step(time) {
    frame = 0;
    const to = goal();
    let dt = Math.min(0.1, last ? (time - last) / 1000 : 1 / 60), busy = false;
    last = time;
    // A spring to each of them: stiff and close behind a finger, looser (a little past, and back) once let go.
    const [k, c] = touch?.held ? [900, 54] : [420, 31];
    for (; dt > 0; dt -= 1 / 240) {
      const h = Math.min(dt, 1 / 240);
      for (const key of ['x', 'y', 'w', 'h', 'p']) {
        const [stiff, drag] = key === 'p' ? [520, 32] : [k, c];
        speed[key] += (stiff * (to[key] - now[key]) - drag * speed[key]) * h;
        now[key] += speed[key] * h;
      }
    }
    for (const key of ['x', 'y', 'w', 'h', 'p']) {
      if (Math.abs(to[key] - now[key]) > (key === 'p' ? 0.002 : 0.15) || Math.abs(speed[key]) > (key === 'p' ? 0.02 : 2)) busy = true;
      else { now[key] = to[key]; speed[key] = 0; }
    }
    draw();
    if (busy) frame = requestAnimationFrame(step); else { last = 0; delete thumb.dataset.moving; }
  }

  /** Sets the thumb going to wherever it should now be; or, with reduced motion, puts it there. */
  function move(snap = false) {
    if (!spots.length) return;
    if (snap || calm.matches) {
      cancelAnimationFrame(frame); frame = 0; last = 0;
      const to = goal();
      Object.assign(now, to, { p: calm.matches ? 0 : to.p });
      for (const key in speed) speed[key] = 0;
      draw();
      delete thumb.dataset.moving;
      return;
    }
    thumb.dataset.moving = '';
    frame ||= requestAnimationFrame(step);
  }

  /** Reads the bar again (which choices it has, where they lie) and draws the copy the lens shows. */
  function sync(animate = true) {
    if (!set.offsetWidth) { size = ''; return; }
    const first = !size;
    size = `${set.offsetWidth}x${set.offsetHeight}`;
    spots = buttons().map((button) => ({ button, x: button.offsetLeft + button.offsetWidth / 2, y: button.offsetTop + button.offsetHeight / 2, w: button.offsetWidth, h: button.offsetHeight }));
    lens.replaceChildren(...spots.map(({ button, x, y, w, h }) => el('span', { class: 'lens-label', style: `left: ${x - w / 2 + PAD}px; top: ${y - h / 2 + PAD}px; width: ${w}px; height: ${h}px; ${button.style.cssText}` }, [...button.childNodes].map((node) => node.cloneNode(true)))));
    move(first || !animate);
  }

  // ---- hands ----
  const point = (e) => { const box = set.getBoundingClientRect(); return { x: e.clientX - box.left, y: e.clientY - box.top }; };
  const within = (value, list) => Math.max(Math.min(...list), Math.min(Math.max(...list), value));
  const follow = (e) => { const p = point(e); at = { x: within(p.x - touch.dx, spots.map((s) => s.x)), y: within(p.y - touch.dy, spots.map((s) => s.y)) }; };
  function hold(e) {
    touch.held = true;
    swallow = true;
    clearTimeout(touch.timer);
    try { set.setPointerCapture(touch.id); } catch { /* gone */ }
    set.toggleAttribute('data-held', true);
    follow(e);
  }
  function release(choose) {
    if (!touch) return;
    clearTimeout(touch.timer);
    const held = touch.held, where = at;
    touch = null; at = null;
    set.removeAttribute('data-held');
    if (held && choose && where) {
      const best = [...spots].sort((m, n) => Math.hypot(m.x - where.x, m.y - where.y) - Math.hypot(n.x - where.x, n.y - where.y))[0];
      if (best.button.getAttribute('aria-pressed') !== 'true') pick(best.button);
    }
    move();
    // The click a drag ends with comes straight after the pointer lifts; after that, clicks are choices again.
    if (held) setTimeout(() => { swallow = false; }, 0);
  }
  set.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || touch || !spots.length) return;
    swallow = false;
    const p = point(e), spot = chosen(), onThumb = Math.abs(p.x - spot.x) <= spot.w / 2 && Math.abs(p.y - spot.y) <= spot.h / 2;
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, held: false, pressed: onThumb, dx: onThumb ? p.x - spot.x : 0, dy: onThumb ? p.y - spot.y : 0, timer: 0 };
    // Held anywhere else for a moment, the thumb comes to the finger.
    if (!onThumb) { const start = { clientX: e.clientX, clientY: e.clientY }; touch.timer = setTimeout(() => { if (touch && !touch.held) { hold(start); move(); } }, 180); }
    move();
  });
  set.addEventListener('pointermove', (e) => {
    if (!touch || e.pointerId !== touch.id) return;
    if (!touch.held) {
      const dx = Math.abs(e.clientX - touch.x), dy = Math.abs(e.clientY - touch.y);
      // Up or down off a choice that is not the thumb's is the page being scrolled, not the thumb being taken.
      if (Math.max(dx, dy) < 5 || (!touch.pressed && dy > dx)) return;
      hold(e);
    }
    follow(e);
    move();
  });
  set.addEventListener('pointerup', (e) => { if (e.pointerId === touch?.id) release(true); });
  set.addEventListener('pointercancel', (e) => { if (e.pointerId === touch?.id) release(false); });
  // (A finger is held by the button it landed on until the bar takes it, and that hand-over is not a loss.)
  set.addEventListener('lostpointercapture', (e) => { if (e.target === set && e.pointerId === touch?.id && touch.held) release(false); });
  // (Before the row's own listener: the click a drag ends with would choose the button it started on.)
  set.addEventListener('click', (e) => { if (swallow && e.detail !== 0) { swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
  set.addEventListener('contextmenu', (e) => { if (touch) e.preventDefault(); });

  // ---- keys: the arrows go along the bar (and between its lines, where it wraps), choosing as they go ----
  set.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const from = spots.findIndex((spot) => spot.button === e.target);
    if (from < 0) return;
    const here = spots[from];
    let to;
    if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = spots.length - 1;
    else if (e.key === 'ArrowLeft') to = Math.max(0, from - 1);
    else if (e.key === 'ArrowRight') to = Math.min(spots.length - 1, from + 1);
    else {
      const way = e.key === 'ArrowDown' ? 1 : -1;
      const line = spots.filter((spot) => (spot.y - here.y) * way > 4).sort((m, n) => Math.abs(m.y - here.y) - Math.abs(n.y - here.y) || Math.abs(m.x - here.x) - Math.abs(n.x - here.x));
      if (!line.length) return;   // a bar of one line: up and down still scroll the page
      to = spots.indexOf(line[0]);
    }
    e.preventDefault();
    const { button } = spots[to];
    button.focus({ preventScroll: true });
    if (button.getAttribute('aria-pressed') !== 'true') pick(button);
  });
  /** Chooses a button as a press on it would. */
  const pick = (button) => { const was = swallow; swallow = false; button.click(); swallow = was; };

  if ('ResizeObserver' in window) new ResizeObserver(() => { if (`${set.offsetWidth}x${set.offsetHeight}` !== size) sync(false); }).observe(set);
  return { sync, redo: () => { size = ''; sync(false); } };
}

// ---- filters -----------------------------------------------------------------------------------------------------

function drawFilters() {
  const present = TIER_ORDER.filter((tier) => entries.some((entry) => entry.tier === tier));
  $('[data-tiers]').append(...present.map((tier) => el('button', { type: 'button', 'data-tier': tier, 'aria-pressed': 'false', style: `--tier: ${LIGHT[tier]}` }, el('i', { class: 'pip', 'aria-hidden': 'true' }), TIER[tier])));
  sliders = $$('.set', $('[data-filters]')).map(slider);
  $('[data-filters]').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.kind) filter.kind = button.dataset.kind;
    if (button.dataset.tier) filter.tier = button.dataset.tier;
    applyFilter();
  });
  $('[data-reset]').addEventListener('click', () => { filter = { kind: 'all', tier: 'all' }; applyFilter(); });
  document.fonts?.ready.then(() => { for (const bar of sliders) bar.redo(); });
}

/** "All 29", or "7 of 29": the number runs from what it said to what it now says. */
let shown = null;
function sayCount(count) {
  const line = $('[data-shown]');
  let number = $('b', line);
  if (!number) { line.replaceChildren('', el('b', {}), ''); number = $('b', line); }
  line.firstChild.textContent = count === entries.length ? 'All ' : '';
  line.lastChild.textContent = count === entries.length ? '' : ` of ${entries.length}`;
  if (shown === null) number.textContent = String(count);
  else if (shown !== count) countTo(number, count, { from: shown, duration: 480, maxBlur: 6 });
  shown = count;
}

const matches = (entry) => (filter.kind === 'all' || entry.kind === filter.kind) && (filter.tier === 'all' || entry.tier === filter.tier);
const showing = (card) => !card.parentNode.hidden && !card.closest('.shelf').hidden;

function applyFilter({ animate = true } = {}) {
  // A tier the chosen kind does not have (a Common relic) is not offered, and is let go of if it was chosen.
  const offered = new Set(entries.filter((entry) => filter.kind === 'all' || entry.kind === filter.kind).map((entry) => entry.tier));
  if (filter.tier !== 'all' && !offered.has(filter.tier)) filter.tier = 'all';
  const moving = animate && !calm.matches;
  const before = moving ? new Map([...cards.values()].filter(showing).map((card) => [card, card.getBoundingClientRect()])) : null;

  for (const button of $$('[data-kind]', $('[data-filters]'))) button.setAttribute('aria-pressed', String(button.dataset.kind === filter.kind));
  for (const button of $$('[data-tier]', $('[data-filters]'))) {
    button.setAttribute('aria-pressed', String(button.dataset.tier === filter.tier));
    button.hidden = button.dataset.tier !== 'all' && !offered.has(button.dataset.tier);
  }
  // Bosses have no tier: with nothing but bosses on show there is no tier to choose.
  $('[data-tiers]').hidden = offered.size === 1 && offered.has(undefined);
  let count = 0;
  for (const entry of entries) { const on = matches(entry); cards.get(entry.id).parentNode.hidden = !on; if (on) count++; }
  for (const shelf of $$('[data-shelf]')) shelf.hidden = !entries.some((entry) => entry.kind === shelf.dataset.shelf && matches(entry));
  $('[data-nothing]').hidden = count > 0;
  sayCount(count);
  for (const bar of sliders) bar.sync(animate);

  if (!before) return;
  // What is leaving fades where it stood; what stays glides to where it now belongs; what is new arrives, one after another.
  const tall = window.innerHeight;
  let nth = 0;
  for (const [card, was] of before) {
    if (showing(card) || was.bottom < 0 || was.top > tall) continue;
    const ghost = el('div', { class: `${card.className} leaving`, 'aria-hidden': 'true', 'data-kind': card.dataset.kind, 'data-tier': card.dataset.tier, style: `${card.style.cssText}; left: ${was.left}px; top: ${was.top}px; width: ${was.width}px; height: ${was.height}px` });
    ghost.append(...[...card.cloneNode(true).childNodes].filter((node) => !node.classList?.contains('preview')));
    // (In a box with its list's classes, so that it is still drawn as a card of that list, laid over the window.)
    const layer = el('div', { class: `${card.closest('ul').className} ghosts`, 'aria-hidden': 'true' }, ghost);
    main.append(layer);
    const gone = () => layer.remove();
    ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.9)' }], { duration: 240, easing: 'ease-in', fill: 'forwards' }).finished.then(gone, gone);
  }
  for (const card of cards.values()) {
    if (!showing(card)) continue;
    const now = card.getBoundingClientRect(), was = before.get(card);
    if (now.bottom < -200 || now.top > tall + 200) continue;
    const delay = Math.min(nth++ * 22, 260);
    if (!was) card.animate([{ opacity: 0, transform: 'translateY(18px) scale(.95)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: delay + 90, easing: EASE, fill: 'backwards' });
    else if (Math.abs(was.left - now.left) > 1 || Math.abs(was.top - now.top) > 1) card.animate([{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` }, { transform: 'none' }], { duration: 560, delay: delay * 0.5, easing: EASE, fill: 'backwards' });
  }
}

/** The entries you step through from an open one: the filtered ones, unless the open one is not among them. */
function order() {
  const shown = entries.filter(matches);
  return open && shown.includes(open) ? shown : entries;
}

// ---- the live model on a card you point at -------------------------------------------------------------------------
// One model, and so one WebGL context, for the whole grid: it moves into whichever card the mouse or the keyboard is
// on, and waits in a hidden corner in between. Phones have no pointing, so their grid stays plain pictures.

const preview = el('span', { class: 'preview', 'data-model-drag': 'off', 'data-model-ground': 'off', 'data-model-size': '1.12', 'aria-hidden': 'true' });
const corner = el('div', { class: 'preview-rest', 'aria-hidden': 'true' }, preview);
document.body.append(corner);
let armed = null, armTimer = 0;

function arm(card) {
  clearTimeout(armTimer);
  if (mode === 'split' || open || pair || rolling || calm.matches || !byId.get(card.dataset.id)?.model) return;
  armTimer = setTimeout(() => {
    if (armed && armed !== card) armed.classList.remove('spun');
    armed = card;
    const entry = byId.get(card.dataset.id), id = entry.model;
    const same = preview.dataset.model === id && preview.dataset.modelState === 'live';
    preview.dataset.model = id;
    preview.dataset.modelTint = lightOf(entry);
    $('.art', card).append(preview);
    mountModels(preview);
    if (same) card.classList.add('spun');
  }, 140);
}
/** Puts the model away. With a card, only if that card has it. */
function rest(card) {
  clearTimeout(armTimer);
  if (!armed || (card && card !== armed)) return;
  armed.classList.remove('spun');
  armed = null;
  corner.append(preview);
}
preview.addEventListener('modelstate', (e) => { if (armed && preview.parentNode !== corner) armed.classList.toggle('spun', e.detail.state === 'live'); });

// ---- the address ---------------------------------------------------------------------------------------------------

/**
 * What the address asks for: { entry }, { entry, recipe: true } (the panel that shows how it is got), { pair: [a, b] }
 * (two relics or two crystals, not the same one twice), or null.
 */
function asked() {
  let text = '';
  try { text = decodeURIComponent(location.hash.slice(1)); } catch { /* not an address we made */ }
  if (text.startsWith(COMPARE)) {
    const ids = text.slice(COMPARE.length).split(','), [a, b] = ids.map((id) => byId.get(id));
    return ids.length === 2 && comparable(a, b) ? { pair: [a, b] } : null;
  }
  const recipe = text.endsWith(RECIPE), entry = byId.get(recipe ? text.slice(0, -RECIPE.length) : text);
  if (!entry || (recipe && !craft?.has(entry))) return null;
  return recipe ? { entry, recipe: true } : { entry };
}
const comparable = (a, b) => !!a && !!b && a !== b && a.kind === b.kind && a.kind !== 'boss';

/** Makes the page match the address. */
function sync() {
  // Going on from the panel to another entry: the step that was under the panel becomes that entry's (see onward).
  const came = !!onwardTo;
  if (onwardTo) { const entry = onwardTo; onwardTo = null; history.replaceState(history.state, '', `#${entry.id}`); }
  const want = asked();
  if (rolling) endRoll();
  if (want?.pair) { unforge({ quiet: true }); hide({ instant: true, quiet: true }); showPair(want.pair); return; }
  hidePair({ quiet: !!want });
  if (want?.recipe) {
    // What lies under the panel: whatever it was opened over (its step of history remembers), or, arriving on the
    // address from somewhere else, the thing's own entry.
    const beneath = history.state?.craft ? byId.get(history.state.under) ?? null : want.entry;
    if (beneath) show(beneath); else hide({ instant: true, quiet: true });
    if (craft.current() !== want.entry) reveal(want.entry);
    return;
  }
  unforge();
  if (want) { show(want.entry); if (came) settle(); }
  else {
    // Something else after the #: not ours. Tidy it away and show the index.
    if (location.hash.length > 1) history.replaceState(history.state, '', location.pathname + location.search);
    hide();
  }
}
addEventListener('popstate', sync);
addEventListener('hashchange', sync);

/** Says in the address what is now open: one more step of history from the index, the same step while something is open. */
function address(hash) {
  if (open || pair) history.replaceState(history.state, '', hash);
  else history.pushState({ codex: true }, '', hash);
}

/** Opens an entry and says so in the address. */
function go(entry, options) {
  address(`#${entry.id}`);
  hidePair({ quiet: true });
  show(entry, options);
}

// ---- how a thing is got: the recipe panel (js/craft.js) --------------------------------------------------------------
// The panel lies over whatever it was opened from: the index (from a card) or an open entry (from its
// "How to get it"). Opening it is one more step of history, so Back puts it away; while it is open, going from a relic
// to the recipe of one of its crystals changes that same step.

let onwardTo = null;   // the entry to show once the panel's step of history has been stepped back over

/** Shows the panel on `entry` (growing out of `from`), over whatever is open. The address is somebody else's business. */
function reveal(entry, { from = null, back = false } = {}) {
  if (!crafting()) { rest(); unshine(); }
  root.toggleAttribute('data-crafting', true);
  reach();
  craft.open(entry, { from, beneath: open, back });
}

/** Puts the panel away, and the focus back where it came from (or, failing that, on what the panel was about). */
function unforge({ instant = false, quiet = false } = {}) {
  if (!crafting()) return;
  const was = craft.current();
  root.removeAttribute('data-crafting');
  reach();
  const back = craft.close({ instant, quiet });
  if (quiet || (back?.isConnected && back.getClientRects().length && back !== detail && back !== document.body)) return;
  (open ? $('.tile', words) ?? detail : cards.get(was?.id))?.focus({ preventScroll: true });
}

/** Opens the panel and says so in the address: one more step of history, or the same step when the panel only changes what it shows. */
function forge(entry, { from = null, back = false } = {}) {
  if (!craft?.has(entry)) return;
  const hash = `#${entry.id}${RECIPE}`;
  if (crafting()) history.replaceState(history.state, '', hash);
  else history.pushState({ codex: true, craft: true, under: open?.id ?? null }, '', hash);
  reveal(entry, { from, back });
}

/** The panel's own way out (its cross, Escape, a pull downwards): back a step if opening it made one, or the address put right if not. */
function leave({ instant = false } = {}) {
  if (!crafting()) return;
  const stepBack = !!history.state?.craft;
  if (!stepBack) history.replaceState(history.state, '', open ? `#${open.id}` : location.pathname + location.search);
  unforge({ instant });
  if (stepBack) history.back();
}

/** From the panel on to an entry: the thing's own, or the boss that keeps it. The panel's step of history is not kept. */
function onward(entry) {
  if (open === entry) { leave(); return; }
  const stepBack = !!history.state?.craft, under = stepBack ? history.state.under : null;
  unforge({ quiet: true });
  // Opened over another entry: step back to that entry's step and change it there (sync does that), so Back still closes in one go.
  if (stepBack && under) { onwardTo = entry; history.back(); return; }
  history.replaceState(stepBack ? { codex: true } : history.state, '', `#${entry.id}`);
  show(entry, { keyboard: true });
  settle();
}

/** The panel has gone and taken the focus with it: the focus goes to the entry that is now open. */
function settle() {
  if (open && !crafting() && !pair && !detail.contains(document.activeElement)) detail.focus({ preventScroll: true });
}

/**
 * Closes whatever is open (an entry or a comparison). If it was opened from the index, that is a step back in the
 * history; if the page arrived on it, the address is simply cleared. `instant` skips the way out (the sheet has
 * already been pulled off the screen).
 */
function close({ instant = false } = {}) {
  if (!open && !pair) return;
  const stepBack = !!history.state?.codex;
  if (!stepBack) history.replaceState(null, '', location.pathname + location.search);
  hidePair();
  hide({ instant });
  if (stepBack) history.back();
}

function mark() {
  for (const [id, card] of cards) {
    const on = open?.id === id;
    card.classList.toggle('on', on);
    if (on) card.setAttribute('aria-current', 'true'); else card.removeAttribute('aria-current');
  }
}

// ---- opening and closing an entry ---------------------------------------------------------------------------------

/**
 * Shows `entry` in the detail. `from` is the card's picture to fly from (opening from the index); `dir` is which way
 * the words travel when stepping (1 forward, -1 back); `keyboard` moves the focus to the entry in the split layout.
 */
function show(entry, { from = null, dir = 0, keyboard = false } = {}) {
  const wasOpen = !!open && detail.dataset.open === 'true';
  if (wasOpen && open === entry) return;
  open = entry;
  mark();
  if (wasOpen) { swap(entry, dir); return; }

  clearTimeout(closing);
  rest();
  opener = document.activeElement;
  words.classList.remove('swap');
  if (stage.dataset.model && stage.dataset.model !== entry.model) stage.removeAttribute('data-model');
  dressStage(entry);
  picture(entry);
  write(entry);
  detail.dataset.open = 'true';
  setModal(mode !== 'split');
  scroller.scrollTop = 0;
  sheet.style.transform = '';
  // The model wakes when the picture has landed: the picture turns into the real thing in front of you.
  const landed = mode === 'split' ? null : fly(from);
  if (landed) landed.then(() => { if (open === entry) model(entry); }); else model(entry);
  // The focus goes into the entry (to the whole of it: the first Tab is then its first button).
  if (mode !== 'split') detail.focus({ preventScroll: true });
  else if (keyboard) $('h2', words)?.focus({ preventScroll: true });
}

function hide({ instant = false, quiet = false } = {}) {
  if (!open && detail.dataset.open !== 'true') return;
  const entry = open;
  open = null;
  mark();
  const inside = detail.contains(document.activeElement);
  if (!pair) setModal(false);
  const card = entry && cards.get(entry.id);
  // Once it is out of sight the model is let go of, and its WebGL context with it.
  const away = () => { if (!open) { detail.dataset.open = 'false'; stage.removeAttribute('data-model'); } };
  clearTimeout(closing);
  if (mode === 'split') {
    away();
    if (inside && !quiet) card?.focus({ preventScroll: true });
    return;
  }
  if (instant || calm.matches) away(); else { detail.dataset.open = 'closing'; closing = setTimeout(away, 300); }
  if (quiet) return;
  // Back to where you were: the card of the entry you were on (not the one you started from, if you stepped along).
  const back = card && !card.parentNode.hidden ? card : opener;
  if (back?.isConnected) { back.focus({ preventScroll: true }); back.scrollIntoView({ block: 'nearest' }); }
}

/** The picture flies from its card to the stage. Returns a promise for its landing, or null if there is no flight. */
function fly(from) {
  if (calm.matches || !from?.isConnected) return null;
  const target = $('.lit', fallback);
  // Measured where the sheet will come to rest, not where its way in starts.
  sheet.style.animation = 'none';
  const a = from.getBoundingClientRect(), b = target.getBoundingClientRect();
  sheet.style.animation = '';
  if (a.width < 2 || b.width < 2 || a.bottom < 0 || a.top > window.innerHeight) return null;
  const ghost = from.cloneNode(true);
  ghost.classList.add('ghost');
  ghost.style.cssText += `; left: ${b.left}px; top: ${b.top}px; width: ${b.width}px; height: ${b.height}px; aspect-ratio: auto; opacity: 1; transform-origin: 0 0;`;
  for (const img of $$('img', ghost)) img.loading = 'eager';
  document.body.append(ghost);
  const seen = (on) => { stage.style.transition = 'none'; stage.style.opacity = on ? '' : '0'; void stage.offsetWidth; stage.style.transition = ''; };
  seen(false);
  from.style.visibility = 'hidden';
  const done = () => { seen(true); ghost.remove(); from.style.visibility = ''; };
  return ghost.animate([
    { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})` },
    { transform: 'none' },
  ], { duration: 540, easing: EASE }).finished.then(done, done);
}

// ---- the stage: the model, its light, and what can be done to it -----------------------------------------------------

/** The still picture on the stage: what shows until the model is live, and for good where there is no WebGL. */
function picture(entry) {
  const { src, pixel } = artOf(entry);
  fallback.replaceChildren(lit(src, whatIs(entry), { pixel, eager: true }));
}

/** The stage takes the entry's light, and offers what this entry can do. */
function dressStage(entry) {
  stageBox.dataset.kind = entry.kind;
  stageBox.style.setProperty('--tier', lightOf(entry));
  stage.dataset.modelTint = lightOf(entry);
  stageSay.textContent = '';
}

/** The live model on the stage. The same box and the same WebGL context serve every entry while the detail is open. */
function model(entry) {
  if (!entry.model) { stage.removeAttribute('data-model'); return; }
  stage.dataset.model = entry.model;
  mountModels(stage);
}

// Tilting the phone to move the light: phones only let a page read that after a tap that asks, so it is a button.
if (canTilt()) tiltButton.hidden = false;
tiltButton.addEventListener('click', async () => {
  if (tiltButton.getAttribute('aria-pressed') === 'true') { untiltModels(); tiltButton.setAttribute('aria-pressed', 'false'); stageSay.textContent = 'The light is still again.'; return; }
  const said = await tiltModels();
  tiltButton.setAttribute('aria-pressed', String(said === 'on'));
  stageSay.textContent = said === 'on' ? 'Tilt your phone: the light follows.' : 'This phone will not share how it is held, so the light stays put.';
  if (said !== 'on') tiltButton.hidden = said === 'none';
});
resetButton.addEventListener('click', () => { stage.__model?.reset(); stage.focus({ preventScroll: true }); });
new MutationObserver(() => { resetButton.hidden = !stage.hasAttribute('data-model-zoomed'); }).observe(stage, { attributes: true, attributeFilter: ['data-model-zoomed'] });

// The hint under the model shows once the model is live, and goes for good the first time it is turned.
stage.addEventListener('modelstate', (e) => {
  hint.classList.toggle('on', e.detail.state === 'live' && !turned);
  stageBox.classList.toggle('lit-up', e.detail.state === 'live');
});
stage.addEventListener('pointerdown', () => { turned = true; hint.classList.remove('on'); });
stage.addEventListener('keydown', () => { turned = true; hint.classList.remove('on'); });
// Where there is no model to turn (no WebGL), the picture still leans toward the pointer or the finger.
stageBox.addEventListener('pointermove', (e) => {
  if (calm.matches || stage.dataset.modelState === 'live') return;
  const box = stage.getBoundingClientRect();
  fallback.style.setProperty('--lx', (((e.clientX - box.left) / Math.max(1, box.width)) * 2 - 1).toFixed(3));
  fallback.style.setProperty('--ly', (((e.clientY - box.top) / Math.max(1, box.height)) * 2 - 1).toFixed(3));
});
stageBox.addEventListener('pointerleave', () => { fallback.style.removeProperty('--lx'); fallback.style.removeProperty('--ly'); });

// ---- what an open entry says -------------------------------------------------------------------------------------

const block = (title, body, cls = '') => el('section', { class: `block ${cls}`.trim() }, el('h3', {}, title), body);
/** How a place is reached, and never where it is: a hidden one is found on foot. */
const whereIs = (place) => (place?.hidden ? 'A hidden place. It joins /warp once you have found it on foot.' : 'It is on the /warp list.');

/**
 * The facts of a relic or a crystal, as blocks: how to get it, what it does. Used by the entry and by the comparison.
 * With `tile`, "How to get it" also holds the small bench that opens the recipe panel (the entry has it; the comparison does not).
 */
function facts(entry, { tile = false } = {}) {
  const out = [];
  const keeper = entry.obtain.kind === 'boss' ? entries.find((other) => other.kind === 'boss' && other.drops.includes(entry.name)) : null;
  out.push(['How to get it', el('div', {}, el('b', {}, OBTAIN[entry.obtain.kind] ?? 'In the world'), el('p', {}, entry.obtain.text),
    tile && craft?.has(entry) ? craft.tile(entry) : null,
    keeper && el('a', { class: 'more', href: `#${keeper.id}`, 'data-entry': keeper.id }, `Meet ${keeper.name}`))]);
  if (entry.kind === 'relic') {
    out.push([entry.moves.length === 1 ? 'Move' : 'Moves', el('ul', {}, entry.moves.map((move) => el('li', {}, el('span', { class: 'how' }, move.how), el('b', {}, move.name), el('p', {}, move.what))))]);
    out.push(['Ultimate', entry.flow ? el('div', {}, el('b', {}, entry.flow.name), el('p', {}, entry.flow.what)) : null, 'flow']);
    out.push([entry.passives?.length === 1 ? 'Passive' : 'Passives', entry.passives?.length ? el('ul', {}, entry.passives.map((p) => el('li', {}, el('b', {}, p.name), el('p', {}, p.what)))) : null]);
  } else {
    // A crystal's ability is written "Name: what it does".
    const cut = entry.effect.indexOf(': ');
    const name = cut > 0 ? entry.effect.slice(0, cut) : null, what = cut > 0 ? entry.effect.slice(cut + 2) : entry.effect;
    out.push(['Ability', el('div', {}, name && el('b', {}, name), el('p', {}, what[0].toUpperCase() + what.slice(1)))]);
    out.push(['Passive', entry.passive ? el('div', {}, el('p', {}, entry.passive)) : null]);
  }
  return out;
}

/** What a boss does not give yet: "Nothing yet" where it drops nothing at all, else the sentence's own first words. */
function toCome(entry) {
  const said = entry.pending ?? 'It drops nothing yet.', first = firstSentence(said);
  const [head, rest] = entry.drops.length && first.length < said.length ? [first.replace(/[.!?]$/, ''), said.slice(first.length).trim()] : entry.drops.length ? [said.replace(/[.!?]$/, ''), ''] : ['Nothing yet', said];
  return el('div', { class: 'no-drops' }, el('i', { class: 'unmade', 'aria-hidden': 'true' }), el('div', {}, el('b', {}, head), rest && el('p', {}, rest)));
}

let nameReels = null;   // the letter reels on the open entry's name, while they run
function write(entry) {
  const list = order(), at = list.indexOf(entry), prev = list.at(at - 1), next = list[(at + 1) % list.length];
  where.replaceChildren(el('b', {}, entry.no), ` / ${String(entries.length).padStart(2, '0')}`);
  $('[data-step="-1"]', bar).setAttribute('aria-label', `Previous: ${prev.name}`);
  $('[data-step="1"]', bar).setAttribute('aria-label', `Next: ${next.name}`);
  detail.dataset.kind = entry.kind;
  words.style.setProperty('--tier', lightOf(entry));
  words.style.setProperty('--rank', RANK[entry.tier ?? 'boss']);

  const parts = [
    el('p', { class: 'tier' }, entry.kind === 'boss' ? 'Boss' : `${TIER[entry.tier]} ${KIND[entry.kind]}`),
    el('h2', { id: 'detail-name', tabindex: '-1' }, entry.name),
  ];
  if (entry.kind === 'boss') {
    const place = places.get(entry.home);
    parts.push(
      el('p', { class: 'tagline' }, entry.tagline),
      block('Where', el('div', {}, el('b', {}, entry.home), el('p', {}, whereIs(place)))),
      // What it keeps, and under that what it does not give yet (`pending`: a relic still being made). A boss that
      // drops nothing at all has only the second part.
      block('Drops', el('div', {},
        entry.drops.length ? el('ul', { class: 'drops' }, entry.drops.map((name) => {
          const thing = entries.find((other) => other.name === name && other.kind !== 'boss');
          if (!thing) return el('li', {}, el('b', {}, name));
          return el('li', {}, el('a', { href: `#${thing.id}`, 'data-entry': thing.id, style: `--tier: ${lightOf(thing)}; --rank: ${RANK[thing.tier]}` },
            el('img', { class: 'pixel', src: thing.art, alt: '', width: 16, height: 16, decoding: 'async' }),
            el('b', {}, thing.name), el('span', { class: 'tier' }, `${TIER[thing.tier]} ${KIND[thing.kind]}`)));
        })) : null,
        entry.pending || !entry.drops.length ? toCome(entry) : null)),
      // What a player meets in the fight, move by move, where it has been written down.
      entry.fight?.length ? block('The fight', el('ul', {}, entry.fight.map((move) => el('li', {}, el('span', { class: 'how' }, move.when), el('b', {}, move.name), el('p', {}, move.what)))), 'fight') : null,
      entry.notes?.length ? block('Know this', el('ul', { class: 'notes' }, entry.notes.map((note) => el('li', {}, el('p', {}, note))))) : null);
  } else {
    parts.push(el('p', { class: 'tagline' }, entry.tagline), entry.about && el('p', { class: 'about' }, entry.about));
    parts.push(el('p', { class: 'acts' }, el('button', { class: 'btn quiet', type: 'button', 'data-compare-this': true }, 'Compare')));
    for (const [title, body, cls] of facts(entry, { tile: true })) if (body) parts.push(block(title, body, cls));
  }
  if (list.length > 1) {
    parts.push(el('nav', { class: 'around', 'aria-label': 'More in the Codex' },
      el('a', { href: `#${prev.id}`, 'data-step': '-1' }, el('span', {}, 'Previous'), prev.name),
      el('a', { href: `#${next.id}`, 'data-step': '1' }, el('span', {}, 'Next'), next.name)));
  }
  const nodes = parts.filter(Boolean);
  nodes.forEach((node, i) => node.style.setProperty('--i', i));
  words.replaceChildren(...nodes);
  // Every entry's name rolls in on its letter reels, as a made thing's does in the recipe panel (js/craft.js), so a
  // relic opened straight to its page (one with no recipe shown) gets the same arrival as one that is crafted.
  // The reels roll on a copy laid exactly over the name (hidden from screen readers); the name itself stays plain
  // text the whole time, only unseen until the copy has landed.
  nameReels?.destroy();
  nameReels = null;
  const heading = $('#detail-name', words);
  if (calm.matches || !heading) return;
  const copy = heading.cloneNode(true);
  copy.removeAttribute('id'); copy.removeAttribute('tabindex'); copy.setAttribute('aria-hidden', 'true');
  copy.className = 'name-reels';
  Object.assign(copy.style, { left: `${heading.offsetLeft}px`, top: `${heading.offsetTop}px`, width: `${heading.offsetWidth}px` });
  words.append(copy);
  heading.classList.add('under-reels');
  const reels = glyphLottery(copy, { accent: lightOf(entry) });
  if (!reels) { copy.remove(); heading.classList.remove('under-reels'); return; }
  const end = () => { copy.remove(); heading.classList.remove('under-reels'); };
  nameReels = { destroy: () => { reels.destroy(); end(); } };
  reels.spin({ delay: 120 });
  reels.done.then(end, end);
}

/** Changes the open entry: the words leave one way and the new ones arrive from the other; the model changes in place. */
async function swap(entry, dir) {
  const turn = ++swapping;
  words.classList.add('swap');
  const from = words.style.transform || 'none';
  if (!calm.matches) await words.animate([{ opacity: getComputedStyle(words).opacity, transform: from }, { opacity: 0, transform: `translateX(${-dir * 34}px)` }], { duration: 130, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
  if (turn !== swapping || open !== entry) return;
  const hadFocus = words.contains(document.activeElement);
  dressStage(entry); picture(entry); model(entry); write(entry);
  words.style.transform = ''; words.style.opacity = '';
  for (const a of words.getAnimations()) a.cancel();
  scroller.scrollTop = 0;
  if (hadFocus) $('h2', words)?.focus({ preventScroll: true });
  if (!calm.matches) words.animate([{ opacity: 0, transform: `translateX(${dir * 44}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
}

function step(dir, options) {
  if (!open) return;
  const list = order(), at = list.indexOf(open);
  if (list.length < 2) return;
  go(list[(at + dir + list.length) % list.length], { dir, ...options });
}

// ---- roll the void -------------------------------------------------------------------------------------------------
// A reel of pictures in a ring: fast, then slower, then one. It rolls relics, unless the filter is showing only
// crystals or only bosses, and never lands on what it landed on last time. A press anywhere, or any key, cuts to the
// answer; with reduced motion there is no reel at all, just the answer.

const roll = $('[data-roll]'), reel = $('[data-roll-reel]'), rollName = $('[data-roll-name]'), rollTier = $('[data-roll-tier]'), rollSay = $('[data-roll-say]');
let rolling = null, lastRolled = null;

function rollable() {
  const kind = filter.kind === 'all' ? 'relic' : filter.kind;
  let list = entries.filter((entry) => entry.kind === kind && (filter.tier === 'all' || entry.tier === filter.tier));
  if (list.length < 2) list = entries.filter((entry) => entry.kind === kind);
  return list;
}

function face(entry, { arrive = true } = {}) {
  const { src, pixel } = artOf(entry);
  const next = el('span', { class: 'roll-face art' }, lit(src, '', { pixel, eager: true }));
  const old = [...reel.children];
  reel.append(next);
  rollName.textContent = entry.name;
  roll.style.setProperty('--tier', lightOf(entry));
  if (arrive && !calm.matches) {
    next.animate([{ transform: 'translateY(46%) scale(.86)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 150, easing: 'ease-out' });
    for (const node of old) { const gone = () => node.remove(); node.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-46%) scale(.86)', opacity: 0 }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished.then(gone, gone); }
  } else for (const node of old) node.remove();
  return next;
}

async function startRoll() {
  if (rolling) return;
  const list = rollable();
  if (!list.length) return;
  const pool = list.filter((entry) => entry !== lastRolled && entry !== open);
  const chosen = (pool.length ? pool : list)[Math.floor(Math.random() * (pool.length || list.length))];
  lastRolled = chosen;
  if (calm.matches) { rollSay.textContent = `The void chose ${chosen.name}.`; go(chosen, { keyboard: true }); return; }

  const run = rolling = { chosen, cut: null, back: document.activeElement };
  const cut = new Promise((done) => { run.cut = done; });
  rest(); unshine();
  hidePair({ quiet: true });
  roll.hidden = false;
  roll.dataset.state = 'spinning';
  rollTier.textContent = ''; rollSay.textContent = 'The void is choosing.';
  reel.replaceChildren();
  if (mode !== 'split') setModal(true);
  roll.focus({ preventScroll: true });

  // The reel: every picture is warmed first, so none of them pops in half-way through a spin.
  const others = list.filter((entry) => entry !== chosen);
  for (const entry of list) { const img = new Image(); img.src = artOf(entry).src; }
  const stops = Math.max(12, Math.min(20, list.length * 2));
  let at = Math.floor(Math.random() * Math.max(1, others.length));
  for (let i = 0; i < stops && rolling === run && !run.done; i++) {
    const last = i === stops - 1;
    face(last || !others.length ? chosen : others[at++ % others.length]);
    // Each stop is held a little longer than the one before: the reel is running down.
    const hold = 70 + 360 * (i / (stops - 1)) ** 2.4;
    if (!last) await Promise.race([sleep(hold), cut]);
    if (run.cutNow) break;
  }
  if (rolling !== run) return;
  land(run);
}

/** The reel stops on the chosen one: its name, its tier's light, a beat to take it in, and then it opens. */
async function land(run) {
  if (run.done) return;
  run.done = true;
  const { chosen } = run;
  const shown = $('.roll-face:last-child .lit', reel) && rollName.textContent === chosen.name ? reel.lastElementChild : face(chosen, { arrive: false });
  roll.dataset.state = 'landed';
  rollTier.textContent = chosen.kind === 'boss' ? 'Boss' : `${TIER[chosen.tier]} ${KIND[chosen.kind]}`;
  rollSay.textContent = `The void chose ${chosen.name}.`;
  await Promise.race([sleep(run.cutNow ? 380 : 1050), new Promise((done) => { run.cut = done; })]);
  if (rolling !== run) return;
  const from = $('.lit', shown);
  rolling = null;
  if (mode !== 'split') root.removeAttribute('data-modal');   // the entry takes the page over from the roll in one move
  go(chosen, { from, keyboard: true });
  roll.dataset.state = 'leaving';
  await sleep(360);
  if (!rolling) { roll.hidden = true; reel.replaceChildren(); }
}

/** Puts the roll away without an answer (Escape, Back). */
function endRoll() {
  const run = rolling;
  if (!run) return;
  rolling = null; run.done = true; run.cut?.();
  roll.hidden = true; reel.replaceChildren();
  if (!open && !pair) setModal(false);
  if (run.back?.isConnected) run.back.focus({ preventScroll: true });
}
/** A press or a key while it spins: straight to the answer. Once it has landed: open it now. */
function hurry() { const run = rolling; if (!run) return; run.cutNow = true; run.cut?.(); }

$('[data-roll-go]').addEventListener('click', startRoll);
roll.addEventListener('click', hurry);

// ---- compare two -----------------------------------------------------------------------------------------------------
// Two relics, or two crystals, side by side: the same facts in the same order, a row of one level with the same row of
// the other, and both models turning. On an open foldable there is one to a screen and nothing on the hinge.

const compare = $('[data-compare]'), grid = $('[data-compare-grid]'), cmpScroller = $('[data-compare-scroller]');
let lastPair = null, pairOpener = null;

// ---- the menu that changes a side -----------------------------------------------------------------------------------
// Our own list, not the system's picker: a panel under its "Change" button (on an open foldable it stays on that side
// of the hinge), or on a phone a sheet from the bottom. One row to a thing, its picture and its name, relics and then
// crystals. What the other side holds is listed but cannot be chosen. Arrows move, typing jumps to a name, Escape or
// a press outside closes, and the focus goes back to the button.
let picker = null;   // the open menu: { key(event), close(refocus) }
const closePicker = (refocus = false) => picker?.close(refocus);

function openPicker(button) {
  closePicker();
  if (!pair) return;
  const side = Number(button.dataset.side), held = pair[side], other = pair[1 - side];
  const rows = [];
  const row = (entry) => {
    const node = el('button', { type: 'button', class: 'menu-row', role: 'option', tabindex: '-1', 'data-id': entry.id, 'aria-selected': String(entry === held), 'aria-disabled': entry === other && 'true' },
      el('img', { class: 'pixel', src: entry.art, alt: '', width: 32, height: 32, decoding: 'async' }),
      el('span', {}, entry.name));
    rows.push(node);
    return node;
  };
  const list = el('div', { class: 'menu-list', role: 'listbox', 'aria-label': `${side ? 'Right side' : 'Left side'}: choose what to compare` },
    [['relic', 'Relics'], ['crystal', 'Crystals']].map(([kind, label]) => el('div', { role: 'group', 'aria-label': label },
      el('p', { class: 'menu-group', 'aria-hidden': 'true' }, label), entries.filter((e) => e.kind === kind).map(row))));
  const panel = el('div', { class: 'menu' }, list);
  const layer = el('div', { class: 'menu-layer', 'data-kind': mode === 'sheet' ? 'sheet' : 'drop' }, panel);
  compare.append(layer);
  button.setAttribute('aria-expanded', 'true');

  if (mode !== 'sheet') {
    const anchor = button.getBoundingClientRect(), middle = innerWidth / 2;
    // (The hinge is the 20px down the middle of an open foldable.)
    const [from, to] = mode !== 'split' ? [0, innerWidth] : side ? [middle + 10, innerWidth] : [0, middle - 10];
    const width = Math.min(320, to - from - 20);
    const left = Math.max(from + 10, Math.min(to - 10 - width, anchor.left + anchor.width / 2 - width / 2));
    const top = Math.max(10, Math.min(anchor.bottom + 8, innerHeight - 260));
    panel.style.cssText = `left: ${left}px; top: ${top}px; width: ${width}px; max-height: ${Math.min(440, innerHeight - top - 12)}px`;
  }

  const enabled = () => rows.filter((node) => !node.hasAttribute('aria-disabled'));
  const move = (node) => { node.focus({ preventScroll: true }); node.scrollIntoView({ block: 'nearest' }); };
  let typed = '', typedAt = -Infinity;
  const api = picker = {
    close(refocus = true) {
      if (picker !== api) return;
      picker = null;
      layer.remove();
      button.setAttribute('aria-expanded', 'false');
      if (refocus && button.isConnected) button.focus({ preventScroll: true });
    },
    key(e) {
      const able = enabled(), at = able.indexOf(document.activeElement), typing = performance.now() - typedAt < 700;
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: able.length - 1, PageDown: at + 6, PageUp: at - 6 }[e.key];
      if (e.key === 'Escape') { e.preventDefault(); api.close(); }
      // Tab goes on from the button, as from any closed list.
      else if (e.key === 'Tab') api.close();
      else if (to !== undefined) { e.preventDefault(); move(able[Math.max(0, Math.min(able.length - 1, to))]); }
      else if (e.key === 'Enter' || (e.key === ' ' && !typing)) { e.preventDefault(); if (rows.includes(document.activeElement)) choose(document.activeElement); }
      else if (e.key.length === 1) {
        e.preventDefault();
        typed = (typing ? typed : '') + e.key.toLowerCase();
        typedAt = performance.now();
        // The same letter again and again goes round the names that begin with it.
        const again = [...typed].every((c) => c === typed[0]), want = again ? typed[0] : typed;
        const from = Math.max(0, at + (again ? 1 : 0));
        const found = [...able.slice(from), ...able.slice(0, from)].find((node) => node.textContent.toLowerCase().startsWith(want));
        if (found) move(found);
      }
    },
  };
  function choose(node) {
    if (picker !== api || node.hasAttribute('aria-disabled')) return;
    const entry = byId.get(node.dataset.id);
    api.close(entry === held);
    if (entry === held) return;
    turnSide(side, entry);
    $(`.cmp-col[data-side="${side}"] .cmp-change`, grid)?.focus({ preventScroll: true });
  }
  layer.addEventListener('click', (e) => {
    const node = e.target.closest('.menu-row');
    if (node) choose(node);
    else if (!panel.contains(e.target)) api.close();
  });

  const current = rows.find((node) => node.dataset.id === held.id);
  list.scrollTop = current.offsetTop - list.clientHeight / 2 + current.offsetHeight / 2;
  current.focus({ preventScroll: true });
}

/** Something to set beside `entry`: what it was last compared with, if that still makes sense, or its neighbour. */
function partner(entry) {
  const before = lastPair?.find((other) => comparable(entry, other));
  if (before) return before;
  const same = entries.filter((other) => other.kind === entry.kind);
  return same[(same.indexOf(entry) + 1) % same.length];
}

function comparePair(a, b) {
  if (!comparable(a, b)) return;
  // Closed again, the focus goes back to where this started: the button, or the card of the entry it was started from.
  const back = open && detail.contains(document.activeElement) ? cards.get(open.id) : document.activeElement;
  address(`#${COMPARE}${a.id},${b.id}`);
  hide({ instant: true, quiet: true });
  showPair([a, b], { back });
}

function column(entry, side) {
  const same = entries.filter((other) => other.kind === entry.kind), other = pair[1 - side];
  const name = side ? 'Right side' : 'Left side';
  const at = same.indexOf(entry);
  const near = (dir) => { let i = at; do { i = (i + dir + same.length) % same.length; } while (same[i] === other && same.length > 2); return same[i]; };
  const { src, pixel } = artOf(entry);
  const stand = el('div', { class: 'cmp-model', 'data-model': entry.model, 'data-model-ground': 'off', 'data-model-spin': 'off', 'data-model-tint': lightOf(entry) }, el('div', { class: 'fallback art' }, lit(src, whatIs(entry), { pixel, eager: true })));
  const head = el('header', { class: 'cmp-head' },
    el('p', { class: 'cmp-pick' },
      el('button', { type: 'button', 'data-side': side, 'data-turn': near(-1).id, 'aria-label': `${name}, previous: ${near(-1).name}` }, el('span', { 'aria-hidden': 'true' })),
      el('button', { type: 'button', class: 'cmp-change', 'data-side': side, 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-label': `${name}: choose what to compare` }, 'Change'),
      el('button', { type: 'button', 'data-side': side, 'data-turn': near(1).id, 'data-next': true, 'aria-label': `${name}, next: ${near(1).name}` }, el('span', { 'aria-hidden': 'true' }))),
    stand,
    el('p', { class: 'tier' }, `${TIER[entry.tier]} ${KIND[entry.kind]}`),
    el('h2', { id: `cmp-name-${side}` }, entry.name),
    el('p', { class: 'tagline' }, entry.tagline),
    el('a', { class: 'more', href: `#${entry.id}`, 'data-entry': entry.id }, 'Open it'));
  const rows = facts(entry).map(([title, body, cls]) => block(title, body ?? el('p', { class: 'none' }, 'None'), cls ?? ''));
  return el('section', { class: 'cmp-col', 'data-side': side, 'aria-labelledby': `cmp-name-${side}`, style: `--tier: ${lightOf(entry)}; --rank: ${RANK[entry.tier]}; --rows: ${rows.length + 1}` }, head, ...rows);
}

function showPair(next, { side = -1, back = document.activeElement } = {}) {
  closePicker();
  const was = pair;
  pair = next;
  lastPair = next;
  if (!was) { pairOpener = back; rest(); }
  // Only the side that changed is redrawn: the other model keeps turning where it was.
  for (const i of [0, 1]) {
    if (was && was[i] === next[i] && side !== -1) {
      // Its picker still has to know what the other side now holds.
      const old = $(`.cmp-col[data-side="${i}"]`, grid);
      const fresh = column(next[i], i);
      $('.cmp-pick', old).replaceWith($('.cmp-pick', fresh));
      continue;
    }
    const fresh = column(next[i], i), old = $(`.cmp-col[data-side="${i}"]`, grid);
    if (old) old.replaceWith(fresh); else grid.append(fresh);
    if (was && !calm.matches) fresh.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
  }
  mountModels(grid);
  compare.hidden = false;
  if (!was) {
    compare.dataset.open = 'true';
    cmpScroller.scrollTop = 0;
    setModal(true);
    compare.focus({ preventScroll: true });
  }
  dress();
}

function hidePair({ quiet = false } = {}) {
  if (!pair) return;
  closePicker();
  pair = null;
  const inside = compare.contains(document.activeElement);
  compare.dataset.open = 'false';
  compare.hidden = true;
  grid.replaceChildren();   // and with them their models, and the models' WebGL contexts
  if (!open || mode === 'split') setModal(!!open && mode !== 'split');
  dress();
  if (quiet || !inside) return;
  const back = pairOpener?.isConnected && pairOpener.getClientRects().length ? pairOpener : $('[data-compare-go]');
  back.focus({ preventScroll: true });
  if (back.matches('a.card')) back.scrollIntoView({ block: 'nearest' });
}

/** One side of the comparison changes to `entry`. If that is the other kind of thing, the other side follows it there. */
function turnSide(side, entry) {
  if (!pair || !entry || entry.kind === 'boss') return;
  const next = [...pair];
  next[side] = entry;
  if (!comparable(next[0], next[1])) next[1 - side] = entries.filter((e) => e.kind === entry.kind && e !== entry)[0];
  if (!comparable(next[0], next[1])) return;
  const at = document.activeElement;
  const focus = at?.matches?.('[data-turn], .cmp-change') ? (at.matches('.cmp-change') ? '.cmp-change' : at.hasAttribute('data-next') ? '[data-next]' : '[data-turn]') : null;
  history.replaceState(history.state, '', `#${COMPARE}${next[0].id},${next[1].id}`);
  showPair(next, { side });
  if (focus) $(`.cmp-col[data-side="${side}"] ${focus}`, grid)?.focus({ preventScroll: true });
}

compare.addEventListener('click', (e) => {
  const turn = e.target.closest('[data-turn]'), entry = e.target.closest('[data-entry]'), change = e.target.closest('.cmp-change');
  if (change) { openPicker(change); return; }
  if (turn) { turnSide(Number(turn.dataset.side), byId.get(turn.dataset.turn)); return; }
  if (entry && byId.has(entry.dataset.entry)) { e.preventDefault(); go(byId.get(entry.dataset.entry), { keyboard: true }); return; }
  if (e.target.closest('[data-compare-swap]') && pair) { history.replaceState(history.state, '', `#${COMPARE}${pair[1].id},${pair[0].id}`); showPair([pair[1], pair[0]]); return; }
  if (e.target.closest('[data-compare-close]')) close();
});
$('[data-compare-go]').addEventListener('click', () => {
  // The two it starts with: what the filter is showing, relics before anything else.
  const shown = entries.filter((entry) => matches(entry) && entry.kind !== 'boss');
  const first = shown[0] ?? entries[0];
  const second = shown.find((entry) => comparable(first, entry)) ?? partner(first);
  comparePair(first, second);
});

// ---- hands and keys ----------------------------------------------------------------------------------------------

const plain = (e) => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

main.addEventListener('click', (e) => {
  const card = e.target.closest('a.card');
  if (!card || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const entry = byId.get(card.dataset.id);
  if (!entry) return;
  e.preventDefault();
  if (rolling) endRoll();   // on an open foldable the index is still in reach while the void chooses: choosing for yourself wins
  // A relic or a crystal: how it is got, shown happening, growing out of its picture (the panel's "Everything about it"
  // goes on to the entry). A boss: its entry.
  if (craft?.has(entry)) forge(entry, { from: $('.art > .lit', card) ?? card });
  else go(entry, { from: $('.art > .lit', card), keyboard: e.detail === 0 });
});

detail.addEventListener('click', (e) => {
  const stepper = e.target.closest('[data-step]');
  if (stepper) { e.preventDefault(); step(Number(stepper.dataset.step)); return; }
  // The small bench in "How to get it": the panel grows out of it.
  const tile = e.target.closest('[data-craft-open]');
  if (tile && plain(e)) { forge(byId.get(tile.dataset.craftOpen), { from: $('[data-source]', tile) ?? tile }); return; }
  // A link to another entry (what a boss keeps, the boss that keeps this): it opens here, without a new step of history.
  const link = e.target.closest('a[data-entry]');
  if (link && byId.has(link.dataset.entry)) { e.preventDefault(); const to = byId.get(link.dataset.entry); go(to, { dir: entries.indexOf(to) < entries.indexOf(open) ? -1 : 1 }); return; }
  if (e.target.closest('[data-compare-this]') && open) { comparePair(open, partner(open)); return; }
  // The close button, or (on a phone) the sliver of page showing above the sheet.
  if (e.target.closest('[data-close]') || (e.target === detail && mode === 'sheet')) close();
});

craftBox.addEventListener('click', (e) => {
  if (!plain(e) || !crafting()) return;
  // A crystal that is an ingredient: on to its own recipe, growing out of its square.
  const chain = e.target.closest('[data-chain]'), next = e.target.closest('[data-craft-entry]');
  if (chain && byId.has(chain.dataset.chain)) { e.preventDefault(); forge(byId.get(chain.dataset.chain), { from: chain }); return; }
  if (next && byId.has(next.dataset.craftEntry)) { e.preventDefault(); onward(byId.get(next.dataset.craftEntry)); return; }
  if (e.target.closest('[data-craft-up]') && craft.before()) { forge(craft.before(), { back: true }); return; }
  // The way out, or (on a phone) the sliver of page showing above the sheet.
  if (e.target.closest('[data-craft-close]') || (e.target === craftBox && mode === 'sheet')) leave();
});

/** Keeps Tab inside `box` while it covers the page. */
function trap(e, box) {
  const stops = $$('button, a[href], [tabindex]:not([tabindex="-1"])', box).filter((node) => node.getClientRects().length && !node.disabled);
  if (!stops.length) return;
  const first = stops[0], last = stops.at(-1), at = document.activeElement;
  if (e.shiftKey && (at === first || !box.contains(at))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (at === last || !box.contains(at))) { e.preventDefault(); first.focus(); }
}

document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (crafting()) {
    // Escape puts the panel away; Enter or Space while its show runs is "get on with it".
    if (e.key === 'Escape') { e.preventDefault(); leave(); }
    else if (e.key === 'Tab') trap(e, craftBox);
    else if ((e.key === 'Enter' || e.key === ' ') && craft.playing()) { e.preventDefault(); craft.skip(); }
    return;
  }
  if (rolling) {
    if (e.key === 'Escape') { e.preventDefault(); endRoll(); } else if (e.key === 'Tab') trap(e, roll); else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hurry(); }
    return;
  }
  if (pair) {
    if (picker) { picker.key(e); return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.matches?.('.cmp-change')) { e.preventDefault(); openPicker(e.target); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') trap(e, compare);
    return;
  }
  if (!open) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.closest?.('input, textarea, [data-model]')) {
    e.preventDefault();
    step(e.key === 'ArrowRight' ? 1 : -1);
    return;
  }
  // The focus stays in the open entry until it is closed.
  if (e.key === 'Tab' && root.hasAttribute('data-modal')) trap(e, detail);
});

// Swiping the words sideways steps to the next or the last entry. Sideways only: up and down is the browser's, to
// scroll (touch-action: pan-y), and a swipe that starts on the model turns the model instead.
let swipe = null;
scroller.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' || !open || e.target.closest('[data-model], a, button')) return;
  swipe = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), dx: 0, held: false };
});
scroller.addEventListener('pointermove', (e) => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (!swipe.held) {
    if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    swipe.held = true;
    try { scroller.setPointerCapture(e.pointerId); } catch { /* gone */ }
  }
  swipe.dx = dx;
  if (!calm.matches) { words.style.transform = `translateX(${(dx * 0.55).toFixed(1)}px)`; words.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 420)); }
});
const endSwipe = (e, clean) => {
  if (!swipe || e.pointerId !== swipe.id) return;
  const { dx, held, at } = swipe;
  swipe = null;
  if (!held) return;
  const quick = Math.abs(dx) / Math.max(1, performance.now() - at) > 0.45;
  if (clean && (Math.abs(dx) > 70 || (quick && Math.abs(dx) > 28))) { step(dx < 0 ? 1 : -1); return; }
  if (!calm.matches) words.animate([{ transform: words.style.transform, opacity: words.style.opacity }, { transform: 'none', opacity: 1 }], { duration: 260, easing: EASE });
  words.style.transform = ''; words.style.opacity = '';
};
scroller.addEventListener('pointerup', (e) => endSwipe(e, true));
scroller.addEventListener('pointercancel', (e) => endSwipe(e, false));

// On a phone the sheet can be pulled down by its top edge to put it away.
let pull = null;
bar.addEventListener('pointerdown', (e) => {
  if (mode !== 'sheet' || !open || e.target.closest('button')) return;
  pull = { id: e.pointerId, y: e.clientY, at: performance.now(), dy: 0 };
  try { bar.setPointerCapture(e.pointerId); } catch { /* gone */ }
});
bar.addEventListener('pointermove', (e) => {
  if (!pull || e.pointerId !== pull.id) return;
  pull.dy = Math.max(0, e.clientY - pull.y);
  sheet.style.transform = `translateY(${pull.dy}px)`;
});
const endPull = (e, clean) => {
  if (!pull || e.pointerId !== pull.id) return;
  const { dy, at } = pull;
  pull = null;
  const quick = dy / Math.max(1, performance.now() - at) > 0.6;
  if (clean && (dy > 120 || (quick && dy > 36))) {
    // It leaves from where the finger let go of it.
    const away = sheet.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(100%)' }], { duration: calm.matches ? 0 : 220, easing: 'ease-in', fill: 'forwards' });
    const done = () => { close({ instant: true }); away.cancel(); sheet.style.transform = ''; };
    away.finished.then(done, done);
    return;
  }
  if (!calm.matches) sheet.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 280, easing: EASE });
  sheet.style.transform = '';
};
bar.addEventListener('pointerup', (e) => endPull(e, true));
bar.addEventListener('pointercancel', (e) => endPull(e, false));

// ---- start -------------------------------------------------------------------------------------------------------
// Last, so that everything above exists by the time the address is read.

mountNav();
mountSpace($('.sky canvas'));
if (fine.matches) hint.textContent = 'Drag to spin it. Hold it and scroll to zoom. Click twice to put it back.';
detail.hidden = false;
detail.dataset.open = 'false';
layout();

const load = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
try {
  // (Without the book of recipes the Codex still works: the panel then has only the words of how a thing is got.)
  const [relics, crystals, bosses, placeList, art, book] = await Promise.all([...['data/relics.json', 'data/crystals.json', 'data/bosses.json', 'data/places.json', 'img/art.json'].map(load), load('data/recipes.json').catch(() => ({ items: {}, recipes: {} }))]);
  ART = art;
  places = new Map(placeList.map((place) => [place.name, place]));
  const things = [...relics.map((r) => ({ ...r, kind: 'relic' })), ...crystals.map((c) => ({ ...c, kind: 'crystal' }))];
  const taken = new Set(things.map((thing) => thing.id));
  // A boss's model is its head, where the pack has one.
  const fights = bosses.filter((boss) => !taken.has(boss.id)).map((b) => ({ ...b, kind: 'boss', render: b.art, model: HEADS[b.id] ? `boss/${b.id}` : null }));
  entries = [...things, ...fights];
  entries.forEach((entry, i) => { entry.no = String(i + 1).padStart(2, '0'); });
  byId = new Map(entries.map((entry) => [entry.id, entry]));
  craft = createCraft({
    host: craftBox, el, lit, artOf, lightOf, calm, fine, book, byId, entries, labels: OBTAIN, heads: HEADS, bossLight: LIGHT.boss,
    rankOf: (entry) => RANK[entry.tier ?? 'boss'], tierLine: (entry) => `${TIER[entry.tier]} ${KIND[entry.kind]}`,
    placeLine: (home) => whereIs(places.get(home)), layout: () => mode, onPulled: () => leave({ instant: true }),
  });
  drawIndex();
  drawFilters();
  applyFilter({ animate: false });
  for (const node of $$('[data-count]')) {
    const n = { relics: relics.length, crystals: crystals.length, bosses: fights.length }[node.dataset.count];
    if (n !== undefined) node.textContent = word(n, node.hasAttribute('data-cap'));
  }
  sync();
  main.dataset.ready = '1';
} catch (error) {
  for (const list of $$('[data-cards]')) list.replaceChildren(el('li', { class: 'nothing' }, 'This part did not load. Refresh the page to try again.'));
  main.dataset.ready = 'error';
  console.error(error);
}
