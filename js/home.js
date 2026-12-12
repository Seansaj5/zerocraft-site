// The home page: starts the shared shell, then draws the sections from data/*.json and makes them answer the player.
// Nothing about a relic, crystal, boss or place is written in the HTML: change the data and the page follows,
// counts and all ("Ten relics" is the length of data/relics.json).
//
// What answers a tap, a drag or a key, section by section:
//   arrival   the wordmark: a tap decides, a hold collapses it (js/hero.js); the planet's sunrise is dragged along the rim
//             (js/planet.js); the countdown's orbit spins (js/orbit.js); shooting stars can be caught and a
//             constellation traced (js/sky-fx.js)
//   new       what changed lately: choose one and it opens beside the list (under it on a phone), with a link to where it
//             lives; the ones not looked at yet are lit, and looking is remembered (localStorage)
//   relics    a reel of the showcased relics: swipe, drag, arrow keys, arrows, or their names; each opens its Codex entry
//   crystals  choose a crystal or a tier; the readout links to its Codex entry
//   bosses    what each one is keeping stays sealed until you ask (one has no relic yet, and says so)
//   places    the build views drift, lean under the pointer and answer a press; the Ski Resort's is its trail map,
//             which opens (js/ski-map.js)
//   server    the numbers count up the first time they are seen
//   join      tick the six steps off (remembered), a line fills, and the last tick is a welcome
//   a folding phone gets its own two layouts and an unfold (js/fold.js)
import { ADDRESS, DISCORD, VERSION } from './config.js';
import { mountCountdown } from './countdown.js';
import { mountFold } from './fold.js';
import { mountHero } from './hero.js';
import { mountInside } from './inside.js';
import { mountNav } from './nav.js';
import { mountOrbit } from './orbit.js';
import { mountPlanet } from './planet.js';
import { mountReveals, whenSeen } from './reveal.js';
import { mountSkyFx } from './sky-fx.js';
import { mountSpace } from './space.js';
import { mountStream } from './stream.js';

// Which relics get the big treatment, in order, and the one move each is shown with (by name, from the data).
// A relic that is not in the data is skipped; a move that is not there falls back to the relic's first.
const SHOWCASE = [
  { id: 'timeless-dagger', move: 'Too Slow', behind: 'img/cut/timeless-clock.png' },
  { id: 'krampus-chain', move: 'Chain Drag' },
  { id: 'yeti-hammer', move: 'Roaring Jump' },
  { id: 'stormbell', move: 'Gravity Drop' },
];
const SHOWCASE_TIERS = ['mythic', 'santa'];
const TIER = { common: 'Common', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', mythic: 'Mythic', santa: 'Santa' };
const OBTAIN = { boss: 'Won from a boss', 'rare-drop': 'A rare drop', recipe: 'Forged from crystals', shop: 'In the shop, once a day', present: 'Found in a present', chosen: 'It chooses you' };
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const SAVED = 'zerocraft.join';   // localStorage: the join steps already ticked off
const NEWS_SEEN = 'zerocraft.news';   // localStorage: the ids of the news items this visitor has already looked at

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const codex = (id) => `codex.html#${id}`;
const inner = () => document.documentElement.dataset.duo === 'inner';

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
/**
 * A piece of art with its rim light: the cut-out, and behind it the small soft picture of its light.
 * Room is reserved from the picture's known size, so nothing jumps when it loads.
 * With `model` (a relic id) the cut-out sits alone in a [data-model] box: js/model-viewer.js, when it is there,
 * turns that box into the real thing you can spin, and the picture stays as what you see until it has.
 */
function lit(src, alt, { pixel = false, eager = false, cls = '', model = null } = {}) {
  const meta = ART[src];
  const box = el('span', { class: `lit ${cls}`.trim(), style: meta ? `--ar: ${(meta.w / meta.h).toFixed(4)}; --mx: ${meta.mx}; --my: ${meta.my}` : null });
  const load = eager ? 'eager' : 'lazy';
  if (meta?.halo) box.append(el('img', { class: 'halo', src: meta.halo, alt: '', loading: load, decoding: 'async' }));
  const cut = el('img', { class: pixel ? 'cut pixel' : 'cut', src, alt, width: meta?.w, height: meta?.h, loading: load, decoding: 'async' });
  box.append(model ? el('span', { class: 'model', 'data-model': model }, cut) : cut);
  return box;
}

const word = (n, capital = false) => { const w = WORDS[n] ?? String(n); return capital ? w[0].toUpperCase() + w.slice(1) : w; };
const reveal = (i = 0) => ({ 'data-reveal': true, style: `--i: ${i}` });

// Everything with a Codex entry, by name: wherever one is named on the page, the name is a link to it.
let THINGS = new Map();
/** `text` as nodes, with every relic and crystal named in it turned into a link to its Codex entry. */
function linked(text) {
  const names = [...THINGS.keys()].filter((name) => text.includes(name)).sort((a, b) => b.length - a.length);
  if (!names.length) return [text];
  const out = [];
  let rest = text;
  while (rest) {
    let first = -1, hit = null;
    for (const name of names) { const at = rest.indexOf(name); if (at >= 0 && (first < 0 || at < first)) { first = at; hit = name; } }
    if (!hit) { out.push(rest); break; }
    if (first) out.push(rest.slice(0, first));
    out.push(el('a', { class: 'named', href: codex(THINGS.get(hit).id) }, hit));
    rest = rest.slice(first + hit.length);
  }
  return out;
}

// ---- the shell ----
// On a desk, ?duo=inner (and friends) turns this window into a stand for a phone-sized copy of the page: nothing
// else starts here. On a phone, or inside that stand, the page is the page.
const stand = document.documentElement.hasAttribute('data-duo-stage');
if (!stand) mountNav();
// (The stand has no sky of its own: the same handles, doing nothing.)
const QUIET = { stop() {}, well() {}, zoom() {}, pulse() {}, shoot: () => 0, meteors: () => [], take: () => null, skip() {}, peek: () => ({ clock: 0, running: false, stars: 0, meteors: 0, well: 0, lens: 0, warp: 0, nebula: 0 }) };
const sky = stand ? QUIET : mountSpace($('.sky canvas'));
const fold = mountFold({ sky });
if (!stand) {
  for (const timer of $$('[data-countdown]')) mountCountdown(timer);
  // In this order: a press goes to a shooting star first, then the planet, then the wordmark.
  mountSkyFx({ sky, section: $('.arrival') });
  // The stream of letters behind the name; a device that cannot run it gets the planet, as before.
  mountArrival(mountFrontStream($('.arrival')) ? null : mountPlanet($('.arrival')));
  mountHero($('.arrival'), { sky });
  mountOrbit($('.opens'), { sky });
  mountConfig();
  mountCopy();

  // ---- the data ----
  const load = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
  try {
    // (The news is an extra: without it the page is whole, and the section steps aside.)
    const [relics, crystals, bosses, places, commands, server, art, news] = await Promise.all([
      ...['data/relics.json', 'data/crystals.json', 'data/bosses.json', 'data/places.json', 'data/commands.json', 'data/server.json', 'img/art.json'].map(load),
      load('data/news.json').catch(() => [])]);
    ART = art;
    THINGS = new Map([...relics.map((r) => [r.name, { ...r, kind: 'relic' }]), ...crystals.map((c) => [c.name, { ...c, kind: 'crystal' }])]);
    drawNews(news);
    drawRelics(relics);
    drawCrystals(crystals);
    drawBosses(bosses);
    drawPlaces(places);
    drawServer(server);
    drawFirst(commands);
    drawCounts({
      relics: relics.length, crystals: crystals.length, bosses: bosses.length, places: places.length,
      hidden: places.filter((p) => p.hidden).length, tiers: new Set(crystals.map((c) => c.tier)).size, steps: $$('.steps > li').length,
    });
    $('main').dataset.ready = '1';
  } catch (error) {
    // Say so on the page, where the missing parts would have been. The join steps do not need the data and still work.
    $('#new')?.remove();
    for (const hole of $$('[data-reel], [data-crystals], [data-bosses], [data-places], [data-server]')) {
      hole.replaceChildren(el(hole.tagName === 'UL' ? 'li' : 'p', { class: 'failed' }, 'This part did not load. Refresh the page to try again.'));
    }
    for (const extra of $$('.reel-nav')) extra.remove();
    $('main').dataset.ready = 'error';
    console.error(error);
  }
  mountJoin();
  mountStatement();
  mountReveals();
  fold.settle();
  // The sections grew after the page loaded: if the address asked for one (index.html#join), go to it now.
  // (index.html#place/<id> is a place's card: see drawPlaces.)
  if (location.hash.length > 1 && !goToPlace()) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
}

/**
 * The front page's backdrop (js/stream.js): streams of letters that run out from behind the name, lit in the brand's
 * violet and pink. It takes the planet's place. The centre of it is kept on the name, wherever the layout puts that; on
 * a tall screen the stream stands upright. index.html?plain leaves it off (the look a device without WebGL2 gets).
 */
function mountFrontStream(section) {
  const name = section && $('[data-wordmark]', section);
  if (!name || new URLSearchParams(location.search).has('plain')) return null;
  const aim = () => {
    let top = 0;
    for (let node = name; node && node !== section; node = node.offsetParent) top += node.offsetTop;
    const off = 2 * (top + name.offsetHeight / 2) / section.clientHeight - 1;
    // (Upright, the bright line down the middle would run through every line of text: it and its flare are turned down.)
    return section.clientWidth / section.clientHeight < 0.85 ? { originX: off, originY: 0, beam: 0.3, flare: 0.45 } : { originX: 0, originY: off, beam: 1, flare: 1 };
  };
  section.classList.add('has-stream');   // (first, so the name is measured where it will be)
  const stream = mountStream(section, { backgroundColor: '#020106', clear: true, ...aim() });
  if (!stream) { section.classList.remove('has-stream'); return null; }
  new ResizeObserver(() => stream.set(aim())).observe(name);
  addEventListener('resize', () => stream.set(aim()), { passive: true });
  return stream;
}

// ---- sections ----

/** `text` as nodes: every /command in it set as a command, and every relic and crystal named in it a link to its entry. */
function commanded(text) {
  return linked(text).flatMap((piece) => (typeof piece === 'string'
    ? piece.split(/(\/[a-z]+(?: on\b)?)/).map((part, i) => (i % 2 ? el('b', { class: 'cmd' }, part) : part)).filter(Boolean)
    : [piece]));
}

/**
 * New on ZeroCraft: a list of what changed lately, one of them open. On a wide window or the open screen of a
 * folding phone the open one's detail is a pane beside the list; on a phone it unfolds under its own line.
 * Choose with a tap, a click, the arrow keys, or (with a mouse, beside the list) by moving over one.
 *
 * An item this visitor has not looked at yet is lit. Looking is: choosing it, following its link, or having it open
 * on screen for a moment. That is kept on this device (localStorage), so the next visit lights only what came since.
 *
 * The pictures of the ones that are shut are not asked for until the list is nearly on screen.
 */
function drawNews(news) {
  const section = $('#new'), box = $('[data-news]'), list = $('[data-news-list]'), count = $('[data-news-count]'), clear = $('[data-news-clear]');
  if (!section || !list) return;
  if (!Array.isArray(news) || !news.length) { section.remove(); return; }
  let seen = new Set();
  try { seen = new Set(JSON.parse(localStorage.getItem(NEWS_SEEN) ?? '[]')); } catch { /* private mode, or nothing saved: all of it is new */ }
  const save = () => { try { localStorage.setItem(NEWS_SEEN, JSON.stringify(news.map((item) => item.id).filter((id) => seen.has(id)))); } catch { /* it still works for this visit */ } };

  const items = news.map((item) => {
    const headId = `new-${item.id}-h`, bodyId = `new-${item.id}`;
    const tag = el('span', { class: 'tag' }, 'New');
    const head = el('button', { class: 'signal', type: 'button', id: headId, 'aria-expanded': 'false', 'aria-controls': bodyId },
      el('span', { class: 'dot', 'aria-hidden': 'true' }), el('span', { class: 'how' }, item.kind), el('span', { class: 'name' }, item.title), tag);
    const link = el('a', { class: 'more', href: item.href }, item.link.split(/(\/[a-z]+)/).map((part, i) => (i % 2 ? el('b', { class: 'cmd' }, part) : part)).filter(Boolean));
    const art = item.art?.length
      ? el('div', { class: 'signal-art', 'data-n': String(item.art.length) })
      : el('div', { class: 'signal-art glow', 'aria-hidden': 'true' }, el('i'));   // nothing to picture: its light
    const body = el('div', { class: 'signal-body', id: bodyId, role: 'region', 'aria-labelledby': headId },
      art,
      el('p', { class: 'how', 'aria-hidden': 'true' }, item.kind),
      el('p', { class: 'title', 'aria-hidden': 'true' }, item.title),
      el('p', { class: 'text' }, commanded(item.text)),
      link);
    const li = el('li', { 'data-news': item.id, style: item.light ? `--light: ${item.light}` : null }, el('h3', {}, head), body);
    return { item, li, head, body, link, tag, art, drawn: false };
  });
  list.append(...items.map((it) => it.li));
  /** Puts an item's pictures in. `now`: ask for them at once, even while the item is shut. */
  const picture = (it, now = true) => {
    if (it.drawn) return;
    it.drawn = true;
    it.art.append(...(it.item.art ?? []).map((src) => el('div', { class: 'art' }, lit(src, '', { pixel: src.includes('/place-') || src.startsWith('art/codex/'), eager: now }))));
  };

  const two = () => inner() || (!document.documentElement.dataset.duo && innerWidth >= 900);
  let current = Math.max(0, items.findIndex((it) => !seen.has(it.item.id)));
  let onScreen = false, timer = 0;

  const paint = () => {
    const fresh = items.filter((it) => !seen.has(it.item.id)).length;
    items.forEach((it, i) => {
      const on = i === current, isNew = !seen.has(it.item.id);
      it.li.classList.toggle('current', on);
      it.li.classList.toggle('fresh', isNew);
      it.head.setAttribute('aria-expanded', String(on));
      it.body.hidden = !on;
      it.tag.hidden = !isNew;
    });
    // The light that marks the open one slides to it.
    const head = items[current].head.parentElement;
    list.style.setProperty('--y', `${head.offsetTop}px`);
    list.style.setProperty('--h', `${head.offsetHeight}px`);
    section.dataset.fresh = String(fresh);
    clear.hidden = fresh === 0;
    const say = fresh === 0 ? `You have seen all ${word(items.length)}.` : fresh === items.length ? `${word(fresh, true)} things are new. Choose one.` : `${word(fresh, true)} you have not looked at yet.`;
    if (count.textContent !== say) count.textContent = say;
  };
  /** The pane beside the list keeps room for the tallest detail, so choosing never moves the page. */
  const panes = () => {
    box.dataset.panes = two() ? '2' : '1';
    list.style.minHeight = '';
    if (two()) {
      list.classList.add('measuring');
      const tallest = Math.max(...items.map((it) => it.body.offsetHeight));
      list.classList.remove('measuring');
      list.style.minHeight = `${tallest}px`;
    }
    paint();
  };
  const mark = (ids) => {
    const before = seen.size;
    for (const id of ids) seen.add(id);
    if (seen.size !== before) { save(); paint(); }
  };
  /** The open one, on screen for a moment, has been looked at. */
  const look = () => {
    clearTimeout(timer);
    const id = items[current].item.id;
    if (onScreen && !seen.has(id)) timer = setTimeout(() => { if (onScreen && items[current].item.id === id) mark([id]); }, 1400);
  };
  const choose = (i, { chosen = false, from = null } = {}) => {
    const to = clamp(i, 0, items.length - 1), moved = to !== current;
    // On a phone the detail is under its line: when one above closes, the page is held where the finger is.
    const before = from && !two() ? from.getBoundingClientRect().top : null;
    current = to;
    picture(items[to]);
    if (chosen) mark([items[to].item.id]);
    if (moved || chosen) paint();
    if (before !== null) { const after = from.getBoundingClientRect().top; if (Math.abs(after - before) > 1) scrollBy({ top: after - before, behavior: 'instant' }); }
    if (moved && !calm) { const body = items[to].body; body.classList.remove('arriving'); void body.offsetWidth; body.classList.add('arriving'); }
    look();
  };

  items.forEach((it, i) => {
    it.head.addEventListener('click', () => choose(i, { chosen: true, from: it.head }));
    it.li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && two() && i !== current) choose(i); });
    it.head.addEventListener('keydown', (e) => {
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
      if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const next = clamp(to, 0, items.length - 1);
      items[next].head.focus({ preventScroll: two() });
      choose(next, { chosen: true, from: items[next].head });
    });
    it.link.addEventListener('click', () => mark([it.item.id]));
    // The detail's own light follows the pointer across it.
    if (!calm) {
      let queued = false, x = 50, y = 30;
      it.body.addEventListener('pointermove', (e) => {
        const r = it.body.getBoundingClientRect();
        x = (e.clientX - r.left) / r.width * 100; y = (e.clientY - r.top) / r.height * 100;
        if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; it.body.style.setProperty('--px', `${x.toFixed(1)}%`); it.body.style.setProperty('--py', `${y.toFixed(1)}%`); }); }
      });
    }
  });
  clear.addEventListener('click', () => { mark(items.map((it) => it.item.id)); items[current].head.focus({ preventScroll: true }); });

  picture(items[current], false);
  whenSeen(list, () => items.forEach((it) => picture(it)), '600px 0px');
  panes();
  let wide = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; panes(); } });
  addEventListener('zc:duo', panes);
  document.fonts?.ready.then(panes);
  if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { onScreen = entries.at(-1).isIntersecting; look(); }, { threshold: 0.3 }).observe(list);
  else { onScreen = true; look(); }
}

function drawRelics(relics) {
  const byId = new Map(relics.map((r) => [r.id, r]));
  const shown = SHOWCASE.filter((s) => { const r = byId.get(s.id); return r && r.render && SHOWCASE_TIERS.includes(r.tier); });
  const moveOf = (relic, name) => relic.moves.find((m) => m.name === name) ?? relic.moves[0];
  const showcase = $('[data-showcase]'), reel = $('[data-reel]');

  reel.append(...shown.map((show, i) => {
    const relic = byId.get(show.id), move = moveOf(relic, show.move);
    return el('article', { class: 'slide', 'data-relic': relic.id, 'aria-label': `${relic.name}, ${i + 1} of ${shown.length}` },
      el('div', { class: 'note' },
        el('span', { class: 'tier' }, TIER[relic.tier]),
        el('h3', {}, el('a', { href: codex(relic.id) }, relic.name)),
        el('p', {}, relic.tagline),
        el('p', { class: 'how' }, OBTAIN[relic.obtain.kind])),
      el('div', { class: 'art', 'data-live': true },
        show.behind && el('img', { class: 'backdrop', src: show.behind, alt: '', loading: 'lazy', decoding: 'async' }),
        lit(relic.render, relic.name, { cls: 'float', model: relic.id })),
      el('div', { class: 'note right' },
        el('span', { class: 'how' }, move.how),
        el('h3', {}, move.name),
        el('p', {}, move.what),
        el('a', { class: 'more', href: codex(relic.id), 'aria-label': `Everything ${relic.name} does, in the Codex` }, 'Everything it does')));
  }));
  if (shown.length) mountReel(showcase, shown.map((s) => byId.get(s.id))); else showcase.remove();

  const rest = relics.filter((r) => !shown.some((s) => s.id === r.id));
  const line = $('[data-relic-rest]');
  rest.forEach((relic, i) => {
    if (i) line.append(el('span', { 'aria-hidden': 'true' }, '·'), ' ');
    line.append(el('a', { 'data-relic': relic.id, href: codex(relic.id) }, relic.name), ' ');
  });
  if (!rest.length) line.remove();
}

/**
 * The reel of showcased relics. It is a plain sideways scroller that snaps a relic at a time, so a swipe is the
 * browser's own; on top of that: the two arrows, the relics' names, the arrow keys, and a mouse drag.
 * A live model (js/model-viewer.js) keeps sideways drags that start on it, to spin: swipe beside or below it.
 */
function mountReel(showcase, relics) {
  const reel = $('[data-reel]', showcase), slides = $$('.slide', reel), status = $('[data-reel-status]', showcase);
  const prev = $('[data-prev]', showcase), next = $('[data-next]', showcase), index = $('[data-reel-index]', showcase);
  let at = 0;
  const names = relics.map((relic, i) => {
    const button = el('button', { type: 'button' }, relic.name);
    button.addEventListener('click', () => go(i));
    index.append(el('li', {}, button));
    return button;
  });
  const mark = (announce) => {
    names.forEach((button, i) => { if (i === at) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current'); });
    // An arrow about to go dead under the keyboard hands its focus to the reel, where the arrow keys still work.
    for (const [arrow, dead] of [[prev, at === 0], [next, at === slides.length - 1]]) {
      if (dead && document.activeElement === arrow) reel.focus({ preventScroll: true });
      arrow.disabled = dead;
    }
    showcase.dataset.at = String(at);
    if (announce) status.textContent = `${relics[at].name}, ${at + 1} of ${slides.length}`;
  };
  function go(i) {
    const to = clamp(i, 0, slides.length - 1);
    // Asked for is where we are, at once: a second press of the arrow goes on from there, not from wherever the
    // glide has got to. Until the glide arrives (or a finger takes over) the scroll position does not argue.
    heading = to;
    if (to !== at) { at = to; mark(true); }
    reel.scrollTo({ left: slides[to].offsetLeft, behavior: calm ? 'instant' : 'smooth' });
  }
  let queued = false, heading = null;
  const where = () => clamp(Math.round(reel.scrollLeft / Math.max(1, reel.clientWidth)), 0, slides.length - 1);
  const mine = () => { heading = null; };
  reel.addEventListener('touchstart', mine, { passive: true });
  reel.addEventListener('wheel', mine, { passive: true });
  reel.addEventListener('scrollend', () => {
    const now = where();
    if (heading !== null && now !== heading) return;   // an earlier glide ending; the one asked for last is still to come
    heading = null;
    if (now !== at) { at = now; mark(true); }
  });
  reel.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const now = where();
      if (heading !== null) { if (now === heading && Math.abs(reel.scrollLeft - slides[now].offsetLeft) < 2) mine(); return; }
      if (now !== at) { at = now; mark(true); }
    });
  }, { passive: true });
  prev.addEventListener('click', () => go(at - 1));
  next.addEventListener('click', () => go(at + 1));
  // The keys work from anywhere in the showcase: the reel itself, an arrow, a name.
  showcase.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: slides.length - 1 }[e.key];
    if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); go(to);
  });
  // The width changed (a rotation, an unfold): stay on the same relic.
  let wide = reel.clientWidth;
  const hold = () => { if (reel.clientWidth !== wide) { wide = reel.clientWidth; reel.scrollTo({ left: slides[at].offsetLeft, behavior: 'instant' }); } };
  addEventListener('resize', hold);
  addEventListener('zc:duo', () => { wide = -1; hold(); });

  // A mouse has no swipe: drag the reel instead. Not from a link, a button, or a live model (that drag spins it).
  let drag = null, dragged = -1000;
  reel.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('a, button') || e.target.closest('[data-model]')?.querySelector('canvas')) return;
    mine();
    drag = { x: e.clientX, left: reel.scrollLeft, moved: false, id: e.pointerId, from: at };
  });
  reel.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 6) return;
    if (!drag.moved) { drag.moved = true; reel.setPointerCapture(drag.id); reel.classList.add('dragging'); }
    reel.scrollLeft = drag.left - dx;
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved, x, from } = drag, dx = e.clientX - x;
    drag = null;
    if (!moved) return;
    reel.classList.remove('dragging');
    dragged = performance.now();
    go(Math.abs(dx) > 50 ? from + (dx < 0 ? 1 : -1) : from);   // one relic a drag, however far it went
  };
  // A drag that ends over a link was a drag, not a press on the link.
  reel.addEventListener('click', (e) => { if (performance.now() - dragged < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
  reel.addEventListener('pointerup', drop);
  reel.addEventListener('pointercancel', drop);
  reel.addEventListener('dragstart', (e) => e.preventDefault());

  mark(false);
  // The pictures of the relics waiting off to the side load once the reel is near, and so do the live models.
  whenSeen(showcase, () => {
    for (const img of $$('img[loading="lazy"]', reel)) img.loading = 'eager';
    import('./model-viewer.js').then((m) => m.mountModels()).catch(() => { /* no models yet: the pictures are the showcase */ });
  }, '60% 0px');
}

function drawCrystals(crystals) {
  const shelf = $('[data-crystals]'), readout = $('[data-crystal-readout]');
  const buttons = new Map(), tiers = [...new Set(crystals.map((c) => c.tier))], tierButtons = new Map();
  let chosen = null;
  const choose = (crystal, { tier = false } = {}) => {
    chosen = crystal;
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === crystal.id));
    for (const [name, button] of tierButtons) button.setAttribute('aria-pressed', String(tier && name === crystal.tier));
    if (tier) shelf.dataset.tier = crystal.tier; else delete shelf.dataset.tier;
    readout.replaceChildren(
      el('span', { class: 'tier' }, TIER[crystal.tier]),
      el('h3', {}, el('a', { href: codex(crystal.id) }, crystal.name)),
      el('p', {}, crystal.tagline),
      el('p', { class: 'effect' }, crystal.effect),
      el('a', { class: 'more', href: codex(crystal.id), 'aria-label': `${crystal.name} in the Codex` }, 'Open it in the Codex'));
  };
  shelf.append(...tiers.map((tier) => {
    const mine = crystals.filter((c) => c.tier === tier);
    const head = el('button', { class: 'tier', type: 'button', 'data-tier': tier, 'aria-pressed': 'false', 'aria-label': `${TIER[tier]} crystals: ${word(mine.length)}` }, TIER[tier]);
    head.addEventListener('click', () => choose(mine[0], { tier: true }));
    tierButtons.set(tier, head);
    return el('div', { class: 'group', 'data-group': tier },
      head,
      el('div', { class: 'row' }, mine.map((crystal) => {
        const button = el('button', { type: 'button', 'data-crystal': crystal.id, 'aria-pressed': 'false', 'aria-label': `${crystal.name}, ${TIER[crystal.tier]} crystal` }, lit(crystal.art, '', { pixel: true }));
        button.addEventListener('click', () => choose(crystal));
        button.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') choose(crystal); });
        button.addEventListener('focus', () => { if (chosen !== crystal) choose(crystal); });
        buttons.set(crystal.id, button);
        return button;
      })));
  }));
  // Keep room for the tallest readout, so choosing a crystal never moves the page under your finger.
  const reserve = () => {
    const keep = chosen ?? crystals.at(-1), tier = shelf.dataset.tier;
    readout.style.minHeight = '';
    let tallest = 0;
    for (const crystal of crystals) { choose(crystal); tallest = Math.max(tallest, readout.offsetHeight); }
    readout.style.minHeight = `${tallest}px`;
    if (keep) choose(keep, { tier: !!tier });   // start on (or go back to) the rarest one: it is the one people ask about
  };
  if (crystals.length) {
    reserve();
    let wide = innerWidth;
    addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; reserve(); } });
    addEventListener('zc:duo', reserve);
    document.fonts?.ready.then(reserve);
  }
}

/**
 * Each boss is keeping something, and the page keeps it too until you ask: the drops sit sealed (dark shapes) and
 * a tap, a click, or the pointer coming over the boss lights them up and names them, each a link to its Codex entry.
 * The room they need is always there, so nothing moves when they open.
 */
function drawBosses(bosses) {
  const list = $('[data-bosses]');
  list.dataset.n = String(bosses.length);   // the row is laid out for how many there are (css/home.css)
  list.append(...bosses.map((boss, i) => {
    const id = `drops-${boss.id}`, things = boss.drops.map((drop) => THINGS.get(drop));
    // A boss whose relic is still being made (`pending` says so) keeps one unlit, unnamed shape for it, beside whatever
    // it does drop already: alone, where it drops nothing yet.
    const none = !boss.drops.length, unmade = none || !!boss.pending;
    const seal = el('button', { class: 'seal', type: 'button', 'aria-expanded': 'false', 'aria-controls': id },
      el('span', { class: 'shapes', 'aria-hidden': 'true' },
        things.map((thing) => thing && el('img', { class: 'pixel', src: thing.art, alt: '', loading: 'lazy', decoding: 'async' })),
        unmade && el('i', { class: 'unmade' })),
      el('span', { class: 'label' }, 'See what it drops'));
    const loot = el('ul', { class: 'loot' },
      boss.drops.map((drop, n) => {
        const thing = things[n];
        return el('li', { style: `--n: ${n}` }, thing
          ? el('a', { href: codex(thing.id), tabindex: '-1' }, el('span', { class: 'icon' }, lit(thing.art, '', { pixel: true })), el('b', {}, drop), el('span', { class: 'how' }, `${TIER[thing.tier]} ${thing.kind}`))
          : el('span', {}, el('b', {}, drop)));
      }),
      unmade && el('li', { class: 'to-come', style: `--n: ${boss.drops.length}` }, el('a', { href: codex(boss.id), tabindex: '-1' }, el('span', { class: 'icon' }, el('i', { class: 'unmade' })), el('b', {}, 'No relic yet'), el('span', { class: 'how' }, 'Still being made'))));
    // Three lines under what it keeps, on every card: the fuller list is the Codex's.
    const notes = el('ul', { class: 'terms' }, [boss.pending, ...(boss.notes ?? [])].filter(Boolean).slice(0, 3).map((note) => el('li', {}, linked(note))));
    const kept = el('div', { class: 'kept', id, 'aria-hidden': 'true' }, loot, notes);
    const card = el('li', { class: 'boss', 'data-boss': boss.id, ...reveal(i) },
      el('div', { class: 'art tall' }, lit(boss.art, boss.name)),
      el('div', { class: 'told' },
        el('span', { class: 'how' }, boss.home),
        el('h3', {}, el('a', { href: codex(boss.id) }, boss.name)),
        el('p', {}, boss.tagline),
        el('div', { class: 'drops' }, el('span', { class: 'how' }, 'Drops'), el('div', { class: 'vault' }, seal, kept))));
    let pinned = false, since = 0;
    const set = (on) => {
      if (on && !card.classList.contains('open')) since = performance.now();
      card.classList.toggle('open', on);
      seal.setAttribute('aria-expanded', String(on));
      if (on) kept.removeAttribute('aria-hidden'); else kept.setAttribute('aria-hidden', 'true');
      for (const link of $$('a', kept)) link.tabIndex = on ? 0 : -1;
    };
    const toggle = () => { pinned = !(card.classList.contains('open') && pinned); set(pinned); };
    seal.addEventListener('click', () => { toggle(); if (pinned) $('a', kept)?.focus({ preventScroll: true }); });
    $('.art', card).addEventListener('click', toggle);
    card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') set(true); });
    card.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !pinned) set(false); });
    card.addEventListener('keydown', (e) => { if (e.key === 'Escape' && card.classList.contains('open')) { pinned = false; set(false); seal.focus({ preventScroll: true }); } });
    // The drops arrive where the button was. A press meant for the button, landing just after they do, keeps them open
    // rather than following whichever link is now under the pointer.
    kept.addEventListener('click', (e) => { if (e.detail > 0 && performance.now() - since < 500 && e.target.closest('a')) { e.preventDefault(); pinned = true; set(true); } }, true);
    set(false);
    return card;
  }));
}

/**
 * The places. Each is a view that floats on the sky and leans to the pointer; a press sends a ring of light out from
 * it, and a hidden place sits a little in the dark until it is pointed at. Nothing is said that the data does not say.
 * A place with a "map" (the Ski Resort: data/ski.json) has its map for a picture, and the picture opens the whole
 * map (js/ski-map.js). index.html#place/<id> goes to a place's card, and opens its map if it has one.
 */
function drawPlaces(places) {
  const list = $('[data-places]');
  list.append(...places.map((place, i) => {
    const view = place.map
      ? el('a', { class: 'art wide map', href: `#place/${place.id}`, 'data-lean': true, 'data-map': 'wait', 'aria-label': `${place.name}: open the trail map` }, el('span', { class: 'open-map', 'aria-hidden': 'true' }, 'Trail map'))
      : place.art && place.inside
        // A build with a view of its inside: the picture is a link that opens it (js/inside.js).
        ? el('a', { class: 'art wide inside', href: `#place/${place.id}`, 'data-lean': true, 'data-live': true, 'data-inside': place.id, 'aria-label': `${place.name}: look inside` },
          lit(place.art, '', { pixel: true }), el('span', { class: 'open-map', 'aria-hidden': 'true' }, 'Look inside'))
        : place.art
          ? el('div', { class: 'art wide', 'data-lean': true, 'data-live': true }, lit(place.art, `${place.name}, seen from above`, { pixel: true }))
        : el('div', { class: 'art wide words', 'aria-hidden': 'true', 'data-lean': true }, el('span', {}, place.name));   // no picture: the name, set large, is the picture
    return el('li', { class: place.hidden ? 'place hidden-place' : 'place', 'data-place': place.id, 'data-reveal': true, style: `--i: ${i % 3}; --n: ${i}` },
      view,
      // A hidden place says so, unless the site says where it is: the Hollow is under the Ski Resort.
      el('span', { class: 'how' }, place.where ?? (place.hidden ? 'Hidden' : 'On the warp list')),
      el('h3', { class: place.art || place.map ? null : 'sr' }, place.name),
      el('p', {}, linked(place.tagline)));
  }));
  for (const view of $$('[data-lean]', list)) {
    if (!calm) mountLean(view);
    // A press answers with a ring of light, and lights a hidden place for a moment.
    let dim = 0;
    view.addEventListener('pointerdown', () => {
      if (calm) return;
      view.classList.remove('ping'); void view.offsetWidth; view.classList.add('ping', 'found');
      clearTimeout(dim);
      dim = setTimeout(() => view.classList.remove('found'), 2600);
    });
    view.addEventListener('animationend', (e) => { if (e.animationName === 'place-ping') view.classList.remove('ping'); });
  }
  // The inside of a build: one layer for all of them, made when one is first asked for. It listens to the address
  // before the trail map does (which is mounted later), so each closes before the other opens.
  const inside = places.filter((p) => p.inside && p.art);
  if (inside.length) mountInside({ places: inside, links: new Map(inside.map((place) => [place.id, $(`[data-place="${place.id}"] a.inside`, list)])) });
  // A map is drawn when its card is near, or at once when the address asks for it.
  const begins = new Map();
  for (const place of places.filter((p) => p.map)) {
    const link = $(`[data-place="${place.id}"] a.map`, list);
    let begun = false;
    const begin = () => {
      if (begun) return;
      begun = true;
      Promise.all([import('./ski-map.js'), fetch(place.map).then((r) => { if (!r.ok) throw new Error(`${place.map}: ${r.status}`); return r.json(); })])
        .then(([maps, data]) => maps.mountSkiPlace({ link, place, data }))
        .catch((error) => {
          // No map: the name, set large, is the picture again, and the link is only a link to this card.
          link.dataset.map = 'failed'; link.classList.add('words'); link.replaceChildren(el('span', {}, place.name));
          console.error(error);
        });
    };
    begins.set(place.id, begin);
    if (placeAsked() === place.id) begin(); else whenSeen(link, begin, '80% 0px');
  }
  // An address that asks for a map whose card has not been near yet (a link out of another place's view) draws it now.
  addEventListener('hashchange', () => { begins.get(placeAsked())?.(); goToPlace(); });
}

/** The place the address asks for (index.html#place/ski-resort), or null. */
function placeAsked() { return location.hash.startsWith('#place/') ? decodeURIComponent(location.hash.slice(7)) : null; }
/** Brings the place the address asks for to the middle of the screen. True if there is one. */
function goToPlace() {
  const id = placeAsked(), card = id && $$('[data-place]').find((node) => node.dataset.place === id);
  if (!card) return false;
  card.classList.add('in');
  card.scrollIntoView({ block: 'center', behavior: 'instant' });
  const view = $('[data-lean]', card);
  if (view && !calm && !view.matches('a')) { view.classList.remove('ping'); void view.offsetWidth; view.classList.add('ping'); }
  return true;
}

/** A build view leans a few degrees towards the pointer or the finger on it, and settles back when it leaves. */
function mountLean(view) {
  let queued = false, x = 0, y = 0;
  const lean = () => { queued = false; view.style.setProperty('--tx', x.toFixed(3)); view.style.setProperty('--ty', y.toFixed(3)); };
  const aim = (e) => {
    const box = view.getBoundingClientRect();
    x = clamp((e.clientX - box.left) / box.width * 2 - 1, -1, 1); y = clamp((e.clientY - box.top) / box.height * 2 - 1, -1, 1);
    view.classList.add('leaning');
    if (!queued) { queued = true; requestAnimationFrame(lean); }
  };
  const rest = () => { x = 0; y = 0; view.classList.remove('leaning'); if (!queued) { queued = true; requestAnimationFrame(lean); } };
  view.addEventListener('pointerdown', aim);
  view.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) aim(e); });
  for (const type of ['pointerleave', 'pointerup', 'pointercancel']) view.addEventListener(type, (e) => { if (type !== 'pointerup' || e.pointerType !== 'mouse') rest(); });
}

function drawServer(server) {
  $('[data-server]').append(...server.map((fact, i) => {
    const figure = el('b', { class: 'figure' }, fact.figure);
    const item = el('li', reveal(i), figure, el('span', { class: 'how' }, fact.unit), el('p', {}, fact.text));
    const to = Number(fact.figure.replace(/,/g, ''));
    if (!calm && Number.isFinite(to) && to > 1 && /^[\d,]+$/.test(fact.figure)) {
      // A number counts up to itself the first time it is seen. Screen readers get the number, not the counting.
      const shown = el('span', { 'aria-hidden': 'true' }, '0');
      figure.replaceChildren(el('span', { class: 'sr' }, fact.figure), shown);
      figure.dataset.counting = 'wait';
      whenSeen(item, () => {
        const t0 = performance.now(), ms = 1500 + i * 90;
        figure.dataset.counting = 'up';
        const step = (now) => {
          const p = clamp((now - t0) / ms, 0, 1), eased = 1 - (1 - p) ** 4;
          shown.textContent = Math.round(to * eased).toLocaleString('en-US');
          if (p < 1) requestAnimationFrame(step); else { figure.textContent = fact.figure; figure.dataset.counting = 'done'; }
        };
        requestAnimationFrame(step);
      });
    }
    return item;
  }));
}

/** The commands in "your first five minutes" say what the Field guide says about them. */
function drawFirst(commands) {
  for (const row of $$('[data-first] [data-cmd]')) {
    const command = commands.find((c) => c.cmd === row.dataset.cmd);
    if (command) $('span', row).textContent = command.what;
  }
}

/** Every [data-count="relics"] and friends gets its number as a word; [data-cap] ones start with a capital. */
function drawCounts(counts) {
  for (const node of $$('[data-count]')) {
    const n = counts[node.dataset.count];
    if (n !== undefined) node.textContent = word(n, node.hasAttribute('data-cap'));
  }
}

// ---- behaviour ----

/** The address, version and Discord link on the page are the ones in js/config.js. */
function mountConfig() {
  for (const node of $$('[data-address]')) node.textContent = ADDRESS;
  for (const node of $$('[data-version]')) node.textContent = VERSION;
  for (const node of $$('[data-discord]')) node.href = DISCORD;
}

/**
 * The copy buttons (step one, and the welcome). With the Clipboard API one copies and says so. Without it (a
 * plain-http preview, an old phone), or when the browser refuses, it selects the address and says how to copy it:
 * it never does nothing.
 */
function mountCopy() {
  for (const block of $$('.address')) {
    const button = $('[data-copy]', block), address = $('[data-address]', block);
    const status = block.nextElementSibling?.matches('[data-copy-status]') ? block.nextElementSibling : null;
    if (!button || !address || !status) continue;
    let timer = 0;
    const say = (text, state) => {
      status.textContent = text; status.dataset.state = state;
      button.textContent = state === 'done' ? 'Copied' : 'Copy';
      clearTimeout(timer);
      if (state === 'done') timer = setTimeout(() => { button.textContent = 'Copy'; status.textContent = ''; delete status.dataset.state; }, 2600);
    };
    const select = () => {
      const range = document.createRange(); range.selectNodeContents(address);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    };
    button.addEventListener('click', async () => {
      try {
        if (!navigator.clipboard?.writeText) throw new Error('no Clipboard API');
        await navigator.clipboard.writeText(ADDRESS);
        say('Copied. Paste it into Add Server.', 'done');
      } catch {
        select();
        const touch = matchMedia('(pointer: coarse)').matches, mac = /Mac|iPhone|iPad/.test(navigator.platform ?? '');
        say(touch ? 'The address is selected. Tap it and choose Copy.' : `The address is selected. Press ${mac ? '⌘C' : 'Ctrl+C'} to copy it.`, 'manual');
      }
    });
    address.addEventListener('click', select);
  }
}

/**
 * The join checklist. Each step has a tick that is remembered on this device (localStorage), a line fills as they
 * go, and ticking the last one is the welcome: the stars gather on the address and the page says you are ready.
 * On the open screen of a folding phone the steps are a list on the left and the chosen step's detail on the right.
 */
function mountJoin() {
  const list = $('[data-steps]'), steps = $$(':scope > li', list), track = $('[data-progress]'), note = $('[data-progress-note]'), welcome = $('[data-welcome]');
  if (!list || !steps.length) return;
  const total = steps.length;
  let done = new Set();
  try { done = new Set(JSON.parse(localStorage.getItem(SAVED) ?? '[]')); } catch { /* private mode, or nothing saved: start clean */ }
  const save = () => { try { localStorage.setItem(SAVED, JSON.stringify([...done])); } catch { /* it still works for this visit */ } };
  const key = (step) => step.dataset.step;
  let current = Math.max(0, steps.findIndex((step) => !done.has(key(step))));

  const paint = () => {
    const n = steps.filter((step) => done.has(key(step))).length;
    steps.forEach((step, i) => {
      const on = done.has(key(step)), tick = $('.tick', step);
      step.classList.toggle('done', on);
      tick.setAttribute('aria-pressed', String(on));
      step.classList.toggle('current', i === current);
    });
    track.setAttribute('aria-valuenow', String(n)); track.setAttribute('aria-valuemax', String(total));
    track.style.setProperty('--p', (n / total).toFixed(4));
    note.textContent = n === 0 ? 'Tick each step off as you go.' : n === total ? `All ${word(total)} done.` : `${word(n, true)} of ${word(total)} done.`;
    list.closest('section').dataset.done = String(n);
    return n;
  };
  const choose = (i) => { current = clamp(i, 0, total - 1); paint(); panes(); };

  // The open foldable: the step titles become the list you choose from, and room is kept for the tallest detail.
  const panes = () => {
    const two = inner();
    for (const [i, step] of steps.entries()) {
      const head = $('.head h3', step);
      if (two) { head.setAttribute('role', 'button'); head.tabIndex = 0; head.setAttribute('aria-expanded', String(i === current)); } else { head.removeAttribute('role'); head.removeAttribute('tabindex'); head.removeAttribute('aria-expanded'); }
    }
    list.style.minHeight = '';
    if (!two) return;
    list.classList.add('measuring');
    const tallest = Math.max(...steps.map((step) => $('.body', step).offsetHeight));
    list.classList.remove('measuring');
    list.style.minHeight = `${tallest}px`;
  };

  steps.forEach((step, i) => {
    const head = $('.head h3', step);
    head.addEventListener('click', () => { if (inner()) choose(i); });
    head.addEventListener('keydown', (e) => { if (inner() && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(i); } });
    $('.tick', step).addEventListener('click', () => {
      const before = done.size;
      if (done.has(key(step))) done.delete(key(step)); else done.add(key(step));
      save();
      // On the two-pane layout the detail follows you: tick one and the next thing to do is shown.
      if (done.has(key(step))) { const next = steps.findIndex((s, n) => n > i && !done.has(key(s))); current = next >= 0 ? next : i; } else current = i;
      const n = paint(); panes();
      if (n === total && before < total) arrive(true); else if (n < total) leave();
    });
  });

  let rush = 0;
  function arrive(fresh) {
    welcome.hidden = false;
    list.closest('section').classList.add('ready');
    if (!fresh || calm) return;
    welcome.classList.remove('arriving'); void welcome.offsetWidth; welcome.classList.add('arriving');
    // The stars gather on the address, then let go.
    requestAnimationFrame(() => {
      welcome.scrollIntoView({ block: 'center', behavior: 'smooth' });
      const t0 = performance.now();
      cancelAnimationFrame(rush);
      const step = (now) => {
        const t = (now - t0) / 1000, box = $('[data-address]', welcome).getBoundingClientRect();
        const pull = t < 0.8 ? 1 - (1 - t / 0.8) ** 3 : Math.max(0, 1 - (t - 0.8) / 1.5) ** 2;
        sky.well(box.left + box.width / 2, box.top + box.height / 2, Math.min(innerWidth, innerHeight) * 0.42, -0.82 * pull);
        if (t < 2.3) rush = requestAnimationFrame(step); else sky.well(0, 0, 1, 0);
      };
      rush = requestAnimationFrame(step);
    });
    $('h3', welcome).focus({ preventScroll: true });
  }
  function leave() {
    welcome.hidden = true; welcome.classList.remove('arriving');
    list.closest('section').classList.remove('ready');
  }

  const n = paint(); panes();
  if (n === total) arrive(false);
  addEventListener('zc:duo', () => { current = Math.max(0, steps.findIndex((step) => !done.has(key(step)))); paint(); panes(); });
  let wide = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; panes(); } });
  document.fonts?.ready.then(panes);
}

/** Slow gravity: as you scroll away, the planet rises a little, its sun comes up, and the wordmark sinks and dims. Off with reduced motion. */
function mountArrival(planet) {
  if (calm) return;
  const section = $('.arrival'), horizon = $('.horizon', section), copy = $('.copy', section);
  let queued = false, shown = true;
  const place = () => {
    queued = false;
    const p = Math.min(1, Math.max(0, window.scrollY / section.offsetHeight));
    horizon.style.transform = `translate3d(0, ${(p * -90).toFixed(1)}px, 0)`;
    copy.style.transform = `translate3d(0, ${(p * 70).toFixed(1)}px, 0)`;
    copy.style.opacity = Math.max(0, 1 - p * 1.25).toFixed(3);
    planet?.rise(p);
  };
  // Placed again whenever it comes back into view: a jump to the top scrolls before the observer has caught up.
  if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { shown = entries.at(-1).isIntersecting; if (shown) place(); }).observe(section);
  addEventListener('scroll', () => { if (shown && !queued) { queued = true; requestAnimationFrame(place); } }, { passive: true });
  place();
}

/** The big statement lights up a word at a time as it is scrolled through, and stays lit. With reduced motion it is simply lit. */
function mountStatement() {
  const block = $('[data-statement]');
  if (!block) return;
  // Wrap every word (the counted ones are spans already).
  for (const node of [...block.childNodes]) {
    if (node.nodeType !== Node.TEXT_NODE) continue;
    const parts = node.textContent.split(/(\s+)/).filter((part) => part.length);
    node.replaceWith(...parts.map((part) => (/^\s+$/.test(part) ? document.createTextNode(' ') : el('span', {}, part))));
  }
  const words = $$('span', block);
  if (calm || !('IntersectionObserver' in window)) return;
  block.classList.add('dimmed');
  const levels = new Array(words.length).fill(-1);
  let queued = false, shown = false;
  const paint = () => {
    queued = false;
    const box = block.getBoundingClientRect(), view = window.innerHeight;
    const p = Math.min(1, Math.max(0, (view * 0.86 - box.top) / (box.height + view * 0.42)));
    const reach = p * (words.length + 6);
    words.forEach((w, i) => {
      const level = Math.round(Math.min(1, Math.max(0, (reach - i) / 5)) * 20);
      if (level > levels[i]) { levels[i] = level; w.style.opacity = (0.2 + 0.8 * level / 20).toFixed(2); }
    });
  };
  new IntersectionObserver((entries) => { shown = entries.at(-1).isIntersecting; if (shown) paint(); }, { rootMargin: '20% 0px' }).observe(block);
  addEventListener('scroll', () => { if (shown && !queued) { queued = true; requestAnimationFrame(paint); } }, { passive: true });
  addEventListener('resize', paint);
  paint();
}
