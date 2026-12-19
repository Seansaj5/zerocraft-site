// The How to join page (join.html): one list of short steps to tick off, with a two-way switch over it, and a still
// title card at the end.
//
// THE TWO WAYS
//   "Without the modpack" and "With the modpack (Prism Launcher)". There is one list in the page: a step marked
//   data-way="plain" or data-way="pack" belongs to that way only, and a step with no mark belongs to both, so nothing is
//   written twice. The way shown is html[data-way]; join.html#modpack and #without ask for one, and the last one chosen
//   is remembered (zerocraft.way). Ticks are kept under zerocraft.join, which the Discord page shares for "address"
//   (js/discord.js). There is no whitelist step: anyone can join.
//
// WHAT IS A STAND-IN
//   The real modpack has not arrived yet. Everything about the pack is in data/modpack.json ({ ready, name, file, link,
//   format }) and nowhere else, and while "ready" is false the page says so plainly: the line under the switch, and the
//   "Coming soon" card where the download goes. When the pack exists, fill in that file and set "ready": true; the card
//   then shows its name and a Download button (a "file" of this site) and/or a Copy link button (a https "link"), and
//   nothing else on the page changes. tools/check.mjs says every run that the download is still a placeholder.
//   Nothing here names a mod, a loader, a file size or a memory figure for the pack: the 4096 MiB in the memory step is
//   only a place to start, for any pack.
//
// Links: join.html#step-<key> goes to a step; #step-1 to #step-6 are the old Modpack page's numbers and still work.
//
// window.zcJoin = { way(), choose(way), steps(), pack() } is for the tests and for taking pictures.
import { ADDRESS, DISCORD, VERSION } from './config.js';
import { mountCountdown } from './countdown.js';
import { mountJoinNote } from './join-note.js';
import { copyText, mountCopy, mountNav } from './nav.js';
import { mountSpace } from './space.js';
import { swap } from './speeding.js';

const SAVED = 'zerocraft.join';   // localStorage: the steps already ticked off
const WAY = 'zerocraft.way';      // localStorage: the way last chosen
const OLD_STEPS = { 1: 'prism', 2: 'prism', 3: 'add-pack', 4: 'memory', 5: 'memory', 6: 'address' };   // modpack.html#step-N
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
const $ = (selector, from = document) => from.querySelector(selector);
const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];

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
for (const node of $$('[data-join-note]')) mountJoinNote(node);

/** The commands in "your first five minutes" say what the Field guide says about them. */
fetch('data/commands.json').then((r) => (r.ok ? r.json() : [])).then((commands) => {
  for (const row of $$('[data-first] [data-cmd]')) {
    const command = commands.find((c) => c.cmd === row.dataset.cmd);
    if (command) $('span', row).textContent = command.what;
  }
}).catch(() => { /* the commands are still named */ });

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

/** The download card and the line under the switch: the stand-in as the page is written, or the pack when there is one. */
function showPack(pack) {
  root.dataset.packState = pack.ready ? 'ready' : 'soon';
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
    const button = el('button', { class: pack.file ? 'btn quiet' : 'btn', type: 'button' }, 'Copy link');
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
  if (lede) lede.textContent = `${pack.name} is ready. Add it in Prism Launcher with the steps below.`;
}

// ---- the steps and the switch ------------------------------------------------------------------------------------------

function mountSteps() {
  const list = $('[data-steps]'), all = $$(':scope > li', list), track = $('[data-progress]'), doneAt = $('[data-done]'), totalAt = $('[data-total]'), welcome = $('[data-welcome]');
  const toggle = $('[data-switch]'), key = (step) => step.dataset.step;
  const way = () => root.dataset.way;
  const shown = () => all.filter((step) => !step.dataset.way || step.dataset.way === way());
  const read = () => { try { const got = JSON.parse(localStorage.getItem(SAVED) ?? '[]'); return new Set(Array.isArray(got) ? got : []); } catch { return new Set(); } };
  const save = () => { try { localStorage.setItem(SAVED, JSON.stringify([...done])); } catch { /* private mode: it still works for this visit */ } };
  let done = read(), painted = false;
  // The two numbers slip over quickly when they change (js/speeding.js; not on the way in).
  const say = (node, n) => { if (painted) swap(node, String(n), { duration: 300, travel: 10, maxBlur: 4 }); else node.textContent = String(n); };

  function paint() {
    const steps = shown(), total = steps.length, n = steps.filter((step) => done.has(key(step))).length;
    for (const step of all) {
      const on = done.has(key(step));
      step.classList.toggle('done', on);
      $('.tick', step).setAttribute('aria-pressed', String(on));
    }
    track.setAttribute('aria-valuenow', String(n)); track.setAttribute('aria-valuemax', String(total));
    track.style.setProperty('--p', (n / total).toFixed(4));
    say(doneAt, n); say(totalAt, total);
    welcome.hidden = n !== total;
    list.closest('.join-grid').dataset.done = String(n);
    painted = true;
  }

  function paintSwitch() {
    for (const button of $$('[data-to]', toggle)) button.setAttribute('aria-pressed', String(button.dataset.to === way()));
    toggle.style.setProperty('--at', way() === 'pack' ? '1' : '0');
  }

  /** Shows one way. `from`: 'press' remembers it, puts it in the address and brings the steps in. */
  function choose(to, from) {
    if (to !== 'plain' && to !== 'pack') return;
    const changed = to !== way();
    root.dataset.way = to;
    paintSwitch(); paint();
    if (from !== 'press') return;
    try { localStorage.setItem(WAY, to); } catch { /* it still works for this visit */ }
    history.replaceState(history.state, '', to === 'pack' ? '#modpack' : '#without');
    if (!changed || calm.matches) return;
    list.classList.remove('arriving'); void list.offsetWidth; list.classList.add('arriving');
  }

  /** The step the address asks for, if it asks for one. */
  function asked() {
    const hash = decodeURIComponent(location.hash.slice(1));
    const old = hash.match(/^step-(\d+)$/);
    if (old) return all.find((step) => key(step) === OLD_STEPS[old[1]]) ?? null;
    return all.find((step) => step.id === hash) ?? null;
  }
  function follow() {
    const hash = location.hash, step = asked();
    if (hash === '#modpack') choose('pack'); else if (hash === '#without') choose('plain');
    else if (step?.dataset.way) choose(step.dataset.way);
    else if (step && /^#step-\d+$/.test(hash)) choose('pack');
    return step;
  }

  for (const button of $$('[data-to]', toggle)) button.addEventListener('click', () => choose(button.dataset.to, 'press'));
  for (const step of all) {
    const tick = $('.tick', step);
    tick.setAttribute('aria-label', `Done: ${$('h2', step).textContent.trim()}`);
    tick.addEventListener('click', () => {
      done = read().size ? read() : done;
      if (done.has(key(step))) done.delete(key(step)); else done.add(key(step));
      save(); paint();
    });
  }
  addEventListener('storage', (e) => {   // ticked in another tab
    if (e.key !== SAVED && e.key !== null) return;
    done = read(); paint();
  });

  const first = follow();
  paintSwitch(); paint();
  addEventListener('hashchange', () => follow()?.scrollIntoView({ block: 'start' }));
  // A step asked for by the address: go to it, and again once the fonts have changed the page's height.
  if (first) {
    let moved = false;
    for (const type of ['wheel', 'touchmove', 'keydown', 'pointerdown']) addEventListener(type, () => { moved = true; }, { once: true, passive: true });
    const go = () => { if (!moved) first.scrollIntoView({ block: 'start', behavior: 'instant' }); };
    go();
    document.fonts?.ready.then(go);
  }
  return { way, choose: (to) => choose(to, 'press'), done: () => shown().filter((step) => done.has(key(step))).map(key) };
}

// ---- the page ----------------------------------------------------------------------------------------------------------

const steps = mountSteps();
let pack = { ready: false };
window.zcJoin = { way: steps.way, choose: steps.choose, steps: () => steps.done(), pack: () => ({ ...pack }), sky };
// (Not awaited: the page is drawn at once, and the card is the stand-in until the pack's file has been read.)
readPack().then((got) => { pack = got; showPack(pack); }).finally(() => { root.dataset.join = 'ready'; });
