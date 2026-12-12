// How a relic or a crystal is got, shown happening.
//
// A thing that is crafted gets a crafting table: nine square slots on one calm surface, one arrow, and the slot it
// comes out in. Its ingredients settle into their squares one after another and the thing itself arrives, turning.
// A thing that is won, bought or found gets the same table with a different source in the grid's place: the boss that
// keeps it, the shop's ticket, the game's own present. The grid, the arrow and the way the ingredients land are
// exported, and the front page's crystal shelf draws its table with them (js/crystal-shelf.js, css/shelf.css).
//
// This file draws two things, and js/codex.js decides when (it owns the address, the history and what is inert):
//   craft.tile(entry)   the small bench inside an open entry's "How to get it", which fills itself in as it is first
//                       seen and opens the panel when pressed;
//   craft.open(entry, { from })   the panel itself, growing out of whatever was pressed (`from`).
// Inside the panel a crystal that is an ingredient is a link to its own recipe (js/codex.js calls open() again, and
// the way back is kept in a trail).
//
// The show is made only of animations that end where the page already is: with reduced motion none are started and
// the panel is simply there, and a press (or Enter) while they run finishes them all at once.
// The recipes are data/recipes.json (tools/export-recipes.mjs writes it from the plugin); the pictures of vanilla
// ingredients are img/items.
//
// The panel's showpiece (see "Restraint" in the look rules) is three quiet effects, all in js/fx/ and all off or still for
// anyone who asked for less motion: a few tiny sparks as each ingredient lands (sparks.js), a slow shader-card glow
// behind the thing that comes out, in its own colour (shader-card.js, fetched when a panel first opens), and the letters
// of its name rolling once and settling on the real name (glyph-lottery.js). The models in the panel turn slowly and
// can be dragged, like everywhere else in the Codex.
import { glyphLottery } from './fx/glyph-lottery.js';
import { colourOf, createSparks } from './fx/sparks.js';
import { mountModels } from './model-viewer.js';
import { countTo, still } from './speeding.js';

const EASE = 'cubic-bezier(.2, .7, .2, 1)';
const SVG = 'http://www.w3.org/2000/svg';
const ROWS = ['Row 1', 'Row 2', 'Row 3'], COLS = ['left', 'middle', 'right'];
// What pressing asks for, by how the thing is got.
const ASK = { recipe: 'See it made', boss: 'See how it is won', 'rare-drop': 'See how it drops', shop: 'See how it is sold', present: 'See how it is found', chosen: 'See how it chooses', plain: 'See how to get it' };
// One small drawing for each way: a crafting grid, a sword, a spark, a price tag, a present, a ring.
const GLYPH = {
  recipe: 'M3.5 3.5h17v17h-17zM9.2 3.5v17M14.8 3.5v17M3.5 9.2h17M3.5 14.8h17',
  boss: 'M20 4 9.5 14.5M6.6 11.9l5.5 5.5M8.4 15.6 4.6 19.4M20 4h-3.2M20 4v3.2',
  'rare-drop': 'M12 3c.6 5.4 3.6 8.4 9 9-5.4.6-8.4 3.6-9 9-.6-5.4-3.6-8.4-9-9 5.4-.6 8.4-3.6 9-9z',
  shop: 'M4 4h7.2l8.8 8.8-7.2 7.2L4 11.2zM8.3 7.6a.7.7 0 1 0 0 1.4.7.7 0 0 0 0-1.4z',
  present: 'M4.5 10.5h15v9.5h-15zM3.5 7h17v3.5h-17zM12 7v13M12 7c-1.6-3.6-5.2-3-4.6-.9.3 1 2.1 1.1 4.6.9zM12 7c1.6-3.6 5.2-3 4.6-.9-.3 1-2.1 1.1-4.6.9z',
  chosen: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
};
GLYPH.plain = GLYPH.chosen;
function svg(box, paths, cls) {
  const node = document.createElementNS(SVG, 'svg');
  node.setAttribute('viewBox', box);
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('focusable', 'false');
  node.setAttribute('class', cls);
  for (const [d, name] of paths) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    if (name) path.setAttribute('class', name);
    node.append(path);
  }
  return node;
}
const glyph = (kind) => svg('0 0 24 24', [[GLYPH[kind] ?? GLYPH.plain]], 'glyph');
const capital = (text) => text[0].toUpperCase() + text.slice(1);
// The game's own present (art/models/present.json), and its picture, which stands in until the model is drawn.
const PRESENT_ART = 'art/models/tex/crystal_present.png';
// The glow behind what comes out: slow and dim, in the thing's own colour. (js/fx/shader-card.js lists every option.)
const GLOW = { speed: 0.2, intensity: 0.8, bloom: 0.35, blur: 0.3, grain: 0.14, flash: 0, contours: 1.5, fade: 0.7, scale: 3, effectBoost: 0.45, positionY: 0, waveAmount: 0.08, branchIntensity: 0.8, body: 0.3, chroma: 1, opacity: 0.55, hueShift: 0.1, tiltStrength: 3, parallax: 0, hoverRise: 0.6, dpr: 3, minDpr: 2 };
let shaderModule = null;
/** js/fx/shader-card.js, fetched the first time a panel wants it (the front page, which shares this file, never does). */
const loadShader = () => (shaderModule ??= import('./fx/shader-card.js').catch(() => null));

// ---- the table, as both pages draw it ------------------------------------------------------------------------------

const plural = (name) => (/s$/.test(name) ? name : `${name}s`);

/** One square's ingredient, told from data/recipes.json: a vanilla item, or a crystal of the site's own (from `byId`). */
export function partsFrom(book, byId) {
  return (part) => {
    if (part.crystal) { const crystal = byId.get(part.crystal); return { crystal, name: crystal.name, one: crystal.name, many: plural(crystal.name), icon: crystal.art, pixel: true }; }
    const item = book.items[part.item];
    return { name: item.name, one: item.name.toLowerCase(), many: item.many, icon: item.icon, pixel: !item.block };
  };
}
/** Everything a recipe takes, most first: [{ n, name, ... }]. */
export function needsOf(recipe, partOf) {
  const count = new Map();
  for (const letter of recipe.rows.join('')) if (recipe.key[letter]) count.set(letter, (count.get(letter) ?? 0) + 1);
  return [...count].map(([letter, n]) => ({ n, ...partOf(recipe.key[letter]) })).sort((a, b) => b.n - a.n);
}
/**
 * The nine squares. `mini` is a picture only (the small bench in an entry). `chain` says what a crystal among them is:
 * "link" (the Codex: to its own recipe, and every item a button that names itself) or "button" (the front page: press
 * it for its table; the items are only named).
 */
export function gridOf(el, recipe, partOf, { mini = false, chain = 'link' } = {}) {
  const slots = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const part = recipe.key[recipe.rows[r]?.[c]];
      if (!part) { slots.push(el('span', { class: 'slot empty', 'aria-hidden': 'true' })); continue; }
      const what = partOf(part), where = `${ROWS[r]}, ${COLS[c]}`;
      const picture = el('img', { class: what.pixel ? 'ing pixel' : 'ing', src: what.icon, alt: '', decoding: 'async', draggable: 'false' });
      const shared = { 'data-r': String(r), 'data-c': String(c), 'data-name': what.name };
      const crystal = `${where}: ${what.name}, a crystal. See how to get it.`;
      if (mini) slots.push(el('span', { class: what.crystal ? 'slot filled crystal' : 'slot filled', ...shared }, picture));
      else if (what.crystal) {
        slots.push(chain === 'link'
          ? el('a', { class: 'slot filled crystal', href: `#${what.crystal.id}/recipe`, 'data-chain': what.crystal.id, 'aria-label': crystal, ...shared }, picture)
          : el('button', { class: 'slot filled crystal', type: 'button', 'data-chain': what.crystal.id, 'aria-label': crystal, ...shared }, picture));
      } else if (chain === 'link') slots.push(el('button', { class: 'slot filled', type: 'button', 'aria-label': `${where}: ${what.name}`, ...shared }, picture));
      else slots.push(el('span', { class: 'slot filled', role: 'img', 'aria-label': `${where}: ${what.name}`, title: what.name, ...shared }, picture));
    }
  }
  return el('div', { class: 'grid', 'data-source': true, role: mini ? null : 'group', 'aria-label': mini ? null : 'The crafting grid' }, slots);
}
/** The one arrow from what goes in to what comes out. */
export function arrowOf() {
  return svg('0 0 24 24', [['M4 12h15M13 6l6 6-6 6']], 'bench-arrow');
}
/**
 * The ingredients of the grid in `bench` come to their squares one after another. `run(node, frames, options)` starts
 * each one; `from(row, column)` is where it starts; `onLand(slot, ms)` hears when each is nearly down (ms from now).
 * Returns when the last one has landed (ms from now).
 */
export function landIn(bench, run, { t0 = 0, gap = 25, fall = 280, easing = EASE, from = () => 'translate(0, -16%) scale(1.06)', onLand = null } = {}) {
  const filled = [...bench.querySelectorAll('.slot.filled')];
  filled.forEach((slot, i) => {
    run(slot.querySelector('.ing'), [
      { opacity: 0, transform: from(Number(slot.dataset.r), Number(slot.dataset.c)) },
      { opacity: 1, offset: 0.4 },
      { opacity: 1, transform: 'none' },
    ], { duration: fall, delay: t0 + i * gap, easing });
    onLand?.(slot, t0 + i * gap + fall * 0.8);   // (when it is nearly down: ms from now)
  });
  return t0 + Math.max(0, filled.length - 1) * gap + fall;
}

/**
 * `host` is the panel's element in codex.html. The rest is what js/codex.js already knows: its element builder and
 * its pictures, the entries by id, the tier lights, and the book of recipes.
 */
export function createCraft({ host, el, lit, artOf, lightOf, rankOf, tierLine, labels, calm, fine, book, byId, entries, heads, bossLight, placeLine, layout, onPulled }) {
  const $ = (selector, root = host) => root.querySelector(selector);
  const $$ = (selector, root = host) => [...root.querySelectorAll(selector)];
  const sheet = $('[data-craft-sheet]'), bar = $('[data-craft-bar]'), scroller = $('[data-craft-scroller]');
  const benchBox = $('[data-craft-bench]'), words = $('[data-craft-words]'), up = $('[data-craft-up]'), more = $('[data-craft-more]'), say = $('[data-craft-say]');

  let now = null;        // the entry whose panel is showing
  let trail = [];        // what it was reached through: a relic, then one of the crystals it takes
  let opener = null;     // what had the focus before it opened
  let running = [];      // the animations of the show
  let closing = 0, turn = 0;
  let counting = [];     // the numbers on their way up (js/speeding.js): [element, what it says at the end]
  const fx = { card: null, reels: null, sparks: null, token: 0, lands: 0 };   // the three quiet effects (below)

  // ---- what a thing takes, and where it comes from -------------------------------------------------------------------

  const has = (entry) => !!entry && entry.kind !== 'boss' && !!entry.obtain;
  const recipeOf = (entry) => (entry.obtain.kind === 'recipe' ? book.recipes[entry.id] ?? null : null);
  const keeperOf = (entry) => entries.find((other) => other.kind === 'boss' && other.drops.includes(entry.name)) ?? null;
  /** Which bench a thing gets: its way of being got, or "plain" (just the words) where the data cannot show more. */
  function kindOf(entry) {
    const kind = entry.obtain.kind;
    if (kind === 'recipe') return recipeOf(entry) ? 'recipe' : 'plain';
    if (kind === 'boss' || kind === 'rare-drop') return keeperOf(entry) ? kind : 'plain';
    return ['shop', 'present', 'chosen'].includes(kind) ? kind : 'plain';
  }
  const partOf = partsFrom(book, byId);
  const needs = (recipe) => needsOf(recipe, partOf);
  const amount = (need) => `${need.n} ${need.n === 1 ? need.one : need.many}`;
  /** The grid read out, a row at a time. */
  function rowsText(recipe) {
    return ROWS.map((row, r) => `${row}: ${COLS.map((_, c) => { const part = recipe.key[recipe.rows[r]?.[c]]; return part ? partOf(part).one : 'nothing'; }).join(', ')}.`).join(' ');
  }
  /** What the words of how a thing is sold say about its price and its hours, in their own words, or nothing. */
  function shopFacts(text) {
    const price = /\bfor ((?:about |around )?\d[\d,.]* [a-z][a-z ]*?)(?=[.,;]|$)/i.exec(text)?.[1];
    const when = /\b((?:once|twice) a (?:day|week)[^.]*?)(?=,? for \d|\.|$)/i.exec(text)?.[1];
    return { price, when: when && capital(when), command: /\/[a-z]+/.exec(text)?.[0] ?? '/shop' };
  }
  const oddsOf = (text) => { const hit = /(\d+(?:\.\d+)?)\s?%/.exec(text); return hit ? Number(hit[1]) : null; };
  const theName = (name) => name.replace(/^The /, 'the ');

  // ---- the bench: where it comes from, an arrow, and the slot it arrives in --------------------------------------------

  /** What stands in the grid's place for a thing that is not crafted. */
  function sourceOf(entry, kind, { mini }) {
    if (kind === 'boss' || kind === 'rare-drop') {
      const boss = keeperOf(entry), odds = kind === 'rare-drop' ? oddsOf(entry.obtain.text) : null;
      const face = mini || !heads[boss.id]
        ? el('span', { class: 'source-art art' }, lit(boss.art, '', { eager: !mini }))
        : el('div', { class: 'source-model', 'data-model': `boss/${boss.id}`, 'data-model-ground': 'off', 'data-model-tint': bossLight, 'data-model-size': '1.04' }, el('div', { class: 'fallback art' }, lit(boss.art, '', { eager: true })));
      return el('div', { class: 'source keeper', 'data-source': true },
        el('div', { class: 'source-in' }, face),
        odds && odds < 100 ? el('span', { class: 'odds', 'aria-hidden': 'true' }, `${odds}%`) : null);
    }
    if (kind === 'shop') {
      const facts = shopFacts(entry.obtain.text);
      // The ticket is real text in the panel; in the small bench it is only a drawing (the words are beside it).
      return el('div', { class: 'source ticket', 'data-source': true, 'aria-hidden': mini ? 'true' : null },
        el('b', { class: 'ticket-top' }, facts.command),
        el('span', { class: 'ticket-stub' }, facts.price ?? 'Type it in game'));
    }
    if (kind === 'present') {
      // The game's own present: its model in the panel (turning, draggable), its picture, large and pixelated, until the
      // model is drawn and in the small bench. In the small bench it is only a drawing (the words are beside it).
      const picture = el('img', { class: 'pixel', src: PRESENT_ART, alt: mini ? '' : 'A present', decoding: 'async', draggable: 'false' });
      const face = mini
        ? el('span', { class: 'source-art gift-art' }, picture)
        : el('div', { class: 'source-model gift-model', 'data-model': 'present', 'data-model-ground': 'off', 'data-model-size': '1.04' }, el('div', { class: 'fallback art' }, picture));
      return el('div', { class: 'source gift', 'data-source': true, 'aria-hidden': mini ? 'true' : null }, el('div', { class: 'source-in' }, face));
    }
    return el('div', { class: 'source lone', 'data-source': true, 'aria-hidden': 'true' }, glyph(kind));
  }

  function resultOf(entry, { mini }) {
    const { src, pixel } = artOf(entry);
    const inner = mini
      ? el('span', { class: 'result-art' }, el('img', { class: 'pixel', src: entry.art, alt: '', decoding: 'async', draggable: 'false' }))
      : el('div', { class: 'result-model', 'data-model': entry.model || null, 'data-model-ground': 'off', 'data-model-tint': lightOf(entry), 'data-model-size': '1.06' }, el('div', { class: 'fallback art' }, lit(src, '', { pixel, eager: true })));
    return el('div', { class: 'result' }, el('div', { class: 'result-in' }, inner));
  }

  /** The whole bench for an entry, small (in an entry's "How to get it") or full (in the panel). */
  function benchOf(entry, { mini = false } = {}) {
    const kind = kindOf(entry), recipe = recipeOf(entry);
    const source = kind === 'recipe' ? gridOf(el, recipe, partOf, { mini }) : sourceOf(entry, kind, { mini });
    return el('div', { class: mini ? 'bench mini' : 'bench', 'data-kind': kind }, el('i', { class: 'surface', 'aria-hidden': 'true' }), source, arrowOf(), resultOf(entry, { mini }));
  }

  // ---- the show ------------------------------------------------------------------------------------------------------
  // Every animation here runs from somewhere to where the page already is, and holds its first frame until its turn
  // comes (fill: backwards). So stopping them all, or never starting them, leaves the finished bench.

  /**
   * Starts the bench's animations and returns them (with `ready` on the list: when the thing comes out, ms from now). `t0`
   * is when the first ingredient sets off; `quick` is the small bench; `sparks` (the panel's) is told where each lands.
   */
  function choreograph(bench, { t0 = 0, quick = false, sparks = null } = {}) {
    const list = [];
    const run = (node, frames, options) => { if (node) list.push(node.animate(frames, { fill: 'backwards', ...options })); };
    const kind = bench.dataset.kind, k = quick ? 0.8 : 1;
    let ready;   // when the source is whole and the arrow can show

    if (kind === 'recipe') ready = landIn(bench, run, { t0, gap: 25 * k, fall: 280 * k, onLand: sparks ? (slot, ms) => sparks.emit(ms, () => spotOf(slot, bench)) : null });
    else {
      const source = $('[data-source]', bench);
      run($('.source-in, .ticket-top, .glyph', source), [{ opacity: 0, transform: 'scale(.95)' }, { opacity: 1, transform: 'none' }], { duration: 320 * k, delay: t0 + 40, easing: EASE });
      run($('.odds', source), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260 * k, delay: t0 + 220 * k, easing: EASE });
      run($('.ticket-stub', source), [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260 * k, delay: t0 + 180 * k, easing: EASE });
      ready = t0 + 400 * k;
    }

    // (Where the bench stands up the arrow is turned by CSS's own `rotate`, so this slide points the same way.)
    run($('.bench-arrow', bench), [{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 250 * k, delay: ready - 80, easing: EASE });
    run($('.result-in', bench), [{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 320 * k, delay: ready, easing: EASE });
    list.ready = ready;
    return list;
  }

  // ---- the three quiet effects: sparks as the parts land, a glow behind what comes out, the name rolling ----------------
  // Each is its own module in js/fx/, drawn by its own clock (not by the Web Animations above), and each has an end that
  // is where the page already is: sparks leave nothing, the reels give the heading back as plain text, and the glow only
  // ever sits behind. skip() and stop() bring them to that end; with reduced motion none is started but the glow, as one
  // still frame.

  /** Where a spark leaves from: the middle of an ingredient's square (in the bench's own pixels), in that ingredient's colour. */
  function spotOf(slot, bench) {
    const at = slot.getBoundingClientRect(), box = bench.getBoundingClientRect();
    return { x: at.left - box.left + at.width / 2, y: at.top - box.top + at.height / 2, color: colourOf(slot.querySelector('.ing'), lightOf(now)) };
  }
  /** The glow behind the made thing, in its light. It rises when the thing lands (`fx.lands`, on the clock of performance.now). */
  function mountGlow(bench, { still }) {
    const result = $('.result', bench), token = ++fx.token, color = lightOf(now);
    if (!result) return;
    loadShader().then((module) => {
      if (!module || token !== fx.token || !result.isConnected) return;
      const card = module.shaderCard(result, { ...GLOW, color, reduced: still, intro: still ? false : 'wait', listen: result });
      if (!card) return;
      fx.card = card;
      if (!still) card.replay({ delay: Math.max(0, fx.lands - performance.now()) });
    });
  }
  /** Everything an effect still has to do is done at once (a press, closing, the next panel). The glow is left to its own end. */
  function fxStop() {
    fx.reels?.finish();
    fx.reels = null;
    fx.sparks?.stop();
    fx.card?.hurry();
  }
  /** And all of it taken away: the bench is going. */
  function fxClear() {
    fxStop();
    fx.sparks?.destroy();
    fx.sparks = null;
    fx.card?.destroy();
    fx.card = null;
    fx.token++;
  }

  /** The numbers of the words run up as the ingredients land; settle() leaves them said, whatever stopped them. */
  function count(duration) {
    for (const node of $$('[data-count-to]')) {
      counting.push([node, node.textContent]);
      countTo(node, Number(node.dataset.countTo), { duration, maxBlur: 7, suffix: node.dataset.suffix ?? '' });
    }
  }
  function settle() {
    for (const [node, text] of counting) { still(node); node.textContent = text; }
    counting = [];
  }

  const rectOf = (from) => {
    if (!from) return null;
    const box = from.getBoundingClientRect ? from.getBoundingClientRect() : from;
    return box.width > 1 && box.height > 1 && box.bottom > 0 && box.top < window.innerHeight ? box : null;
  };
  /** How to get from where the bench's source lies to `origin`: the start of its flight out of whatever was pressed. */
  function flightFrom(origin) {
    const source = $('[data-source]', benchBox);
    if (!origin || !source) return null;
    const box = source.getBoundingClientRect();
    if (box.width < 2) return null;
    const scale = Math.max(0.06, Math.min(1, origin.width / box.width));
    return { node: source, transform: `translate(${(origin.left + origin.width / 2 - box.left - box.width / 2).toFixed(1)}px, ${(origin.top + origin.height / 2 - box.top - box.height / 2).toFixed(1)}px) scale(${scale.toFixed(4)})` };
  }

  function play(origin, { first }) {
    stop();
    const bench = $('.bench', benchBox);
    if (calm.matches) { mountGlow(bench, { still: true }); host.dataset.state = 'ready'; return; }
    host.dataset.state = 'playing';
    const mine = ++turn, list = [];
    const run = (node, frames, options) => { if (node) list.push(node.animate(frames, { fill: 'backwards', ...options })); };
    const flight = flightFrom(origin);
    if (first) {
      run(host, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
      if (layout() === 'sheet') run(sheet, [{ transform: 'translateY(9%)' }, { transform: 'none' }], { duration: 420, easing: EASE });
    }
    run($('.surface', bench), [{ opacity: 0 }, { opacity: 1 }], { duration: 280, delay: first ? 100 : 0, easing: 'ease-out' });
    // The source grows out of what was pressed; with nothing to grow from, it simply steps forward.
    if (flight) run(flight.node, [{ transform: flight.transform, opacity: 0.2 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 440, easing: EASE });
    else run($('[data-source]', benchBox), [{ transform: 'scale(.84)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: EASE });
    // The name is not seen until it rolls (below); the rest of the words step in as they always did.
    const name = $('#craft-name', words);
    fx.reels = glyphLottery(name, { accent: lightOf(now) });
    [...words.children].forEach((node, i) => { if (!(fx.reels && node.contains(name))) run(node, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 80 + i * 25, easing: EASE }); });
    run($('.craft-caption', benchBox), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 450 });
    if (bench.dataset.kind === 'recipe') fx.sparks = createSparks(bench, { count: 4 });
    const show = choreograph(bench, { t0: 100, sparks: fx.sparks });
    list.push(...show);
    running = list;
    count(500);
    // The thing comes out at `show.ready`: the name starts to roll just before, and the glow rises as it lands.
    fx.lands = performance.now() + show.ready;
    fx.reels?.spin({ delay: show.ready - 60 });
    mountGlow(bench, { still: false });
    Promise.all([...list.map((a) => a.finished), fx.reels?.done]).then(() => { if (turn === mine) host.dataset.state = 'ready'; }, () => {});
  }
  /** Straight to the end: everything lands at once. */
  function skip() {
    if (host.dataset.state !== 'playing') return false;
    for (const a of running) { try { a.finish(); } catch { /* already over */ } }
    settle();
    fx.lands = performance.now();
    fxStop();
    host.dataset.state = 'ready';
    return true;
  }
  function stop() {
    turn++;
    for (const a of running) a.cancel();
    running = [];
    settle();
    fxStop();
  }

  // ---- the words beside the bench --------------------------------------------------------------------------------------

  /** "15,000 candy canes" with its number one that can run up. */
  function counted(text) {
    const hit = /^(\D*?)(\d{1,3}(?:,\d{3})+|\d{3,})(.*)$/s.exec(text);
    return hit ? [hit[1], el('span', { 'data-count-to': hit[2].replaceAll(',', '') }, hit[2]), hit[3]] : text;
  }

  function wordsOf(entry, { beneath }) {
    const kind = kindOf(entry), recipe = recipeOf(entry), boss = kind === 'boss' || kind === 'rare-drop' ? keeperOf(entry) : null;
    const parts = [
      el('p', { class: 'tier' }, tierLine(entry)),
      el('h2', { id: 'craft-name', tabindex: '-1' }, entry.name),
      el('div', { class: 'craft-how' }, el('b', {}, labels[entry.obtain.kind] ?? 'In the world'), el('p', {}, entry.obtain.text)),
    ];
    if (recipe) {
      parts.push(
        el('section', { class: 'craft-part', 'aria-labelledby': 'craft-needs' }, el('h3', { id: 'craft-needs' }, 'You need'),
          el('ul', { class: 'needs' }, needs(recipe).map((need) => {
            const picture = el('img', { class: need.pixel ? 'pixel' : null, src: need.icon, alt: '', width: 28, height: 28, decoding: 'async' });
            const text = [el('b', { 'data-count-to': String(need.n) }, String(need.n)), ` ${need.n === 1 ? need.one : need.many}`];
            return el('li', {}, need.crystal
              ? el('a', { href: `#${need.crystal.id}/recipe`, 'data-chain': need.crystal.id, 'aria-label': `${amount(need)}. See how to get it.` }, picture, el('span', {}, text))
              : el('span', { class: 'need' }, picture, el('span', {}, text)));
          }))),
        el('p', { class: 'sr' }, rowsText(recipe)),
        el('p', { class: 'craft-tip' }, el('code', {}, '/recipes'), ' in game shows every recipe.'));
    }
    if (boss) {
      const odds = kind === 'rare-drop' ? oddsOf(entry.obtain.text) : null;
      parts.push(el('section', { class: 'craft-part', 'aria-labelledby': 'craft-fight' }, el('h3', { id: 'craft-fight' }, 'The fight'),
        el('div', {},
          odds ? el('p', { class: 'craft-figure' }, el('b', { 'data-count-to': String(odds), 'data-suffix': '%' }, `${odds}%`), ' of wins') : null,
          el('b', {}, `Defeat ${theName(boss.name)}`),
          el('p', {}, `${boss.home}. ${placeLine(boss.home)}`),
          boss.notes?.length ? el('ul', { class: 'craft-notes' }, boss.notes.map((note) => el('li', {}, note))) : null,
          el('a', { class: 'more', href: `#${boss.id}`, 'data-craft-entry': boss.id }, `Meet ${theName(boss.name)}`))));
    }
    if (kind === 'shop') {
      const facts = shopFacts(entry.obtain.text);
      const rows = [['Where', facts.command], ['Price', facts.price], ['When', facts.when]].filter(([, value]) => value);
      parts.push(el('section', { class: 'craft-part', 'aria-labelledby': 'craft-shop' }, el('h3', { id: 'craft-shop' }, 'The shop'),
        el('dl', { class: 'craft-facts' }, rows.map(([name, value]) => el('div', {}, el('dt', {}, name), el('dd', {}, counted(value)))))));
    }
    parts.push(el('p', { class: 'craft-acts' }, el('a', { class: beneath === entry ? 'btn quiet' : 'btn', href: `#${entry.id}`, 'data-craft-entry': entry.id }, beneath === entry ? 'Back to its entry' : 'Everything about it')));
    return parts.filter(Boolean);
  }

  const POINT = { recipe: fine.matches ? 'Point at a square to see what goes in it.' : 'Tap a square to see what goes in it.' };
  function captionOf(entry) {
    const kind = kindOf(entry), boss = kind === 'boss' || kind === 'rare-drop' ? keeperOf(entry) : null;
    return POINT[kind] ?? (boss ? `${boss.name}, in ${theName(boss.home)}` : '');
  }

  // ---- the panel -------------------------------------------------------------------------------------------------------

  /**
   * Opens the panel on `entry`, or changes the one it shows. `from` is the element (or its box) it grows out of;
   * `beneath` is the entry open under it, if any; `back` says this is a step back along the trail, not a step on.
   */
  function open(entry, { from = null, beneath = null, back = false, focus = true } = {}) {
    if (!has(entry)) return false;
    const first = host.dataset.open !== 'true';
    clearTimeout(closing);
    for (const a of [host, sheet, benchBox].flatMap((node) => node.getAnimations())) a.cancel();
    const origin = rectOf(from);
    if (first) { opener = document.activeElement; trail = []; } else if (now && now !== entry && !back) trail.push(now);
    if (back) { const at = trail.lastIndexOf(entry); if (at >= 0) trail.length = at; }
    now = entry;
    const kind = kindOf(entry);
    host.dataset.kind = kind;
    host.style.setProperty('--tier', lightOf(entry));
    host.style.setProperty('--rank', rankOf(entry));
    const caption = el('p', { class: 'craft-caption', 'data-craft-caption': true, 'aria-hidden': 'true' }, captionOf(entry));
    fxClear();
    benchBox.replaceChildren(benchOf(entry), caption);
    words.replaceChildren(...wordsOf(entry, { beneath }));
    const before = trail.at(-1);
    up.hidden = !before;
    if (before) { up.replaceChildren(el('span', { 'aria-hidden': 'true' }), before.name); up.setAttribute('aria-label', `Back to ${before.name}`); }
    // The way on to the thing's entry, in reach at the top whatever is scrolled (not offered over that very entry).
    if (more) { more.hidden = beneath === entry; more.setAttribute('href', `#${entry.id}`); more.dataset.craftEntry = entry.id; more.setAttribute('aria-label', `Everything about ${entry.name}`); }
    host.dataset.open = 'true';
    scroller.scrollTop = 0;
    sheet.style.transform = '';
    mountModels(benchBox);
    if (focus) host.focus({ preventScroll: true });
    say.textContent = kind === 'recipe' ? `The recipe for ${entry.name}.` : `How to get ${entry.name}.`;
    play(origin, { first });
    return true;
  }

  /**
   * Puts the panel away. It shrinks back toward `to` (what it grew out of) where that is still on the screen.
   * `instant` skips the way out; `quiet` leaves the focus where it is. Returns what should have the focus back.
   */
  function close({ instant = false, quiet = false, to = null } = {}) {
    if (host.dataset.open !== 'true') return null;
    const back = opener;
    stop();
    now = null; trail = []; opener = null;
    const gone = () => {
      host.dataset.open = 'false';
      host.removeAttribute('data-state');
      for (const a of [host, sheet, benchBox].flatMap((node) => node.getAnimations({ subtree: true }))) a.cancel();
      fxClear();
      benchBox.replaceChildren();   // and with it the models, and their WebGL contexts
      words.replaceChildren();
      sheet.style.transform = '';
    };
    clearTimeout(closing);
    if (instant || calm.matches) gone();
    else {
      host.dataset.open = 'closing';
      const flight = flightFrom(rectOf(to ?? back));
      if (flight) flight.node.animate([{ transform: 'none', opacity: 1 }, { transform: flight.transform, opacity: 0 }], { duration: 250, easing: 'cubic-bezier(.5, 0, .8, .4)', fill: 'forwards' });
      host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease-in', fill: 'forwards' });
      closing = setTimeout(gone, 250);
    }
    if (!quiet && back?.isConnected && back.getClientRects().length) back.focus({ preventScroll: true });
    return back;
  }

  // The name of what is in a square, under the grid: for whatever the pointer is on, was pressed, or has the focus.
  const nameSlot = (e) => {
    const slot = e.target.closest?.('.slot.filled'), caption = $('[data-craft-caption]');
    if (slot && caption) { caption.textContent = slot.dataset.name; caption.classList.add('named'); }
  };
  benchBox.addEventListener('pointerover', nameSlot);
  benchBox.addEventListener('pointerdown', nameSlot);
  benchBox.addEventListener('focusin', nameSlot);
  benchBox.addEventListener('pointerleave', () => { const caption = $('[data-craft-caption]'); if (caption && now && fine.matches) { caption.textContent = captionOf(now); caption.classList.remove('named'); } });

  // A press while the show runs is "get on with it": everything lands, and the press does nothing else. (The way out still works.)
  host.addEventListener('click', (e) => {
    // (A press on something that leads somewhere is let through: it ends the show its own way.)
    if (host.dataset.state !== 'playing' || e.target.closest('[data-craft-close], [data-craft-up], [data-craft-entry], [data-chain]')) return;
    e.preventDefault(); e.stopPropagation();
    skip();
  }, true);

  // On a phone the panel is a sheet, and a sheet is put away by pulling it down: by its top edge always, and by
  // anywhere on it while it is scrolled to its top.
  let pull = null;
  const drag = (dy) => { sheet.style.transform = dy > 0 ? `translateY(${dy.toFixed(1)}px)` : ''; };
  const release = (dy, since, clean) => {
    const quick = dy / Math.max(1, performance.now() - since) > 0.6;
    if (clean && (dy > 120 || (quick && dy > 36))) {
      const away = sheet.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(100%)' }], { duration: calm.matches ? 0 : 220, easing: 'ease-in', fill: 'forwards' });
      const done = () => { onPulled(); away.cancel(); sheet.style.transform = ''; };
      away.finished.then(done, done);
      return;
    }
    if (!calm.matches && dy > 0) sheet.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 280, easing: EASE });
    sheet.style.transform = '';
  };
  bar.addEventListener('pointerdown', (e) => {
    if (layout() !== 'sheet' || !now || e.target.closest('button, a')) return;
    pull = { id: e.pointerId, y: e.clientY, at: performance.now(), dy: 0 };
    try { bar.setPointerCapture(e.pointerId); } catch { /* gone */ }
  });
  bar.addEventListener('pointermove', (e) => { if (pull && e.pointerId === pull.id) { pull.dy = Math.max(0, e.clientY - pull.y); drag(pull.dy); } });
  const endPull = (e, clean) => { if (!pull || e.pointerId !== pull.id) return; const { dy, at } = pull; pull = null; release(dy, at, clean); };
  bar.addEventListener('pointerup', (e) => endPull(e, true));
  bar.addEventListener('pointercancel', (e) => endPull(e, false));
  let touch = null;
  scroller.addEventListener('touchstart', (e) => {
    touch = layout() === 'sheet' && now && e.touches.length === 1 && scroller.scrollTop <= 0 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, at: performance.now(), dy: 0, held: false } : null;
  }, { passive: true });
  scroller.addEventListener('touchmove', (e) => {
    if (!touch) return;
    const dx = e.touches[0].clientX - touch.x, dy = e.touches[0].clientY - touch.y;
    if (!touch.held) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      // Up, or sideways, is not a pull: the page scrolls as it would.
      if (dy <= 0 || Math.abs(dx) > dy || scroller.scrollTop > 0) { touch = null; return; }
      touch.held = true;
    }
    if (e.cancelable) e.preventDefault();
    touch.dy = Math.max(0, dy);
    drag(touch.dy);
  }, { passive: false });
  const endTouch = (clean) => { if (!touch) return; const { dy, at, held } = touch; touch = null; if (held) release(dy, at, clean); };
  scroller.addEventListener('touchend', () => endTouch(true));
  scroller.addEventListener('touchcancel', () => endTouch(false));

  // ---- the small bench in an open entry ---------------------------------------------------------------------------------

  // A small bench fills itself in the first time it is properly on the screen.
  const watcher = 'IntersectionObserver' in window ? new IntersectionObserver((seen) => {
    for (const item of seen) {
      if (!item.isIntersecting) continue;
      watcher.unobserve(item.target);
      const bench = $('.bench', item.target);
      item.target.removeAttribute('data-wait');
      if (bench && !calm.matches) choreograph(bench, { t0: 260, quick: true });
    }
  }, { threshold: 0.55 }) : null;

  /** The body of an entry's "How to get it": a small bench that opens the panel. */
  function tile(entry) {
    const kind = kindOf(entry);
    const button = el('button', { class: 'tile', type: 'button', 'data-craft-open': entry.id, 'data-kind': kind, 'data-wait': watcher && !calm.matches ? true : null },
      el('span', { class: 'tile-bench', 'aria-hidden': 'true' }, benchOf(entry, { mini: true })),
      el('span', { class: 'more' }, ASK[kind]));
    watcher?.observe(button);
    return button;
  }

  host.hidden = false;
  host.dataset.open = 'false';
  return {
    has, kindOf, tile, open, close, skip,
    isOpen: () => host.dataset.open === 'true',
    playing: () => host.dataset.state === 'playing',
    current: () => now,
    /** The entry one step back along the trail (the relic a crystal's recipe was reached from), or null. */
    before: () => trail.at(-1) ?? null,
    /** What a part of the bench or the words is, for tests and for js/codex.js: where the source lies now. */
    sourceBox: () => $('[data-source]', benchBox)?.getBoundingClientRect() ?? null,
  };
}
