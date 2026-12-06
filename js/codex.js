// The Codex: every relic and crystal in data/relics.json and data/crystals.json, as an index you can filter and open.
//
// The address says which entry is open: codex.html#krampus-chain opens that one, and any id that is not in the data
// (a mistyped one, or something the site does not show) is simply the index. Opening from the index adds one step to
// the browser's history, so Back closes; moving between entries while one is open replaces that step, so Back still
// closes rather than walking back through everything you looked at.
//
// The page lays itself out three ways (css/codex.css): "page" on a desktop, "sheet" on a phone, "split" on an open
// foldable, where the index stays in the left half and the entry lives in the right. Which one is decided here, from
// the width and the shape of the screen, and only ever re-decided when the width changes: a phone's toolbars sliding
// away change the height many times a second and must not rebuild anything.
import { mountModels } from './model-viewer.js';
import { mountNav } from './nav.js';
import { mountSpace } from './space.js';

const TIER = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic', santa: 'Santa' };
const TIER_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic', 'santa'];
const OBTAIN = { boss: 'Won from a boss', 'rare-drop': 'A rare drop', recipe: 'Crafted', shop: 'Sold in the shop', present: 'Found in a present', chosen: 'It chooses you' };
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const EASE = 'cubic-bezier(.2, .7, .2, 1)';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(hover: hover) and (pointer: fine)');
const segments = matchMedia('(horizontal-viewport-segments: 2)');
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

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
const artOf = (entry) => (entry.kind === 'relic' && entry.render ? { src: entry.render, pixel: false } : { src: entry.art, pixel: true });

// ---- the page's parts --------------------------------------------------------------------------------------------

const root = document.documentElement, main = $('#main');
const detail = $('[data-detail]'), sheet = $('[data-sheet]'), bar = $('[data-bar]'), scroller = $('[data-scroller]');
const stage = $('[data-stage]'), words = $('[data-words]'), hint = $('[data-hint]'), where = $('[data-where]');
const fallback = el('div', { class: 'fallback art' });
stage.append(fallback);

let entries = [], byId = new Map(), cards = new Map();
let open = null;               // the entry that is open, or null
let mode = '';                 // page, sheet or split
let filter = { kind: 'all', tier: 'all' };
let closing = 0, swapping = 0, turned = false, opener = null;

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
  if (next === mode) return;
  mode = next;
  root.dataset.layout = mode;
  rest();
  setModal(!!open && mode !== 'split');
  if (open) { sheet.style.transform = ''; cards.get(open.id)?.scrollIntoView({ block: 'nearest' }); }
}
let wide = window.innerWidth;
addEventListener('resize', () => { if (window.innerWidth !== wide) { wide = window.innerWidth; layout(); } });
segments.addEventListener?.('change', layout);

/** While an entry covers the page (not in the split layout), the page behind it is out of reach and does not scroll. */
function setModal(on) {
  if (on === root.hasAttribute('data-modal')) return;
  if (on) root.style.setProperty('--oy', `${Math.round(window.scrollY + window.innerHeight / 2)}px`);
  root.toggleAttribute('data-modal', on);
  // Covering the page it is a dialog; beside the index (the split layout) it is just a part of the page.
  if (on) { detail.setAttribute('role', 'dialog'); detail.setAttribute('aria-modal', 'true'); } else { detail.removeAttribute('role'); detail.removeAttribute('aria-modal'); }
  for (const node of [main, $('.nav'), $('.skip'), $('.foot')]) if (node) node.inert = on;
  root.style.overflow = on ? 'hidden' : '';
}

// ---- the index ----------------------------------------------------------------------------------------------------

function drawIndex() {
  for (const kind of ['relic', 'crystal']) {
    $(`[data-cards="${kind}"]`).replaceChildren(...entries.filter((entry) => entry.kind === kind).map((entry) => {
      const { src, pixel } = artOf(entry);
      const card = el('a', { class: 'card', href: `#${entry.id}`, 'data-id': entry.id, 'data-kind': entry.kind, 'data-tier': entry.tier },
        el('span', { class: 'art' }, lit(src, '', { pixel })),
        el('span', { class: 'label' },
          el('span', { class: 'meta' },
            el('span', { class: 'n', 'aria-hidden': 'true' }, entry.no),
            el('img', { class: 'icon pixel', src: entry.art, alt: '', width: 16, height: 16, loading: 'lazy', decoding: 'async' }),
            el('span', { class: 'tier' }, TIER[entry.tier])),
          el('h3', {}, entry.name),
          el('span', { class: 'tagline' }, entry.tagline)));
      card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && fine.matches) arm(card); });
      card.addEventListener('pointerleave', () => rest(card));
      card.addEventListener('focus', () => { if (card.matches(':focus-visible') && fine.matches) arm(card); });
      card.addEventListener('blur', () => rest(card));
      cards.set(entry.id, card);
      return el('li', {}, card);
    }));
  }
}

// ---- filters -----------------------------------------------------------------------------------------------------

function drawFilters() {
  const present = TIER_ORDER.filter((tier) => entries.some((entry) => entry.tier === tier));
  $('[data-tiers]').append(...present.map((tier) => el('button', { type: 'button', 'data-tier': tier, 'aria-pressed': 'false' }, TIER[tier])));
  $('[data-filters]').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.kind) filter.kind = button.dataset.kind;
    if (button.dataset.tier) filter.tier = button.dataset.tier;
    applyFilter();
  });
  $('[data-reset]').addEventListener('click', () => { filter = { kind: 'all', tier: 'all' }; applyFilter(); });
}

const matches = (entry) => (filter.kind === 'all' || entry.kind === filter.kind) && (filter.tier === 'all' || entry.tier === filter.tier);

function applyFilter({ animate = true } = {}) {
  // A tier the chosen kind does not have (a Common relic) is not offered, and is let go of if it was chosen.
  const offered = new Set(entries.filter((entry) => filter.kind === 'all' || entry.kind === filter.kind).map((entry) => entry.tier));
  if (filter.tier !== 'all' && !offered.has(filter.tier)) filter.tier = 'all';
  const shown = [...cards.values()].filter((card) => !card.parentNode.hidden && !card.closest('.shelf').hidden);
  const before = animate && !calm.matches ? new Map(shown.map((card) => [card, card.getBoundingClientRect()])) : null;

  for (const button of $$('[data-kind]', $('[data-filters]'))) button.setAttribute('aria-pressed', String(button.dataset.kind === filter.kind));
  for (const button of $$('[data-tier]', $('[data-filters]'))) {
    button.setAttribute('aria-pressed', String(button.dataset.tier === filter.tier));
    button.hidden = button.dataset.tier !== 'all' && !offered.has(button.dataset.tier);
  }
  let count = 0;
  for (const entry of entries) { const on = matches(entry); cards.get(entry.id).parentNode.hidden = !on; if (on) count++; }
  for (const shelf of $$('[data-shelf]')) shelf.hidden = !entries.some((entry) => entry.kind === shelf.dataset.shelf && matches(entry));
  $('[data-nothing]').hidden = count > 0;
  $('[data-shown]').textContent = count === entries.length ? `All ${entries.length}` : `${count} of ${entries.length}`;

  if (!before) return;
  // Cards glide to where they now belong; ones that were not there arrive.
  for (const card of cards.values()) {
    if (card.parentNode.hidden || card.closest('.shelf').hidden) continue;
    const now = card.getBoundingClientRect(), was = before.get(card);
    if (!was) card.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: EASE });
    else if (Math.abs(was.left - now.left) > 1 || Math.abs(was.top - now.top) > 1) card.animate([{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` }, { transform: 'none' }], { duration: 520, easing: EASE });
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

const preview = el('span', { class: 'preview', 'data-model-drag': 'off', 'data-model-size': '1.12', 'aria-hidden': 'true' });
const corner = el('div', { class: 'preview-rest', 'aria-hidden': 'true' }, preview);
document.body.append(corner);
let armed = null, armTimer = 0;

function arm(card) {
  clearTimeout(armTimer);
  if (mode === 'split' || open || calm.matches || !byId.get(card.dataset.id)?.model) return;
  armTimer = setTimeout(() => {
    if (armed && armed !== card) armed.classList.remove('spun');
    armed = card;
    const id = byId.get(card.dataset.id).model;
    const same = preview.dataset.model === id && preview.dataset.modelState === 'live';
    preview.dataset.model = id;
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

// ---- opening and closing -----------------------------------------------------------------------------------------

/** What the address asks for: an entry in the data, or nothing. */
function asked() {
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { /* not an address we made */ }
  return byId.get(id) ?? null;
}

/** Makes the page match the address. */
function sync() {
  const entry = asked();
  if (entry) show(entry);
  else {
    // Something else after the #: not ours. Tidy it away and show the index.
    if (location.hash.length > 1) history.replaceState(history.state, '', location.pathname + location.search);
    hide();
  }
}
addEventListener('popstate', sync);
addEventListener('hashchange', sync);

/** Opens an entry and says so in the address. */
function go(entry, options) {
  if (open) history.replaceState(history.state, '', `#${entry.id}`);
  else history.pushState({ codex: true }, '', `#${entry.id}`);
  show(entry, options);
}

/**
 * Closes the open entry. If it was opened from the index, that is a step back in the history; if the page arrived on
 * it, the address is simply cleared. `instant` skips the way out (the sheet has already been pulled off the screen).
 */
function close({ instant = false } = {}) {
  if (!open) return;
  const stepBack = !!history.state?.codex;
  if (!stepBack) history.replaceState(null, '', location.pathname + location.search);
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

function hide({ instant = false } = {}) {
  if (!open && detail.dataset.open !== 'true') return;
  const entry = open;
  open = null;
  mark();
  const inside = detail.contains(document.activeElement);
  setModal(false);
  const card = entry && cards.get(entry.id);
  // Once it is out of sight the model is let go of, and its WebGL context with it.
  const away = () => { if (!open) { detail.dataset.open = 'false'; stage.removeAttribute('data-model'); } };
  clearTimeout(closing);
  if (mode === 'split') {
    away();
    if (inside) card?.focus({ preventScroll: true });
    return;
  }
  if (instant || calm.matches) away(); else { detail.dataset.open = 'closing'; closing = setTimeout(away, 300); }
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

// ---- what an open entry says -------------------------------------------------------------------------------------

/** The still picture on the stage: what shows until the model is live, and for good where there is no WebGL. */
function picture(entry) {
  const { src, pixel } = artOf(entry);
  fallback.replaceChildren(lit(src, entry.kind === 'relic' ? `${entry.name}, a relic` : `${entry.name}, a crystal`, { pixel, eager: true }));
}

/** The live model on the stage. The same box and the same WebGL context serve every entry while the detail is open. */
function model(entry) {
  if (!entry.model) { stage.removeAttribute('data-model'); return; }
  stage.dataset.model = entry.model;
  mountModels(stage);
}

function write(entry) {
  const list = order(), at = list.indexOf(entry), prev = list.at(at - 1), next = list[(at + 1) % list.length];
  where.replaceChildren(el('b', {}, entry.no), ` / ${String(entries.length).padStart(2, '0')}`);
  $('[data-step="-1"]', bar).setAttribute('aria-label', `Previous: ${prev.name}`);
  $('[data-step="1"]', bar).setAttribute('aria-label', `Next: ${next.name}`);

  const kind = entry.kind === 'relic' ? 'relic' : 'crystal';
  const block = (title, body, cls = '') => el('section', { class: `block ${cls}`.trim() }, el('h3', {}, title), body);
  const parts = [
    el('p', { class: 'tier' }, `${TIER[entry.tier]} ${kind}`),
    el('h2', { id: 'detail-name', tabindex: '-1' }, entry.name),
    el('p', { class: 'tagline' }, entry.tagline),
    entry.about && el('p', { class: 'about' }, entry.about),
    block('How to get it', el('div', {}, el('b', {}, OBTAIN[entry.obtain.kind] ?? 'In the world'), el('p', {}, entry.obtain.text))),
  ];
  if (entry.kind === 'relic') {
    parts.push(block(entry.moves.length === 1 ? 'Move' : 'Moves', el('ul', {}, entry.moves.map((move) => el('li', {}, el('span', { class: 'how' }, move.how), el('b', {}, move.name), el('p', {}, move.what))))));
    if (entry.flow) parts.push(block('Flow', el('div', {}, el('b', {}, entry.flow.name), el('p', {}, entry.flow.what)), 'flow'));
    if (entry.passives?.length) parts.push(block(entry.passives.length === 1 ? 'Passive' : 'Passives', el('ul', {}, entry.passives.map((p) => el('li', {}, el('b', {}, p.name), el('p', {}, p.what))))));
  } else {
    // A crystal's ability is written "Name: what it does".
    const cut = entry.effect.indexOf(': ');
    const name = cut > 0 ? entry.effect.slice(0, cut) : null, what = cut > 0 ? entry.effect.slice(cut + 2) : entry.effect;
    parts.push(block('Ability', el('div', {}, name && el('b', {}, name), el('p', {}, what[0].toUpperCase() + what.slice(1)))));
    if (entry.passive) parts.push(block('Passive', el('div', {}, el('p', {}, entry.passive))));
  }
  if (list.length > 1) {
    parts.push(el('nav', { class: 'around', 'aria-label': 'More in the Codex' },
      el('a', { href: `#${prev.id}`, 'data-step': '-1' }, el('span', {}, 'Previous'), prev.name),
      el('a', { href: `#${next.id}`, 'data-step': '1' }, el('span', {}, 'Next'), next.name)));
  }
  const nodes = parts.filter(Boolean);
  nodes.forEach((node, i) => node.style.setProperty('--i', i));
  words.replaceChildren(...nodes);
}

/** Changes the open entry: the words leave one way and the new ones arrive from the other; the model changes in place. */
async function swap(entry, dir) {
  const turn = ++swapping;
  words.classList.add('swap');
  const from = words.style.transform || 'none';
  if (!calm.matches) await words.animate([{ opacity: getComputedStyle(words).opacity, transform: from }, { opacity: 0, transform: `translateX(${-dir * 34}px)` }], { duration: 130, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
  if (turn !== swapping || open !== entry) return;
  const hadFocus = words.contains(document.activeElement);
  picture(entry); model(entry); write(entry);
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

// The hint under the model shows once the model is live, and goes for good the first time it is turned.
stage.addEventListener('modelstate', (e) => hint.classList.toggle('on', e.detail.state === 'live' && !turned));
stage.addEventListener('pointerdown', () => { turned = true; hint.classList.remove('on'); });
stage.addEventListener('keydown', () => { turned = true; hint.classList.remove('on'); });

// ---- hands and keys ----------------------------------------------------------------------------------------------

main.addEventListener('click', (e) => {
  const card = e.target.closest('a.card');
  if (!card || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const entry = byId.get(card.dataset.id);
  if (!entry) return;
  e.preventDefault();
  go(entry, { from: $('.art > .lit', card), keyboard: e.detail === 0 });
});

detail.addEventListener('click', (e) => {
  const stepper = e.target.closest('[data-step]');
  if (stepper) { e.preventDefault(); step(Number(stepper.dataset.step)); return; }
  // The close button, or (on a phone) the sliver of page showing above the sheet.
  if (e.target.closest('[data-close]') || (e.target === detail && mode === 'sheet')) close();
});

document.addEventListener('keydown', (e) => {
  if (!open || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'Escape') { e.preventDefault(); close(); return; }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.target.closest?.('input, textarea, select, [data-model]')) {
    e.preventDefault();
    step(e.key === 'ArrowRight' ? 1 : -1);
    return;
  }
  if (e.key === 'Tab' && root.hasAttribute('data-modal')) {
    // The focus stays in the open entry until it is closed.
    const stops = $$('button, a[href], [tabindex]:not([tabindex="-1"])', detail).filter((node) => node.getClientRects().length);
    if (!stops.length) return;
    const first = stops[0], last = stops.at(-1), at = document.activeElement;
    if (e.shiftKey && (at === first || !detail.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !detail.contains(at))) { e.preventDefault(); first.focus(); }
  }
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
if (fine.matches) hint.textContent = 'Drag to turn it. Click for a closer look.';
detail.hidden = false;
detail.dataset.open = 'false';
layout();

const load = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
try {
  const [relics, crystals, art] = await Promise.all(['data/relics.json', 'data/crystals.json', 'img/art.json'].map(load));
  ART = art;
  entries = [...relics.map((r) => ({ ...r, kind: 'relic' })), ...crystals.map((c) => ({ ...c, kind: 'crystal' }))];
  entries.forEach((entry, i) => { entry.no = String(i + 1).padStart(2, '0'); });
  byId = new Map(entries.map((entry) => [entry.id, entry]));
  drawIndex();
  drawFilters();
  applyFilter({ animate: false });
  for (const node of $$('[data-count]')) {
    const n = { relics: relics.length, crystals: crystals.length }[node.dataset.count];
    if (n !== undefined) node.textContent = word(n, node.hasAttribute('data-cap'));
  }
  sync();
  main.dataset.ready = '1';
} catch (error) {
  for (const list of $$('[data-cards]')) list.replaceChildren(el('li', { class: 'nothing' }, 'This part did not load. Refresh the page to try again.'));
  main.dataset.ready = 'error';
  console.error(error);
}
