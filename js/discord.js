// The Discord page (discord.html): what the ZeroCraft Discord is for, who is in it right now, and the way in.
//
// THE TWO PICTURES, AND HOW TO CHANGE THEM
//   Both live in img/discord/ and are named in discord.html, each on one <img data-pic> with a comment above it:
//     the logo frame     img/discord/logo.jpg          (the square picture over the squares)
//     the window frame   img/discord/space-still.png   the still picture, in src
//                        img/discord/space.gif         the animation that plays over it, in data-moving
//   To change one, save the new picture over the old file (same name), or put a new file in img/discord/ and write
//   its name in that src (and data-moving). Nothing else needs touching:
//     - the logo is always shown whole, in a rounded square, whatever its shape;
//     - the window takes the picture's own shape, read off the file: a tall phone screenshot (about 9 by 19.5)
//       stands upright, a wide desktop one lies flat, and neither is stretched;
//     - a plain screenshot needs only src: take data-moving out and the Pause button goes with it;
//     - change the alt text beside it to say what the new picture shows, and the caption under the window
//       (<span data-caption>) if it no longer fits;
//     - if a file is missing the frame does not break: it stays, empty, with a line saying a picture is on its way.
//   The window shows the still and plays the animation only when asked (its button, or a tap).
//
// WHAT IS A STAND-IN
//   The list under "Inside" is drawn from data/discord.json. Every entry there marked "placeholder": true is a
//   stand-in until the real channels are known (their names, what each is for, and the made-up exchange typed out in
//   each): replace them there and nowhere else. tools/check.mjs names the stand-ins every time it runs.
//   The page states only what the site already says elsewhere: the invite, that you ask to be whitelisted in the
//   Discord, that the players talk there, and the two numbers Discord itself gives. In-game chat is not linked to the
//   Discord, so nothing here says it is.
//
// THE ONE REQUEST THAT LEAVES THE SITE
//   Discord's public invite lookup, for two numbers: how many members, how many online. It is asked when the page
//   opens, every three minutes while the tab is showing, and when the logo is pressed (no more than once in twenty
//   seconds). No cookies and no referrer go with it, it is given five seconds, and if it fails, in any way, the page
//   says nothing about it: the numbers are simply not there. Nothing else is ever loaded from Discord.
//
// WHAT THERE IS TO PLAY WITH
//   - under the logo there is a small square for every member (or one for every few, in a big server), and the lit
//     ones are online now;
//   - press the logo and it asks again who is there;
//   - the window shows a still; its button, or a tap, plays the animation and stops it (never by itself);
//   - a place in the list opens to say what it is for, with a short example exchange;
//   - the three steps tick off and are remembered on this device. "Get on the whitelist" and "Copy the address" are
//     steps of the How to join page too, so a tick here is a tick there, and the other way round.
//
// window.zcDiscord = { counts(), refresh(), system(), motion() } is for the tests and for taking pictures.
import { ADDRESS, DISCORD } from './config.js';
import { copyText, mountNav } from './nav.js';
import { mountReveals, whenSeen } from './reveal.js';
import { mountSpace } from './space.js';

const EVERY = 3 * 60 * 1000;   // how often the numbers are asked for again while the tab is showing
const PATIENCE = 5000;         // how long Discord is given to answer
const AGAIN = 20 * 1000;       // pressing the logo asks again, but not more often than this
const ROOM = 160;              // the most squares there are under the logo
const MINE = 'zerocraft.discord', HOME = 'zerocraft.join';   // localStorage: this page's ticks, and the How to join page's
const SHARED = new Set(['whitelist', 'address']);            // the steps that are the How to join page's steps too
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const word = (n, capital = false) => { const w = WORDS[n] ?? String(n); return capital ? w[0].toUpperCase() + w.slice(1) : w; };
const plain = (n) => n.toLocaleString('en');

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

mountNav();
mountSpace($('.sky canvas'));

// ---- the two frames --------------------------------------------------------------------------------------------------

/**
 * One frame: its picture, or the empty frame when there is no picture to show. The frame is told the picture's shape
 * (--ar, and data-shape: tall, even or wide). Returns { box, img, still, moving, state() }.
 * The still picture is tried first; if it is not there and an animation is named, the animation stands in for it
 * (state() is then "lone": there is nothing to pause to). With neither, state() is "empty".
 */
function mountFrame(frame) {
  const img = $('[data-pic]', frame), empty = $('[data-empty]', frame), box = $('[data-pane]', frame) ?? frame;
  const still = img.getAttribute('src'), moving = img.dataset.moving || '';
  let fellBack = false;
  const show = () => {
    if (!img.naturalWidth || !img.naturalHeight) return;
    const ar = clamp(img.naturalWidth / img.naturalHeight, 0.42, 2.4);   // anything more extreme is cropped, not obeyed
    frame.style.setProperty('--ar', ar.toFixed(4));
    frame.dataset.shape = ar < 0.8 ? 'tall' : ar > 1.2 ? 'wide' : 'even';
    frame.dataset.state = 'shown';
    if (empty) empty.hidden = true;
  };
  const fail = () => {
    if (moving && !fellBack && img.getAttribute('src') !== moving) { fellBack = true; img.src = moving; return; }
    frame.dataset.state = 'empty';
    if (empty) empty.hidden = false;
  };
  img.addEventListener('load', show);
  img.addEventListener('error', fail);
  if (img.complete) { if (img.naturalWidth) show(); else fail(); }
  return { box, img, still, moving, state: () => (frame.dataset.state === 'empty' ? 'empty' : fellBack ? 'lone' : 'whole') };
}

/**
 * The window. If it has an animation, it plays once the window has been seen (never by itself with reduced motion),
 * a button pauses and plays it, and a tap on the window does the same.
 */
function mountWindow(frame) {
  const { box, img, still, moving, state } = mountFrame(frame);
  const button = $('[data-motion]', frame), say = $('[data-window-say]', frame);
  let playing = false, arrived = null;
  // Only a still and an animation together can be paused and played: with one of them missing the button goes.
  const whole = () => state() === 'whole';
  const settle = () => { if (!whole() && button) { button.hidden = true; playing = false; frame.dataset.playing = 'false'; } };
  const paint = () => {
    frame.dataset.playing = String(playing);
    if (!button) return;
    button.textContent = playing ? 'Pause' : 'Play';
    button.setAttribute('aria-label', playing ? 'Pause the animation' : 'Play the animation');
  };
  /** Fetches the animation ahead of showing it, once: true if it came. */
  const fetched = () => (arrived ??= new Promise((done) => { const ahead = new Image(); ahead.onload = () => done(true); ahead.onerror = () => done(false); ahead.src = moving; }));
  async function play() {
    if (!moving || playing || !whole()) return playing;
    if (!(await fetched()) || !whole()) { if (button) button.hidden = true; return false; }
    img.src = moving; playing = true; paint();
    return true;
  }
  function pause() {
    if (!playing || !whole()) return;
    img.src = still; playing = false; paint();
  }
  if (moving && button && whole()) {
    button.hidden = false;
    paint();
    img.addEventListener('error', settle);
    button.addEventListener('click', async () => {
      if (playing) pause(); else await play();
      if (say) say.textContent = playing ? 'The animation is playing.' : 'The animation is paused.';
    });
    box.addEventListener('click', () => { if (whole()) { if (playing) pause(); else play(); } });
  }
  return { state: () => ({ playing, src: img.getAttribute('src') }) };
}

// ---- the squares: one for every member ---------------------------------------------------------------------------

/**
 * The squares under the logo. setCounts({ members, online }) puts one there for every member, or one for every few
 * when there are more members than room, and lights the ones that are online. A press on the logo calls `onPress`.
 * Returns { setCounts, state }.
 */
function mountRoster(system, { onPress }) {
  const grid = $('[data-roster]', system), press = $('[data-ping]', system), legend = $('[data-legend]');
  let per = 1, dots = 0, lit = 0;

  /** The order the squares light in: the same every time, so one that was lit stays lit when the numbers change. */
  function order(n) {
    const list = Array.from({ length: n }, (_, i) => i);
    let seed = 20261218;
    for (let i = n - 1; i > 0; i--) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const j = seed % (i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function setCounts({ members, online }) {
    per = Math.max(1, Math.ceil(members / ROOM));
    dots = Math.ceil(members / per);
    lit = online > 0 ? clamp(Math.round(online / per), 1, dots) : 0;
    if (grid.children.length !== dots) grid.replaceChildren(...Array.from({ length: dots }, (_, i) => el('i', { style: `--n: ${i}` })));
    const on = new Set(order(dots).slice(0, lit));
    [...grid.children].forEach((square, i) => square.classList.toggle('on', on.has(i)));
    if (legend) {
      legend.textContent = per === 1 ? 'Each square is a member. The lit ones are online now.' : `Each square is ${plain(per)} members. The lit ones are online now.`;
      legend.dataset.on = '';
    }
  }

  press.addEventListener('click', () => onPress?.());
  return { setCounts, state: () => ({ dots, lit, per }) };
}

// ---- the numbers: asked of Discord ---------------------------------------------------------------------------------

/** Asks Discord how many members there are and how many are online. Resolves to { members, online }, or null for any reason at all. */
async function ask() {
  const code = new URL(DISCORD).pathname.replace(/^\/+|\/+$/g, '');
  if (!/^[\w-]+$/.test(code)) return null;
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), PATIENCE);
  try {
    const reply = await fetch(`https://discord.com/api/v10/invites/${code}?with_counts=true`, { signal: stop.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!reply.ok) return null;
    const body = await reply.json();
    const members = Math.round(Number(body?.approximate_member_count)), online = Math.round(Number(body?.approximate_presence_count));
    if (!Number.isFinite(members) || members < 1) return null;
    return { members, online: Number.isFinite(online) ? clamp(online, 0, members) : 0 };
  } catch { return null; } finally { clearTimeout(timer); }
}

/**
 * The line of numbers. Asked again every EVERY milliseconds, but only while the tab is showing; a tab that comes
 * back after longer asks at once. `onCounts(counts)` hears every answer. Returns { refresh, have }.
 */
function mountCounts({ onCounts }) {
  const line = $('[data-counts]'), slots = { members: $('[data-members]'), online: $('[data-online]') }, say = $('[data-counts-say]');
  let have = null, asked = -1e12, asking = null;
  function show(next) {
    for (const key of ['members', 'online']) slots[key].textContent = plain(next[key]);
    have = next;
    line.dataset.on = '';
    say.textContent = `${plain(next.members)} members, ${plain(next.online)} online now.`;
    onCounts?.(next);
  }
  function refresh() {
    if (asking) return asking;
    asked = Date.now();
    asking = ask().then((got) => { asking = null; if (got) show(got); return got; });
    return asking;
  }
  const due = () => { if (!document.hidden && Date.now() - asked >= EVERY - 1000) refresh(); };
  setInterval(due, EVERY);
  document.addEventListener('visibilitychange', due);
  due();
  return { refresh, have: () => have, since: () => Date.now() - asked };
}

// ---- the way in ----------------------------------------------------------------------------------------------------

/**
 * A Copy button that keeps its own words: `button` copies `text` and says "Copied" for a moment, `status` says what
 * happened, and without the Clipboard API `source` is selected and `status` says how to copy it by hand.
 */
function copies({ button, source, status, text, done }) {
  const words = button.textContent;
  let timer = 0;
  button.addEventListener('click', async () => {
    const result = await copyText(text, source);
    clearTimeout(timer);
    status.textContent = result.state === 'done' ? done : result.say;
    status.dataset.state = result.state;
    button.textContent = result.state === 'done' ? 'Copied' : words;
    if (result.state === 'done') timer = setTimeout(() => { button.textContent = words; status.textContent = ''; delete status.dataset.state; }, 2600);
  });
}

/** The invite and the address are the ones in js/config.js, and every Copy button copies and says so. */
function mountFacts() {
  for (const link of $$('[data-discord]')) link.href = DISCORD;
  for (const code of $$('[data-invite]')) code.textContent = DISCORD.replace(/^https?:\/\//, '');
  for (const code of $$('[data-address]')) code.textContent = ADDRESS;
  for (const button of $$('[data-copy-invite]')) {
    const scope = button.closest('.dc-words, .body');
    copies({ button, source: $('[data-invite]', scope) ?? $('[data-invite]'), status: $('[data-invite-status]', scope), text: DISCORD, done: 'Copied. Send it to a friend.' });
  }
  const copy = $('[data-copy-address]');
  if (copy) copies({ button: copy, source: $('[data-address]'), status: $('[data-address-status]'), text: ADDRESS, done: 'Copied. Paste it into Add Server.' });
}

// ---- inside: the list of places -------------------------------------------------------------------------------------

/**
 * The list of what is in the Discord, from data/discord.json. One row is open at a time; an open row says what the
 * place is for and types out its example exchange. If the data cannot be had, the list is simply not there.
 */
async function mountInside() {
  const list = $('[data-places]'), note = $('[data-places-note]'), section = list?.closest('section');
  if (!list) return;
  let data = null;
  try { const reply = await fetch('data/discord.json', { credentials: 'same-origin' }); data = reply.ok ? await reply.json() : null; } catch { data = null; }
  const places = (Array.isArray(data?.places) ? data.places : []).filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && typeof p.what === 'string');
  if (!places.length) { section.dataset.bare = ''; return; }

  let open = -1, chosen = false;
  const rows = places.map((place, i) => {
    const id = `place-${place.id}`, lines = (Array.isArray(place.chat) ? place.chat : []).filter((l) => l && typeof l.text === 'string');
    const button = el('button', { type: 'button', id: `${id}-name`, 'aria-expanded': 'false', 'aria-controls': id },
      el('i', { class: 'mark-box', 'aria-hidden': 'true' }), el('span', { class: 'name' }, place.name),
      place.soon ? el('span', { class: 'soon' }, 'Coming soon') : null, el('i', { class: 'turn', 'aria-hidden': 'true' }));
    const said = lines.map((line) => el('p', { class: `said ${line.from === 'you' ? 'you' : 'them'}` },
      el('span', { class: 'sr' }, `${line.from === 'you' ? 'You' : 'Reply'}: `), line.text));
    const talk = lines.length ? el('div', { class: 'talk', role: 'group', 'aria-label': 'An example, not a real conversation' }, el('p', { class: 'label', 'aria-hidden': 'true' }, 'Example'), said) : null;
    const li = el('li', { class: 'place', 'data-place': place.id, 'data-soon': place.soon ? true : false, 'data-reveal': true, style: `--i: ${i}` },
      el('h3', {}, button),
      el('div', { class: 'fold', id, role: 'region', 'aria-labelledby': `${id}-name` }, el('div', {}, el('div', { class: 'told' }, el('p', {}, place.what), talk))));
    return { li, button, lines };
  });
  list.append(...rows.map((row) => row.li));
  if (note && rows.some((row) => row.lines.length)) note.hidden = false;

  function choose(i, byHand = false) {
    if (byHand) chosen = true;
    open = i === open ? -1 : i;
    rows.forEach((row, at) => {
      const on = at === open;
      row.button.setAttribute('aria-expanded', String(on));
      if (on) row.li.dataset.open = ''; else delete row.li.dataset.open;
    });
  }
  rows.forEach((row, i) => row.button.addEventListener('click', () => choose(i, true)));
  mountReveals(list);
  // The first place opens by itself when the list is reached, unless one has been chosen by then.
  whenSeen(list, () => { if (!chosen && open < 0) choose(0); }, '0px 0px -18% 0px');
  section.dataset.listed = '';
}

// ---- the steps -------------------------------------------------------------------------------------------------------

/**
 * The three steps. Each has a tick that is remembered on this device; a line fills as they go; the last tick brings
 * up what comes next. Two of the steps are the How to join page's too (SHARED): their ticks are kept in that page's
 * store, so the two lists always agree. Nothing but those two is ever written there.
 */
function mountSteps() {
  const list = $('[data-steps]'), steps = $$(':scope > li', list ?? document.body), track = $('[data-progress]'), note = $('[data-progress-note]'), ready = $('[data-ready]', list?.closest('section') ?? document);
  if (!list || !steps.length) return;
  const total = steps.length, key = (step) => step.dataset.step;
  for (const node of $$('[data-count="steps"]')) node.textContent = word(total);
  const read = (name) => { try { const got = JSON.parse(localStorage.getItem(name) ?? '[]'); return new Set(Array.isArray(got) ? got : []); } catch { return new Set(); } };
  const write = (name, set) => { try { localStorage.setItem(name, JSON.stringify([...set])); } catch { /* private mode: it still works for this visit */ } };
  let mine = read(MINE), home = read(HOME);
  const isDone = (step) => (SHARED.has(key(step)) ? home : mine).has(key(step));

  function paint() {
    const n = steps.filter(isDone).length;
    for (const step of steps) {
      const on = isDone(step);
      step.classList.toggle('done', on);
      $('.tick', step).setAttribute('aria-pressed', String(on));
    }
    track.setAttribute('aria-valuenow', String(n)); track.setAttribute('aria-valuemax', String(total));
    track.style.setProperty('--p', (n / total).toFixed(4));
    note.textContent = n === 0 ? 'Tick each step off as you go.' : n === total ? `All ${word(total)} done.` : `${word(n, true)} of ${word(total)} done.`;
    list.closest('section').dataset.done = String(n);
    return n;
  }
  function arrive(fresh) {
    ready.hidden = false;
    if (!fresh) return;
    $('h3', ready).focus({ preventScroll: true });
    if (calm.matches) return;
    requestAnimationFrame(() => ready.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }
  for (const step of steps) {
    $('.tick', step).addEventListener('click', () => {
      const before = steps.filter(isDone).length, name = key(step);
      if (SHARED.has(name)) { home = read(HOME); if (home.has(name)) home.delete(name); else home.add(name); write(HOME, home); }
      else { if (mine.has(name)) mine.delete(name); else mine.add(name); write(MINE, mine); }
      const n = paint();
      if (n === total && before < total) arrive(true); else if (n < total) ready.hidden = true;
    });
  }
  // Ticked in another tab, or on the How to join page in one: this list follows.
  addEventListener('storage', (e) => {
    if (e.key !== MINE && e.key !== HOME && e.key !== null) return;
    mine = read(MINE); home = read(HOME);
    ready.hidden = paint() !== total;
  });
  if (paint() === total) arrive(false);
}

// ---- the page --------------------------------------------------------------------------------------------------------

mountFacts();
mountFrame($('[data-frame="logo"]'));
const pane = mountWindow($('[data-frame="window"]'));
let counts = null;
const system = mountRoster($('[data-system]'), {
  // Pressing the logo asks again who is there (not more often than AGAIN), and says the answer for a screen reader.
  onPress: async () => {
    const say = $('[data-system-say]');
    const got = counts.since() >= AGAIN ? await counts.refresh() : counts.have();
    if (say) { say.textContent = ''; say.textContent = got ? `${plain(got.members)} members, ${plain(got.online)} online now.` : 'Discord did not answer just now.'; }
  },
});
counts = mountCounts({ onCounts: (next) => system.setCounts(next) });
mountSteps();
mountReveals();
mountInside();

window.zcDiscord = { counts: () => counts.have(), refresh: () => counts.refresh(), system: () => system.state(), motion: () => pane.state() };
document.documentElement.dataset.discord = 'ready';
