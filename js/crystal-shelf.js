// The front page's crystals (index.html, #crystals): a shelf of small icons, a tier at a time, and under it the
// crafting table of whichever one you press.
//
// The crystals arrive one by one as they are scrolled to. Pressing one opens the table right there: a crafted crystal's
// ingredients fly into their squares and the crystal pops out; one that is not crafted shows where it comes from (the
// boss that drops it, in data/crystals.json's own words). Pressing another changes the table, pressing the same one
// again (or Close, or Escape) puts it away. With reduced motion everything is simply there.
//
// The table itself is js/craft.js's (the Codex draws the same one), loaded with data/recipes.json a little before the
// shelf is reached. js/home.js calls mountCrystalShelf from drawCrystals; css/shelf.css is the look.
import { whenSeen } from './reveal.js';
import { countTo, still } from './speeding.js';

const EASE = 'cubic-bezier(.2, .75, .2, 1)', SPRING = 'cubic-bezier(.3, 1.2, .45, 1)';
const HINT = 'Press a crystal to see how it is made.';
const BLANK = { rows: ['   ', '   ', '   '], key: {} };

export function mountCrystalShelf({ shelf, station, crystals, bosses, tierNames, word, el, codex }) {
  if (!shelf || !station || !crystals.length) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const byId = new Map(crystals.map((crystal) => [crystal.id, crystal]));
  const tiers = [...new Set(crystals.map((c) => c.tier))];
  const buttons = new Map(), tierButtons = new Map();
  let chosen = null;           // the crystal whose table is open
  let kit = null, book = null; // js/craft.js and data/recipes.json, once they are here
  let counting = [], emptied = 0, measured = 0;

  // ---- the station: the table, and the words beside it ---------------------------------------------------------------
  const benchBox = el('div', { class: 'xt-bench' }), words = el('div', { class: 'xt-words' });
  const say = el('p', { class: 'sr', role: 'status' });
  const card = el('div', { class: 'xt-card', inert: true }, benchBox, words);
  station.classList.add('xt');
  station.removeAttribute('aria-live');
  station.dataset.open = 'false';
  station.replaceChildren(el('p', { class: 'xt-hint' }, HINT), el('div', { class: 'xt-drop' }, el('div', { class: 'xt-clip' }, card)), say);

  let loading = null;
  const load = () => (loading ??= Promise.all([
    import('./craft.js'),
    fetch('data/recipes.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).catch(() => ({ items: {}, recipes: {} })),
  ]).then(([module, recipes]) => { kit = module; book = recipes; measured = 0; }));

  // ---- what a crystal's table and words hold --------------------------------------------------------------------------
  const recipeOf = (crystal) => (crystal.obtain.kind === 'recipe' ? book?.recipes[crystal.id] ?? null : null);
  const keeperOf = (crystal) => bosses.find((boss) => boss.drops.includes(crystal.name)) ?? null;
  const oddsOf = (crystal) => { const hit = /(\d+(?:\.\d+)?)\s?%/.exec(crystal.obtain.text); return crystal.obtain.kind === 'rare-drop' && hit ? Number(hit[1]) : null; };

  /** What stands in the grid's place for a crystal that is not crafted: the boss it falls from, or the shop. */
  function sourceOf(crystal) {
    const boss = ['boss', 'rare-drop'].includes(crystal.obtain.kind) ? keeperOf(crystal) : null;
    const odds = oddsOf(crystal);
    if (boss) {
      return el('div', { class: 'source xt-source', 'data-source': true },
        el('img', { class: 'xt-boss', src: boss.art, alt: '', decoding: 'async', draggable: 'false' }),
        el('b', {}, boss.name),
        el('span', {}, odds ? [el('b', { class: 'xt-num', 'data-count-to': String(odds), 'data-suffix': '%' }, `${odds}%`), ' drop'] : 'In the hoard'));
    }
    return el('div', { class: 'source xt-source', 'data-source': true },
      el('b', { class: 'xt-command' }, crystal.obtain.kind === 'shop' ? '/shop' : 'In game'),
      el('span', {}, crystal.obtain.kind === 'shop' ? 'Sold in the shop' : 'Not crafted'));
  }

  function benchOf(crystal) {
    const recipe = crystal ? recipeOf(crystal) : BLANK;
    const source = recipe ? kit.gridOf(el, recipe, kit.partsFrom(book, byId), { chain: 'button' }) : sourceOf(crystal);
    const made = crystal ? el('img', { class: 'pixel', src: crystal.art, alt: crystal.name, decoding: 'async', draggable: 'false' }) : null;
    return el('div', { class: 'bench flat', 'data-kind': recipe ? 'recipe' : 'source' }, source, kit.arrowOf(el),
      el('div', { class: 'result' }, el('div', { class: 'result-in' }, made)));
  }

  function wordsOf(crystal) {
    const recipe = kit ? recipeOf(crystal) : null;
    const needs = recipe ? kit.needsOf(recipe, kit.partsFrom(book, byId)) : [];
    return [
      el('p', { class: 'xt-tier', 'data-tier': crystal.tier }, `${tierNames[crystal.tier]} crystal`),
      el('h3', {}, el('a', { href: codex(crystal.id) }, crystal.name)),
      el('p', { class: 'xt-tagline' }, crystal.tagline),
      el('p', { class: 'xt-how' }, crystal.obtain.text),
      needs.length ? el('ul', { class: 'xt-needs', 'aria-label': 'You need' }, needs.map((need) => el('li', {},
        el('img', { class: need.pixel ? 'pixel' : null, src: need.icon, alt: '', width: 22, height: 22, decoding: 'async' }),
        el('b', { class: 'xt-num', 'data-count-to': String(need.n) }, String(need.n)), ` ${need.n === 1 ? need.one : need.many}`))) : null,
      el('p', { class: 'effect' }, crystal.effect),
      el('p', { class: 'xt-acts' },
        el('a', { class: 'btn quiet', href: codex(crystal.id), 'aria-label': `${crystal.name} in the Codex` }, 'Open it in the Codex'),
        el('button', { class: 'btn quiet', type: 'button', 'data-close': true }, 'Close')),
    ].filter(Boolean);
  }

  /** Keeps room for the longest words, so that going from one crystal to another never moves the page. */
  function reserve() {
    const width = words.clientWidth;
    if (!width || !kit || width === measured) return;
    measured = width;
    const gauge = el('div', { class: 'xt-words xt-gauge', 'aria-hidden': 'true', inert: true, style: `width: ${width}px` });
    card.append(gauge);
    let tallest = 0;
    for (const crystal of crystals) { gauge.replaceChildren(...wordsOf(crystal)); tallest = Math.max(tallest, gauge.offsetHeight); }
    gauge.remove();
    words.style.minHeight = `${tallest}px`;
  }

  // ---- the numbers ------------------------------------------------------------------------------------------------------
  function settle() { for (const [node, text] of counting) { still(node); node.textContent = text; } counting = []; }
  function count(duration) {
    for (const node of station.querySelectorAll('[data-count-to]')) {
      if (node.closest('.leaving')) continue;
      counting.push([node, node.textContent]);
      countTo(node, Number(node.dataset.countTo), { duration, maxBlur: 7, suffix: node.dataset.suffix ?? '' });
    }
  }

  // ---- the show ---------------------------------------------------------------------------------------------------------
  /** The table now on show fades where it is while the next one is made over it. */
  function replaceBench(next) {
    const old = benchBox.querySelector('.bench:not(.leaving)');
    for (const gone of benchBox.querySelectorAll('.leaving')) gone.remove();
    if (old && !calm.matches) {
      old.classList.add('leaving');
      old.inert = true;
      benchBox.append(next);
      const drop = () => old.remove();
      old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.then(drop, drop);
    } else benchBox.replaceChildren(next);
  }

  function play(bench, t0) {
    if (calm.matches) return;
    const run = (node, frames, options) => node?.animate(frames, { fill: 'backwards', ...options });
    let ready = t0 + 240;
    if (bench.dataset.kind === 'recipe') {
      // Each ingredient flies in to its square from a little further out, and above.
      ready = kit.landIn(bench, run, { t0, gap: 28, fall: 320, easing: EASE, from: (r, c) => `translate(${(c - 1) * 45}%, ${(r - 1) * 35 - 45}%) scale(1.12)` });
    } else run(bench.querySelector('.source'), [{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: t0, easing: EASE });
    run(bench.querySelector('.bench-arrow'), [{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: ready - 100, easing: EASE });
    run(bench.querySelector('.result-in'), [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'scale(1.06)', offset: 0.65 }, { opacity: 1, transform: 'none' }], { duration: 340, delay: ready - 30, easing: EASE });
    count(Math.max(300, ready - 40));
  }

  function draw(crystal, { t0 = 80 } = {}) {
    if (!kit || chosen !== crystal) return;
    const bench = benchOf(crystal);
    replaceBench(bench);
    reserve();
    play(bench, t0);
    say.textContent = recipeOf(crystal) ? `The recipe for ${crystal.name}.` : `How to get ${crystal.name}.`;
  }

  function mark({ tier = false } = {}) {
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === chosen?.id));
    for (const [name, button] of tierButtons) button.setAttribute('aria-pressed', String(tier && name === chosen?.tier));
    if (tier && chosen) shelf.dataset.tier = chosen.tier; else delete shelf.dataset.tier;
  }

  function choose(crystal, { tier = false, scroll = true } = {}) {
    const wasOpen = station.dataset.open === 'true';
    clearTimeout(emptied);
    settle();
    chosen = crystal;
    mark({ tier });
    station.dataset.open = 'true';
    card.inert = false;
    words.replaceChildren(...wordsOf(crystal));
    if (!calm.matches) [...words.children].forEach((node, i) => node.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 30 + i * 25, easing: EASE, fill: 'backwards' }));
    if (kit) draw(crystal, { t0: wasOpen ? 90 : 160 });
    else load().then(() => { if (chosen === crystal) { words.replaceChildren(...wordsOf(crystal)); draw(crystal); } });
    if (scroll) reach();
  }

  /** Brings the table on to the screen, where opening it would leave it below the fold. */
  function reach() {
    const box = station.getBoundingClientRect(), need = Math.min(380, innerHeight * 0.55);
    if (box.top + need <= innerHeight) return;
    scrollBy({ top: Math.min(box.top + need - innerHeight, box.top - 90), behavior: calm.matches ? 'instant' : 'smooth' });
  }

  function close() {
    if (!chosen) return;
    const was = chosen, held = station.contains(document.activeElement);
    settle();
    chosen = null;
    mark();
    station.dataset.open = 'false';
    card.inert = true;
    say.textContent = 'Closed.';
    if (held) buttons.get(was.id)?.focus({ preventScroll: true });
    clearTimeout(emptied);
    emptied = setTimeout(() => { benchBox.replaceChildren(); words.replaceChildren(); }, calm.matches ? 0 : 460);
  }

  // ---- the shelf --------------------------------------------------------------------------------------------------------
  shelf.append(...tiers.map((tier) => {
    const mine = crystals.filter((c) => c.tier === tier);
    const head = el('button', { class: 'xt-head', type: 'button', 'data-tier': tier, 'aria-pressed': 'false', 'aria-label': `${tierNames[tier]} crystals: ${word(mine.length)}` }, tierNames[tier]);
    head.addEventListener('click', () => choose(mine[0], { tier: true }));
    tierButtons.set(tier, head);
    return el('div', { class: 'group', 'data-group': tier }, head,
      el('div', { class: 'row' }, mine.map((crystal) => {
        const button = el('button', { type: 'button', 'data-crystal': crystal.id, 'aria-pressed': 'false', 'aria-label': `${crystal.name}, ${tierNames[crystal.tier]} crystal` },
          el('img', { class: 'pixel', src: crystal.art, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false' }));
        button.addEventListener('click', () => (chosen === crystal && !shelf.dataset.tier ? close() : choose(crystal)));
        buttons.set(crystal.id, button);
        return button;
      })));
  }));

  benchBox.addEventListener('click', (e) => {
    const through = e.target.closest('[data-chain]');
    if (through && byId.has(through.dataset.chain)) choose(byId.get(through.dataset.chain), { scroll: false });
  });
  words.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  for (const node of [shelf, station]) node.addEventListener('keydown', (e) => { if (e.key === 'Escape' && chosen) { e.preventDefault(); close(); } });

  // ---- arriving ---------------------------------------------------------------------------------------------------------
  if (!calm.matches && 'IntersectionObserver' in window) {
    const order = [...buttons.values()];
    for (const button of order) button.dataset.wait = '';
    const watch = new IntersectionObserver((seen) => {
      seen.filter((item) => item.isIntersecting).sort((a, b) => order.indexOf(a.target) - order.indexOf(b.target)).forEach(({ target }, i) => {
        watch.unobserve(target);
        delete target.dataset.wait;
        target.animate([{ opacity: 0, transform: 'translateY(12px) scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 45, easing: SPRING, fill: 'backwards' });
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.3 });
    for (const button of order) watch.observe(button);
  }
  whenSeen(shelf, () => load().then(() => { if (!chosen) benchBox.replaceChildren(benchOf(null)); }), '600px 0px');
  addEventListener('resize', () => { if (chosen) reserve(); });
  addEventListener('zc:duo', () => { measured = 0; words.style.minHeight = ''; if (chosen) reserve(); });
  document.fonts?.ready.then(() => { measured = 0; if (chosen) reserve(); });
}
