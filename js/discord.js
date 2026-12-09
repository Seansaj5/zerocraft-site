// The Discord page (discord.html): what the ZeroCraft Discord is for, who is in it right now, and the way in.
//
// THE TWO PICTURES, AND HOW TO CHANGE THEM
//   Both live in img/discord/ and are named in discord.html, each on one <img data-pic> with a comment above it:
//     the logo frame     img/discord/logo.jpg          (the square picture in the middle of the rings)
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
//     - if a file is missing the frame does not break: it stays, lit and empty, with a line saying a picture is on its way.
//   With reduced motion on, the window shows the still and plays the animation only when asked (its button, or a tap).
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
//   - the rings round the logo hold one light for every member (or one for every few, in a big server), and the
//     bright ones are online now; drag across them and they spin, and coast to a stop;
//   - press the logo and it asks again who is there: a ring of light rolls out and pushes the stars;
//   - the Join button is something heavy: while it is pointed at, held or in focus the stars lean in to it;
//   - both pictures answer the pointer or a finger with a light along their edge; the logo leans towards it;
//   - the window plays (Pause stops it); tap it while it plays and one of its stars gets out into the sky;
//   - a place in the list opens to say what it is for, and a short example exchange types itself out;
//   - the three steps tick off and are remembered on this device. "Get on the whitelist" and "Copy the address" are
//     steps of the home page's list too, so a tick here is a tick there, and the other way round.
//
// window.zcDiscord = { counts(), refresh(), system(), motion() } is for the tests and for taking pictures.
import { ADDRESS, DISCORD } from './config.js';
import { copyText, mountNav } from './nav.js';
import { mountReveals, whenSeen } from './reveal.js';
import { mountSpace } from './space.js';

const EVERY = 3 * 60 * 1000;   // how often the numbers are asked for again while the tab is showing
const PATIENCE = 5000;         // how long Discord is given to answer
const AGAIN = 20 * 1000;       // pressing the logo asks again, but not more often than this
const FAST = 620;              // the fastest the rings can be spun, in degrees a second
const MINE = 'zerocraft.discord', HOME = 'zerocraft.join';   // localStorage: this page's ticks, and the home page's
const SHARED = new Set(['whitelist', 'address']);            // the steps that are the home page's steps too
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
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
const sky = mountSpace($('.sky canvas'));

// ---- light that follows the pointer, or a finger ---------------------------------------------------------------------

/**
 * While the pointer or a finger is on `box`, writes where it is on `holder` (--px and --py, pixels from the box's top
 * left) and that it is there (--lit). With `lean`, also how far from the middle (--tx and --ty, -1 to 1) and the
 * class "leaning". At most once a frame, and a finger's light lingers a moment after it lifts.
 */
function follow(box, holder = box, { lean = false } = {}) {
  let at = null, frame = 0, timer = 0;
  const paint = () => {
    frame = 0;
    if (!at) return;
    const r = box.getBoundingClientRect(), x = at[0] - r.left, y = at[1] - r.top;
    holder.style.setProperty('--px', `${x.toFixed(1)}px`);
    holder.style.setProperty('--py', `${y.toFixed(1)}px`);
    holder.style.setProperty('--lit', '1');
    if (!lean || calm.matches) return;
    holder.style.setProperty('--tx', clamp((x / r.width) * 2 - 1, -1, 1).toFixed(3));
    holder.style.setProperty('--ty', clamp((y / r.height) * 2 - 1, -1, 1).toFixed(3));
    holder.classList.add('leaning');
  };
  const on = (e) => { clearTimeout(timer); at = [e.clientX, e.clientY]; if (!frame) frame = requestAnimationFrame(paint); };
  const off = (after = 0) => {
    clearTimeout(timer);
    const go = () => {
      at = null;
      holder.style.setProperty('--lit', '0');
      if (lean) { holder.style.setProperty('--tx', '0'); holder.style.setProperty('--ty', '0'); holder.classList.remove('leaning'); }
    };
    if (after) timer = setTimeout(go, after); else go();
  };
  box.addEventListener('pointermove', on);
  box.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') on(e); });
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') off(); });
  box.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') off(420); });
  box.addEventListener('pointercancel', () => off(420));
}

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
  img.after(el('span', { class: 'lit-on', 'aria-hidden': 'true' }));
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

/** The logo: it leans towards the pointer and carries its light. (Pressing it is the rings' business: mountSystem.) */
function mountLogo(frame) {
  mountFrame(frame);
  follow(frame, frame, { lean: true });
}

/**
 * The window. If it has an animation, it plays once the window has been seen (never by itself with reduced motion),
 * a button pauses and plays it, and a tap on the window plays it, or, while it is playing, lets a star out of it.
 */
function mountWindow(frame) {
  const { box, img, still, moving, state } = mountFrame(frame);
  const button = $('[data-motion]', frame), say = $('[data-window-say]', frame);
  follow(box, frame);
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
  /** One of the window's stars gets out: a shooting star leaves from where it was tapped, away from the middle. */
  function escape(x, y) {
    const r = box.getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
    const out = Math.hypot(dx, dy) > 24 ? Math.atan2(dy, dx) : -0.6 - Math.random() * 1.9;
    sky.shoot({ x, y, angle: out, speed: 380 + Math.random() * 120, life: 1.5 });
    sky.pulse(x, y, 0.32);
  }
  if (moving && button && whole()) {
    button.hidden = false;
    paint();
    img.addEventListener('error', settle);
    button.addEventListener('click', async () => {
      if (playing) pause(); else await play();
      if (say) say.textContent = playing ? 'The animation is playing.' : 'The animation is paused.';
    });
    box.addEventListener('click', (e) => {
      if (!whole()) return;
      if (!playing) play();
      else if (calm.matches) pause();
      else escape(e.clientX, e.clientY);
    });
    if (!calm.matches) whenSeen(frame, () => { play(); }, '160px 0px');
  }
  return { state: () => ({ playing, src: img.getAttribute('src') }) };
}

// ---- the rings: a light for every member -----------------------------------------------------------------------------

/**
 * The rings round the logo. setCounts({ members, online }) puts a light on them for every member, or one for every
 * few when there are more members than room, and lights the ones that are online. A press on the logo calls
 * `onPress` (and sends a ring of light out); a drag across the rings spins them.
 * Returns { setCounts, ping, state }.
 */
function mountSystem(system, { onPress }) {
  const spin = $('[data-spin]', system), rings = $$('[data-ring]', system), press = $('[data-ping]', system), legend = $('[data-legend]');
  // How many lights a ring has room for: more on the wider ones, so that they sit about as far apart on each.
  const room = rings.map((ring) => Math.round(parseFloat(ring.style.getPropertyValue('--r')) * 1.2));
  const space = room.reduce((a, b) => a + b, 0);
  let drawn = '', per = 1, dots = 0, lit = 0;

  /** The order the lights come on in: the same every time, so a light that was on stays on when the numbers change. */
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
    per = Math.max(1, Math.ceil(members / space));
    dots = Math.ceil(members / per);
    lit = online > 0 ? clamp(Math.round(online / per), 1, dots) : 0;
    // Shared out by the room each ring has; what is left over goes to the outer rings first.
    const share = room.map((r) => Math.floor((dots * r) / space));
    for (let i = rings.length - 1, left = dots - share.reduce((a, b) => a + b, 0); left > 0; i = (i - 1 + rings.length) % rings.length) { if (share[i] < room[i]) { share[i]++; left--; } }
    if (share.join() !== drawn) {
      drawn = share.join();
      rings.forEach((ring, at) => {
        const n = share[at], start = at * 47;
        ring.replaceChildren(...Array.from({ length: n }, (_, k) => el('i', { style: `--a: ${(start + (k / n) * 360).toFixed(2)}deg; --n: ${Math.round((k / n) * 130)}` })));
      });
    }
    const all = $$('[data-ring] i', system), on = new Set(order(all.length).slice(0, lit));
    all.forEach((dot, i) => dot.classList.toggle('on', on.has(i)));
    // (A frame later, so that lights drawn this moment arrive instead of simply being there.)
    requestAnimationFrame(() => requestAnimationFrame(() => { system.dataset.counted = ''; }));
    if (legend) {
      legend.textContent = per === 1 ? 'Each light is a member. The bright ones are online now.' : `Each light is ${plain(per)} members. The bright ones are online now.`;
      legend.dataset.on = '';
    }
  }

  /** A ring of light out from the logo, through the rings and into the sky. */
  function ping() {
    const r = press.getBoundingClientRect();
    sky.pulse(r.left + r.width / 2, r.top + r.height / 2, 0.85);
    system.classList.remove('pinged');
    void system.offsetWidth;
    system.classList.add('pinged');
  }

  // A drag across the rings turns them about the logo, and they coast to a stop. A press that was a drag is not a press.
  let angle = 0, speed = 0, drag = null, loop = 0, draggedAt = -1e9;
  const turn = () => { spin.style.rotate = `${angle.toFixed(2)}deg`; };
  function coast(now) {
    loop = 0;
    const dt = Math.min(0.05, (now - coast.last) / 1000);
    coast.last = now;
    angle += speed * dt;
    speed *= Math.exp(-dt * 2.1);
    turn();
    if (Math.abs(speed) > 5) loop = requestAnimationFrame(coast); else speed = 0;
  }
  system.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    cancelAnimationFrame(loop); loop = 0; speed = 0;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0, on: false };
  });
  system.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const b = system.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    const rx = drag.x - cx, ry = drag.y - cy, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.far += Math.hypot(dx, dy);
    if (!drag.on && drag.far > 8) { drag.on = true; system.classList.add('spinning'); try { system.setPointerCapture(e.pointerId); } catch { /* the pointer has gone */ } }
    if (drag.on) {
      // How far round the logo that was: near the middle a small move would be a wild turn, so the middle counts as further out.
      const reach = Math.max(rx * rx + ry * ry, (b.width * 0.3) ** 2);
      const turned = ((rx * dy - ry * dx) / reach) * (180 / Math.PI), dt = Math.max(1, e.timeStamp - drag.t) / 1000;
      angle += turned;
      speed = clamp(speed * 0.6 + (turned / dt) * 0.4, -FAST, FAST);
      turn();
    }
    drag.x = e.clientX; drag.y = e.clientY; drag.t = e.timeStamp;
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.on) {
      draggedAt = performance.now();
      system.classList.remove('spinning');
      if (e.timeStamp - drag.t > 90) speed = 0;   // it was held still before it was let go
      if (!calm.matches && Math.abs(speed) > 5) { coast.last = performance.now(); loop = requestAnimationFrame(coast); } else speed = 0;
    }
    drag = null;
  };
  system.addEventListener('pointerup', drop);
  system.addEventListener('pointercancel', drop);
  press.addEventListener('click', () => {
    if (performance.now() - draggedAt < 350) return;
    ping();
    onPress?.();
  });
  return { setCounts, ping, state: () => ({ dots, lit, per, angle, speed }) };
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
 * The line of numbers. They count up the first time, and from the old number to the new one after that. Asked again
 * every EVERY milliseconds, but only while the tab is showing; a tab that comes back after longer asks at once.
 * `onCounts(counts)` hears every answer. Returns { refresh, have }.
 */
function mountCounts({ onCounts }) {
  const line = $('[data-counts]'), slots = { members: $('[data-members]'), online: $('[data-online]') }, say = $('[data-counts-say]');
  let have = null, asked = -1e12, asking = null, roll = 0;
  const shown = { members: 0, online: 0 };
  function show(next) {
    cancelAnimationFrame(roll);
    const from = { ...shown }, first = have === null, t0 = performance.now(), ms = first ? 1500 : 900;
    const write = (p) => {
      for (const key of ['members', 'online']) { shown[key] = Math.round(from[key] + (next[key] - from[key]) * p); slots[key].textContent = plain(shown[key]); }
    };
    const step = (now) => {
      const p = clamp((now - t0) / ms, 0, 1);
      write(1 - (1 - p) ** 3);
      if (p < 1) roll = requestAnimationFrame(step);
    };
    if (calm.matches || document.hidden) write(1); else roll = requestAnimationFrame(step);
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
 * The Join button is something heavy. While it is pointed at, held or in keyboard focus the stars lean in to it
 * (the sky's well, gathering), and the button's own halo comes up with them (--pull). A press sends a ring of light out.
 */
function mountPull(button) {
  let want = 0, now = 0, frame = 0;
  const holds = new Set();
  const aim = () => {
    const r = button.getBoundingClientRect();
    if (now === 0) sky.well(0, 0, 1, 0); else sky.well(r.left + r.width / 2, r.top + r.height / 2, 190, -0.5 * now);
  };
  const step = () => {
    frame = 0;
    now += (want - now) * 0.11;
    if (Math.abs(want - now) < 0.005) now = want;
    button.style.setProperty('--pull', now.toFixed(3));
    aim();
    if (now !== want) frame = requestAnimationFrame(step);
  };
  const set = (why, on) => {
    if (on) holds.add(why); else holds.delete(why);
    want = holds.size ? 1 : 0;
    if (calm.matches) { now = want; button.style.setProperty('--pull', String(now)); return; }
    if (!frame && now !== want) frame = requestAnimationFrame(step);
  };
  const letGo = () => { for (const why of [...holds]) set(why, false); };
  button.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') set('over', true); });
  button.addEventListener('pointerleave', () => { set('over', false); set('held', false); });
  button.addEventListener('pointerdown', () => set('held', true));
  button.addEventListener('pointerup', () => set('held', false));
  button.addEventListener('pointercancel', () => set('held', false));
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) set('focus', true); });
  button.addEventListener('blur', () => set('focus', false));
  button.addEventListener('click', () => {
    const r = button.getBoundingClientRect();
    sky.pulse(r.left + r.width / 2, r.top + r.height / 2, 0.9);
  });
  // The well stays on the button while the page moves under it, and lets go when the page is left.
  addEventListener('scroll', () => { if (now > 0 && !frame) frame = requestAnimationFrame(step); }, { passive: true });
  addEventListener('blur', letGo);
  addEventListener('pagehide', letGo);
  document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
}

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

  let open = -1, run = 0, chosen = false;
  const rows = places.map((place, i) => {
    const id = `place-${place.id}`, lines = (Array.isArray(place.chat) ? place.chat : []).filter((l) => l && typeof l.text === 'string');
    const button = el('button', { type: 'button', id: `${id}-name`, 'aria-expanded': 'false', 'aria-controls': id },
      el('i', { class: 'mark-ring', 'aria-hidden': 'true' }), el('span', { class: 'name' }, place.name),
      place.soon ? el('span', { class: 'soon' }, 'Coming soon') : null, el('i', { class: 'turn', 'aria-hidden': 'true' }));
    // Each line is there in full for a screen reader; what the eye sees is typed into the span beside it.
    const said = lines.map((line) => el('p', { class: `said ${line.from === 'you' ? 'you' : 'them'}`, hidden: true },
      el('span', { class: 'sr' }, `${line.from === 'you' ? 'You' : 'Reply'}: ${line.text}`), el('span', { 'aria-hidden': 'true', 'data-typed': '' })));
    const talk = lines.length ? el('div', { class: 'talk', role: 'group', 'aria-label': 'An example, not a real conversation' }, el('p', { class: 'label', 'aria-hidden': 'true' }, 'Example'), said) : null;
    const li = el('li', { class: 'place', 'data-place': place.id, 'data-soon': place.soon ? true : false, 'data-reveal': true, style: `--i: ${i}` },
      el('h3', {}, button),
      el('div', { class: 'fold', id, role: 'region', 'aria-labelledby': `${id}-name` }, el('div', {}, el('div', { class: 'told' }, el('p', {}, place.what), talk))));
    follow(li);
    return { li, button, lines, said };
  });
  list.append(...rows.map((row) => row.li));
  if (note && rows.some((row) => row.lines.length)) note.hidden = false;

  /** Types a row's exchange out: your lines a letter at a time, the answers after three dots. All at once with reduced motion. */
  async function type(row) {
    const mine = ++run, going = () => mine === run;
    for (const p of row.said) { p.hidden = true; p.classList.remove('arriving'); $('[data-typed]', p).replaceChildren(); }
    if (calm.matches) { row.said.forEach((p, i) => { p.hidden = false; $('[data-typed]', p).textContent = row.lines[i].text; }); return; }
    await sleep(420);
    for (const [i, p] of row.said.entries()) {
      if (!going()) return;
      const line = row.lines[i], typed = $('[data-typed]', p);
      p.hidden = false; p.classList.add('arriving');
      if (line.from === 'you') {
        const caret = el('i', { class: 'caret' });
        typed.replaceChildren('', caret);
        for (const letter of line.text) {
          if (!going()) return;
          caret.before(letter);
          await sleep(letter === ' ' ? 34 : 22 + Math.random() * 30);
        }
        await sleep(360);
        caret.remove();
      } else {
        typed.replaceChildren(el('span', { class: 'dots' }, el('i'), el('i'), el('i')));
        await sleep(950);
        if (!going()) return;
        typed.textContent = line.text;
      }
      await sleep(420);
    }
  }
  function choose(i, byHand = false) {
    if (byHand) chosen = true;
    open = i === open ? -1 : i;
    run++;
    rows.forEach((row, at) => {
      const on = at === open;
      row.button.setAttribute('aria-expanded', String(on));
      if (on) row.li.dataset.open = ''; else delete row.li.dataset.open;
    });
    if (open >= 0) type(rows[open]);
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
 * up what comes next. Two of the steps are the home page's too (SHARED): their ticks are kept in the home page's own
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
  let rush = 0;
  function arrive(fresh) {
    ready.hidden = false;
    if (!fresh) return;
    $('h3', ready).focus({ preventScroll: true });
    if (calm.matches) return;
    ready.classList.remove('arriving'); void ready.offsetWidth; ready.classList.add('arriving');
    // The stars gather on the words, then let go; two shooting stars cross, one of them gold.
    requestAnimationFrame(() => {
      ready.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const t0 = performance.now();
      cancelAnimationFrame(rush);
      const step = (now) => {
        const t = (now - t0) / 1000, box = $('h3', ready).getBoundingClientRect();
        const pull = t < 0.8 ? 1 - (1 - t / 0.8) ** 3 : Math.max(0, 1 - (t - 0.8) / 1.5) ** 2;
        sky.well(box.left + box.width / 2, box.top + box.height / 2, Math.min(innerWidth, innerHeight) * 0.4, -0.78 * pull);
        if (t < 2.3) rush = requestAnimationFrame(step); else sky.well(0, 0, 1, 0);
      };
      rush = requestAnimationFrame(step);
      sky.shoot({ gold: true });
      setTimeout(() => sky.shoot(), 520);
    });
  }
  for (const step of steps) {
    $('.tick', step).addEventListener('click', () => {
      const before = steps.filter(isDone).length, name = key(step);
      if (SHARED.has(name)) { home = read(HOME); if (home.has(name)) home.delete(name); else home.add(name); write(HOME, home); }
      else { if (mine.has(name)) mine.delete(name); else mine.add(name); write(MINE, mine); }
      const n = paint();
      if (n === total && before < total) arrive(true); else if (n < total) { ready.hidden = true; ready.classList.remove('arriving'); }
    });
  }
  // Ticked in another tab, or on the home page in one: this list follows.
  addEventListener('storage', (e) => {
    if (e.key !== MINE && e.key !== HOME && e.key !== null) return;
    mine = read(MINE); home = read(HOME);
    ready.hidden = paint() !== total;
  });
  if (paint() === total) arrive(false);
}

// ---- the page --------------------------------------------------------------------------------------------------------

mountFacts();
mountLogo($('[data-frame="logo"]'));
const pane = mountWindow($('[data-frame="window"]'));
let counts = null;
const system = mountSystem($('[data-system]'), {
  // Pressing the logo asks again who is there (not more often than AGAIN), and says the answer for a screen reader.
  onPress: async () => {
    const say = $('[data-system-say]');
    const got = counts.since() >= AGAIN ? await counts.refresh() : counts.have();
    if (say) { say.textContent = ''; say.textContent = got ? `${plain(got.members)} members, ${plain(got.online)} online now.` : 'Discord did not answer just now.'; }
  },
});
counts = mountCounts({ onCounts: (next) => system.setCounts(next) });
mountPull($('[data-join]'));
mountSteps();
mountReveals();
mountInside();

window.zcDiscord = { counts: () => counts.have(), refresh: () => counts.refresh(), system: () => system.state(), motion: () => pane.state() };
document.documentElement.dataset.discord = 'ready';
