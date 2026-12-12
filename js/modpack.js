// The Modpack page (modpack.html): how to join with the modpack, six steps in Prism Launcher, and a title card at the end.
//
// WHAT IS A STAND-IN
//   The real modpack has not arrived yet. Everything about the pack is in data/modpack.json ({ ready, name, file, link,
//   format }) and nowhere else, and while "ready" is false the page says so plainly: the lede says the pack is not ready,
//   and the card in step 3 where the download goes says "Coming soon". The six steps are Prism Launcher's own and are the
//   same for any pack. When the pack exists, fill in that file and set "ready": true; the card then shows its name and a
//   Download button (a "file" of this site) and/or a Copy link button (a https "link"), and nothing else on the page
//   changes. tools/check.mjs says every run that the download is still a placeholder.
//   Nothing here names a mod, a loader, a file size or a memory figure for the pack: the 4096 MiB in step 4 is only a
//   place to start, for any pack.
//
// WHAT THERE IS TO PLAY WITH
//   - the six steps tick off (remembered on this device, under zerocraft.modpack), a line fills as they go, and the
//     round numbers under the title light up with them. Every step can be linked to: modpack.html#step-3;
//   - the address in step 6 copies, and the time left until the server opens is the home page's countdown;
//   - the finale: the ZeroCraft wordmark, lit with purple light, plays once the first time it is more than half on
//     screen (about seven seconds), and again when it is tapped or "Watch again" is pressed. It rests while off screen.
//     With reduced motion it is the finished card, still, and nothing plays. (The light itself is css/modpack.css.)
//
// window.zcModpack = { pack(), steps(), finale() } is for the tests and for taking pictures.
import { ADDRESS, DISCORD, VERSION } from './config.js';
import { mountCountdown } from './countdown.js';
import { copyText, mountCopy, mountNav } from './nav.js';
import { mountReveals } from './reveal.js';
import { mountSpace } from './space.js';

const SAVED = 'zerocraft.modpack';   // localStorage: this page's steps already ticked off
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n, cap = false) => (cap ? WORDS[n][0].toUpperCase() + WORDS[n].slice(1) : WORDS[n]);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value);
  node.append(...kids.flat().filter((kid) => kid !== null && kid !== false && kid !== undefined));
  return node;
}

mountNav();
const sky = mountSpace($('.sky canvas'));

// ---- the facts the page shares ---------------------------------------------------------------------------------------

for (const link of $$('[data-discord]')) link.href = DISCORD;
for (const node of $$('[data-version]')) node.textContent = VERSION;
for (const node of $$('[data-address]')) node.textContent = ADDRESS;
{
  const copy = $('[data-copy-address]');
  if (copy) mountCopy({ button: copy, source: $('[data-address]', copy.parentElement), status: $('[data-address-status]'), text: ADDRESS, done: 'Copied. Paste it into Add Server.' });
}
for (const node of $$('[data-countdown]')) mountCountdown(node);

// ---- the pack ----------------------------------------------------------------------------------------------------------

/**
 * Reads data/modpack.json: { ready, name, file, link, format }. Anything that is not a pack that is ready, with a name
 * and somewhere to get it from, is the stand-in: the page never half-shows a pack.
 */
async function readPack() {
  const none = { ready: false, name: null, file: null, link: null, format: null };
  try {
    const response = await fetch('data/modpack.json', { cache: 'no-cache' });
    if (!response.ok) return none;
    const data = await response.json(), text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    const pack = { ready: data?.ready === true, name: text(data?.name), file: text(data?.file), link: text(data?.link), format: text(data?.format) };
    if (pack.link && !/^https:\/\//.test(pack.link)) pack.link = null;
    if (pack.file && (/^[a-z]+:|^\/|\.\./i.test(pack.file))) pack.file = null;
    return pack.ready && pack.name && (pack.link || pack.file) ? pack : none;
  } catch { return none; }
}

/** The card in step 3 and the line at the top: the stand-in as the page is written, or the pack when there is one. */
function showPack(pack) {
  document.documentElement.dataset.packState = pack.ready ? 'ready' : 'soon';
  const card = $('[data-pack]');
  if (!card || !pack.ready) return;
  card.dataset.state = 'ready';
  card.textContent = '';
  const actions = el('div', { class: 'pack-actions' });
  if (pack.file) actions.append(el('a', { class: 'btn', href: pack.file, download: true }, 'Download', el('span', { class: 'sr' }, ` ${pack.name}`)));
  card.append(el('p', { class: 'soon' }, 'The pack'), el('p', { class: 'pack-name' }, pack.name));
  if (pack.format) card.append(el('p', { class: 'pack-format' }, `Format: ${pack.format}`));
  if (pack.link) {
    const text = el('code', { class: 'pack-link' }, pack.link), status = el('p', { class: 'copy-note', role: 'status' });
    const button = el('button', { class: pack.file ? 'text-copy' : 'btn', type: 'button' }, 'Copy link');
    let timer = 0;
    button.addEventListener('click', async () => {
      const result = await copyText(pack.link, text);
      clearTimeout(timer);
      status.textContent = result.state === 'done' ? 'Copied. Paste it into Import.' : result.say;
      button.textContent = result.state === 'done' ? 'Copied' : 'Copy link';
      if (result.state === 'done') timer = setTimeout(() => { button.textContent = 'Copy link'; status.textContent = ''; }, 2600);
    });
    actions.append(button);
    card.append(actions, text, status);
  } else card.append(actions);
  const lede = $('[data-lede]');
  if (lede) lede.textContent = `${pack.name} is ready. Follow the six steps in Prism Launcher and you are in.`;
}

// ---- the steps ---------------------------------------------------------------------------------------------------------

/** The six steps. Each has a tick that is remembered on this device; a line fills as they go; the numbers under the title light up. */
function mountSteps() {
  const list = $('[data-steps]'), steps = $$(':scope > li', list ?? document.body), track = $('[data-progress]'), note = $('[data-progress-note]');
  if (!list || !steps.length) return { done: () => [] };
  const chips = $$('.jump a'), total = steps.length, key = (step) => step.dataset.step;
  let done = new Set();
  try { const got = JSON.parse(localStorage.getItem(SAVED) ?? '[]'); if (Array.isArray(got)) done = new Set(got); } catch { /* private mode, or nothing saved: start clean */ }
  const save = () => { try { localStorage.setItem(SAVED, JSON.stringify([...done])); } catch { /* it still works for this visit */ } };

  function paint() {
    const n = steps.filter((step) => done.has(key(step))).length;
    steps.forEach((step, i) => {
      const on = done.has(key(step));
      step.classList.toggle('done', on);
      $('.tick', step).setAttribute('aria-pressed', String(on));
      chips[i]?.classList.toggle('done', on);
    });
    track.setAttribute('aria-valuenow', String(n)); track.setAttribute('aria-valuemax', String(total));
    track.style.setProperty('--p', (n / total).toFixed(4));
    note.textContent = n === 0 ? 'Tick each step off as you go.' : n === total ? `All ${word(total)} done. Scroll on for the end.` : `${word(n, true)} of ${word(total)} done.`;
    list.closest('section').dataset.done = String(n);
    return n;
  }
  for (const step of steps) {
    $('.tick', step).addEventListener('click', () => {
      if (done.has(key(step))) done.delete(key(step)); else done.add(key(step));
      save(); paint();
    });
  }
  addEventListener('storage', (e) => {   // ticked in another tab
    if (e.key !== SAVED && e.key !== null) return;
    try { done = new Set(JSON.parse(localStorage.getItem(SAVED) ?? '[]')); } catch { done = new Set(); }
    paint();
  });
  paint();
  return { done: () => steps.filter((step) => done.has(key(step))).map(key) };
}

/** Arriving on modpack.html#step-3: the fonts and the pack card change the page's height after the browser has scrolled, so go there again once they have. */
function holdHash() {
  const at = () => (/^#step-[1-6]$/.test(location.hash) ? $(location.hash) : null);
  if (!at()) return;
  let moved = false;
  const stop = () => { moved = true; };
  for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, stop, { once: true, passive: true });
  document.fonts?.ready.then(() => { if (!moved) at()?.scrollIntoView({ block: 'start', behavior: 'instant' }); });
}

// ---- the finale --------------------------------------------------------------------------------------------------------

/**
 * The title card. Armed (dark, the letters faint) until it is more than half on screen, then it plays once, about seven
 * seconds; tapping it or "Watch again" plays it again. It rests while off screen (css/modpack.css pauses it unless the
 * card has [data-onscreen]). With reduced motion it is never armed: the finished card, still.
 * data-state is "idle" (waiting), "playing", "done" or "still".
 */
function mountFinale() {
  const card = $('[data-finale]');
  if (!card) return { state: () => null };
  const PLAY = 8100;   // the whole card, from the first light to the last line (the last of it ends at 7.9 s), plus a breath
  let timer = 0, played = false, watching = null, onScreen = false;

  function arm() {
    if (calm.matches) { card.classList.remove('armed', 'play'); card.classList.add('still'); card.dataset.state = 'still'; return; }
    card.classList.remove('still'); card.classList.add('armed');
    card.dataset.state = played ? 'done' : 'idle';
    watch();
  }
  function play() {
    if (calm.matches) return;
    clearTimeout(timer);
    card.classList.remove('play'); void card.offsetWidth;
    card.classList.add('play');
    card.dataset.state = 'playing'; played = true;
    timer = setTimeout(() => { card.dataset.state = 'done'; }, PLAY);
  }
  function watch() {
    if (watching || !('IntersectionObserver' in window)) { if (!('IntersectionObserver' in window)) { onScreen = true; card.toggleAttribute('data-onscreen', true); if (!played) play(); } return; }
    // More than half of the card (or of the screen, if the card is taller than it) in view starts it; any of it in view lets it run.
    watching = new IntersectionObserver((entries) => {
      for (const e of entries) {
        onScreen = e.isIntersecting;
        card.toggleAttribute('data-onscreen', onScreen);
        const room = Math.min(e.boundingClientRect.height, innerHeight);
        if (onScreen && !played && e.intersectionRect.height >= room * 0.55) play();
      }
    }, { threshold: [0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1] });
    watching.observe(card);
  }
  card.addEventListener('click', (event) => {
    if (calm.matches || event.target.closest('a, [data-address]')) return;
    play();
  });
  calm.addEventListener('change', arm);
  arm();
  return { state: () => card.dataset.state, play };
}

// ---- the page ----------------------------------------------------------------------------------------------------------

const steps = mountSteps();
const finale = mountFinale();
mountReveals();
holdHash();
let pack = { ready: false };
window.zcModpack = { pack: () => ({ ...pack }), steps: () => steps.done(), finale: () => finale.state(), play: () => finale.play?.(), sky };
// (Not awaited: the page is drawn at once, and the card in step 3 is the stand-in until the pack's file has been read.)
readPack().then((got) => { pack = got; showPack(pack); }).finally(() => { document.documentElement.dataset.modpack = 'ready'; });
