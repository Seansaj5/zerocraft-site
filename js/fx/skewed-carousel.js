// Skewed carousel: the pictures of the places, as a strip of cards that turn away in 3D either side of the one in
// front (the owner's SkewedCarousel, without React, motion or lucide). It sits above the front page's atlas as a
// preview: arrows, the rail, a drag, a flick or the arrow keys move it; the front card, pressed, takes you to that
// place in the atlas below and lights it. The pictures and names are the atlas's own (data/places.json), nothing new.

const chevron = (d) => `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function skewedCarousel(host, items, { start = 0, onOpen, label = 'The places, in pictures', thing = 'place', opens = 'see it in the list below' } = {}) {
  const root = Object.assign(document.createElement('div'), { className: 'fx-skew', tabIndex: 0 });
  root.setAttribute('role', 'group');
  root.setAttribute('aria-roledescription', 'carousel');
  root.setAttribute('aria-label', label);
  const view = Object.assign(document.createElement('div'), { className: 'fx-skew-view' });
  const strip = Object.assign(document.createElement('div'), { className: 'fx-skew-strip' });
  view.append(strip);
  const cards = items.map((item, i) => {
    const wrap = Object.assign(document.createElement('div'), { className: 'fx-skew-slot' });
    const card = Object.assign(document.createElement('button'), { type: 'button', className: 'fx-skew-card' });
    const img = Object.assign(document.createElement('img'), { src: item.src, alt: '', draggable: false, decoding: 'async' });
    const name = Object.assign(document.createElement('span'), { className: 'fx-skew-name', textContent: item.title });
    name.setAttribute('aria-hidden', 'true');   // the card's own label says the name
    if (item.tag) name.append(Object.assign(document.createElement('small'), { className: 'fx-skew-tag', textContent: item.tag }));
    card.append(img, name);
    card.addEventListener('click', () => { if (moved) return; if (i === at) onOpen?.(item, i); else go(i); });
    wrap.append(card);
    strip.append(wrap);
    return card;
  });
  const bar = Object.assign(document.createElement('div'), { className: 'fx-skew-bar' });
  const prev = Object.assign(document.createElement('button'), { type: 'button', className: 'fx-skew-arrow', innerHTML: chevron('M15 18l-6-6 6-6') });
  prev.setAttribute('aria-label', `Previous ${thing}`);
  const next = Object.assign(document.createElement('button'), { type: 'button', className: 'fx-skew-arrow', innerHTML: chevron('M9 18l6-6-6-6') });
  next.setAttribute('aria-label', `Next ${thing}`);
  const rail = Object.assign(document.createElement('div'), { className: 'fx-skew-rail' });
  rail.setAttribute('aria-hidden', 'true');
  const ticks = items.map((item, i) => {
    // A mark per place, pressable with a mouse or finger; the arrows and keys are the way for everyone else.
    const tick = Object.assign(document.createElement('span'), { className: 'fx-skew-tick' });
    tick.addEventListener('click', () => go(i));
    rail.append(tick);
    return tick;
  });
  prev.addEventListener('click', () => go(at - 1));
  next.addEventListener('click', () => go(at + 1));
  bar.append(prev, rail, next);
  root.append(view, bar);
  host.before(root);

  let at = -1;
  function go(i) {
    const to = Math.max(0, Math.min(items.length - 1, i));
    if (to === at) return;
    at = to;
    root.style.setProperty('--at', String(at));
    cards.forEach((card, n) => {
      const off = n - at;
      card.parentElement.style.setProperty('--off', String(off));
      card.classList.toggle('front', off === 0);
      card.tabIndex = off === 0 ? 0 : -1;
      card.setAttribute('aria-label', off === 0 ? `${items[n].title}: ${opens}` : `Show ${items[n].title}`);
      card.toggleAttribute('aria-current', off === 0);
    });
    ticks.forEach((tick, n) => tick.classList.toggle('on', n === at));
    prev.disabled = at === 0;
    next.disabled = at === items.length - 1;
  }
  go(start);

  root.addEventListener('keydown', (e) => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    go(at + d);
  });
  // A drag or a flick across the strip moves one card; a press that moved does not count as a click.
  let down = null, moved = false;
  view.addEventListener('pointerdown', (e) => { if (e.button === 0) { down = { x: e.clientX, t: performance.now() }; moved = false; } });
  view.addEventListener('pointermove', (e) => { if (down && Math.abs(e.clientX - down.x) > 8) moved = true; });
  const up = (e) => {
    if (!down) return;
    const dx = e.clientX - down.x, v = dx / Math.max(1, performance.now() - down.t);
    down = null;
    const thrown = dx + v * 80;
    if (Math.abs(thrown) >= 45) go(at + (thrown < 0 ? 1 : -1));
    setTimeout(() => { moved = false; }, 0);
  };
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', () => { down = null; });
  return { go, root };
}

/** The preview above the front page's atlas, once the atlas is drawn. */
// The builds round spawn, as models: each one drawn from the server's own build, its background cut away
// (img/spawn, from art/views). Names as the server's Wayfinder gives them. The atlas below already shows the places
// themselves, so this shows what is at spawn instead; the front card opens spawn's plan.
const SPAWN = [
  ['tree', 'The Christmas tree', 'The middle'], ['workshop', "Santa's Workshop", 'A gift every day'], ['rink', 'The ice rink', 'Skating'],
  ['toboggan', 'The toboggan run', 'A ride'], ['market', 'The market', 'Cocoa and music'], ['maze', 'The hedge maze', 'Get lost'],
  ['stable', 'The reindeer stable', 'Say hello'], ['globe', 'The snow globe', 'Shake it'], ['candy', 'The candy garden', 'Sweets'],
  ['snowballs', 'The snowball ring', 'A fight nobody loses'],
];

export function mountSpawnReel() {
  const list = document.querySelector('#places [data-places]');
  if (!list || document.querySelector('.fx-skew')) return;
  const { root } = skewedCarousel(list, SPAWN.map(([id, title, tag]) => ({ src: new URL(`../../img/spawn/${id}.png`, import.meta.url).href, title, tag, id })), {
    start: Math.floor(SPAWN.length / 2), label: 'Round spawn, in models', thing: 'build', opens: 'look inside spawn',
    onOpen: () => document.querySelector('[data-inside="spawn"]')?.click(),
  });
  root.classList.add('fx-skew-models');
}
