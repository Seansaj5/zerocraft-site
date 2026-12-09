// The inside of a place: what a card in the home page's Places section opens. Every place but the Ski Resort (which
// has its trail map, js/ski-map.js) has a plan of itself with its roof off, drawn by tools/inside.mjs out of the
// plugin's own builders, and a list of what is marked on it: where the boss is woken, where the fight is, the
// chests, the way in. The data is data/inside/<place>.json and the pictures are in img/inside; neither is fetched
// until a view is opened.
//
//   mountInside({ places, links })   `places` are the entries of data/places.json that have a view; `links` maps a
//                                    place's id to the link on its card. Returns { open(id), close(), isOpen() }.
//
// It is one layer for all of them, made the first time one is asked for, and it behaves as the trail map does: a
// panel on a desk, a sheet on a phone, and on an open foldable the plan and the list on the left screen and the
// words on the right. Its address is index.html#place/<id>; Escape, the cross, a tap outside, a pull down on a
// phone, or the browser's Back closes it, and the card gets the focus back.
//
// A mark on the plan answers a tap or a click; the list under it is the keyboard's way to the same things, and a
// screen reader's. Choosing a stop draws the plan in on it; "Whole plan" (or a tap on bare plan) draws back out.
// With reduced motion nothing moves by itself: the view opens and closes at once and the plan jumps instead of gliding.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.2, .7, .2, 1)';
const HASH = '#place/';
const NS = 'http://www.w3.org/2000/svg';
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** What a stop is, as the small sign beside its name. */
const SIGNS = { relic: '◆', fight: '◎', chest: '▣', way: '↗', ride: '◐', gift: '✦', sight: '○', thing: '■' };
const REACH = 26;      // how near a mark a tap has to land, in pixels
const CLOSEST = 2.3;   // how far in the plan is drawn on one small thing

function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'style') node.style.cssText = value; else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== false && kid !== undefined));
  return node;
}
function svg(tag, attrs = {}) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== false && value != null) node.setAttribute(key, value);
  return node;
}
const placeInHash = (hash = location.hash) => (hash.startsWith(HASH) ? decodeURIComponent(hash.slice(HASH.length)) : null);

export function mountInside({ places, links }) {
  const root = document.documentElement, byPlace = new Map(places.map((place) => [place.id, place]));
  const loaded = new Map();   // place id -> a promise of its data
  const load = (place) => {
    if (!loaded.has(place.id)) loaded.set(place.id, fetch(place.inside).then((r) => { if (!r.ok) throw new Error(`${place.inside}: ${r.status}`); return r.json(); }));
    return loaded.get(place.id);
  };

  let layer = null, sheet = null, scrim = null, title = null, kicker = null, stage = null, frame = null, plan = null, picture = null, shapes = null, spotsBox = null;
  let viewsBox = null, whole = null, hint = null, detail = null, list = null, scroller = null, words = null;
  let place = null, data = null, view = null, chosen = null, zoomed = false;
  let opener = null, pushed = false, inerted = [], turn = 0;
  let buttons = new Map(), spots = [];
  const isOpen = () => layer?.dataset.open === 'true';
  const isSheet = () => getComputedStyle(sheet).getPropertyValue('--sheet').trim() === '1';

  function make() {
    title = el('h2', { id: 'in-title', tabindex: '-1' });
    kicker = el('p', { class: 'how' }, 'Inside');
    const shut = el('button', { class: 'ski-x', type: 'button' }, el('span', { class: 'sr' }, 'Close this view'), el('i', { 'aria-hidden': 'true' }), el('i', { 'aria-hidden': 'true' }));
    const top = el('header', { class: 'ski-top' }, el('span', { class: 'ski-grab', 'aria-hidden': 'true' }), el('div', { class: 'ski-name' }, kicker, title), shut);

    picture = el('img', { class: 'in-pic', alt: '', draggable: 'false', decoding: 'async' });
    shapes = svg('svg', { class: 'in-shapes', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' });
    spotsBox = el('span', { class: 'in-spots', 'aria-hidden': 'true' });
    plan = el('div', { class: 'in-plan' }, picture, shapes, spotsBox);
    frame = el('div', { class: 'in-frame' }, plan);
    viewsBox = el('div', { class: 'in-views', role: 'group', 'aria-label': 'Which plan', hidden: true });
    whole = el('button', { class: 'in-whole', type: 'button', hidden: true }, 'Whole plan');
    hint = el('p', { class: 'ski-hint', 'aria-hidden': 'true' });
    stage = el('div', { class: 'ski-stage in-stage', role: 'group' }, frame, viewsBox, whole, hint);

    detail = el('article', { class: 'ski-detail', 'aria-live': 'polite' });
    words = el('div', { class: 'ski-words in-words' }, detail);
    list = el('ul', { class: 'ski-stops in-stops' });
    scroller = el('div', { class: 'ski-scroll in-scroll' }, words, list);
    sheet = el('section', { class: 'ski-sheet in-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'in-title', tabindex: '-1' }, top, stage, scroller);
    scrim = el('div', { class: 'ski-scrim' });
    layer = el('div', { class: 'ski-layer in-layer', 'data-in-layer': true, hidden: true }, scrim, sheet);
    document.body.append(layer);

    shut.addEventListener('click', () => close());
    scrim.addEventListener('click', () => close());
    scrim.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
    whole.addEventListener('click', () => { choose(null); title.focus({ preventScroll: true }); });
    frame.addEventListener('click', onPlan);
    picture.addEventListener('load', () => { plan.dataset.drawn = 'true'; aim(false); });
    mountPull(top);
    document.addEventListener('keydown', onKey);
  }

  // ---- one place ----

  /** Fills the layer for a place whose data has come. */
  function show(found) {
    data = found;
    stage.setAttribute('aria-label', `${data.seen} Choose from the list for what is there.`);
    hint.textContent = 'Tap a mark';
    viewsBox.replaceChildren(...(data.views.length > 1 ? data.views.map((v) => {
      const button = el('button', { type: 'button', 'aria-pressed': 'false', 'data-view': v.id }, v.name);
      button.addEventListener('click', () => { if (chosen && !(v.id in chosen.at)) choose(null); setView(v.id); });
      return button;
    }) : []));
    viewsBox.hidden = data.views.length < 2;
    buttons = new Map();
    list.replaceChildren(...data.stops.map((stop) => {
      const button = el('button', { type: 'button', 'aria-pressed': 'false', 'data-stop': stop.id, 'data-kind': stop.kind },
        el('i', { 'aria-hidden': 'true' }, SIGNS[stop.kind] ?? SIGNS.thing), el('span', {}, stop.name), el('small', {}, stop.tag));
      button.addEventListener('click', () => choose(stop.id, { from: 'list' }));
      buttons.set(stop.id, button);
      return el('li', {}, button);
    }));
    chosen = null;
    setView(data.views[0].id);
    fill(null);
    reserve();
  }

  /** What is said when the data cannot be had: the card's own words, and no plan. */
  function fail() {
    stage.dataset.state = 'failed';
    hint.textContent = 'The plan could not be loaded';
    detail.replaceChildren(el('p', { class: 'ski-intro' }, place.tagline));
  }

  function setView(id) {
    const next = data.views.find((v) => v.id === id) ?? data.views[0];
    if (view === next && picture.getAttribute('src') === next.picture) { marks(); return; }
    view = next;
    for (const button of viewsBox.children) button.setAttribute('aria-pressed', String(button.dataset.view === view.id));
    delete plan.dataset.drawn;
    plan.style.setProperty('--ar', (view.wide / view.tall).toFixed(4));
    picture.width = view.wide; picture.height = view.tall;
    picture.src = view.picture;
    shapes.setAttribute('viewBox', `0 0 1000 ${(1000 * view.tall / view.wide).toFixed(1)}`);
    marks();
    aim(true);
  }

  /** The marks of this view: one for every spot of every stop that is on it. */
  function marks() {
    spots = [];
    const nodes = [];
    for (const stop of data.stops) {
      for (const [across, down] of stop.at[view.id] ?? []) {
        const node = el('i', { class: 'in-spot', 'data-stop': stop.id, 'data-kind': stop.kind, style: `left: ${(across * 100).toFixed(2)}%; top: ${(down * 100).toFixed(2)}%` });
        spots.push({ stop, across, down, node });
        nodes.push(node);
      }
    }
    spotsBox.replaceChildren(...nodes);
    light();
  }

  /** Lights the chosen stop's marks, and draws the ground it speaks of (a ring or a box) if it has one. */
  function light() {
    for (const spot of spots) spot.node.classList.toggle('on', spot.stop === chosen);
    plan.dataset.on = chosen ? chosen.id : '';
    if (!chosen) delete plan.dataset.on;
    shapes.replaceChildren();
    if (!chosen || !(view.id in chosen.at)) return;
    const high = 1000 * view.tall / view.wide;
    const ring = chosen.ring?.[view.id], box = chosen.box?.[view.id];
    if (ring) {
      const [across, down, r] = ring;
      shapes.append(svg('circle', { class: 'in-ground', cx: (across * 1000).toFixed(1), cy: (down * high).toFixed(1), r: (r * 1000).toFixed(1) }));
    }
    if (box) {
      const [a, b, c, d] = box;
      shapes.append(svg('rect', { class: 'in-ground', x: (a * 1000).toFixed(1), y: (b * high).toFixed(1), width: ((c - a) * 1000).toFixed(1), height: ((d - b) * high).toFixed(1), rx: 10 }));
    }
  }

  /** Shows what a stop is. With none, the whole plan and what the place is. */
  function choose(id, { from = null } = {}) {
    if (!data) return;
    const stop = id ? data.stops.find((s) => s.id === id) ?? null : null;
    const fresh = stop !== chosen;
    chosen = stop;
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === stop?.id));
    if (stop && !(view.id in stop.at)) setView(Object.keys(stop.at)[0]); else { light(); aim(false); }
    if (fresh) fill(stop);
    // On a phone the words are over the list: chosen from the list, they are brought back into sight.
    if (fresh && scroller.scrollTop > 0 && getComputedStyle(scroller).display !== 'contents') scroller.scrollTo({ top: 0, behavior: calm || from !== 'list' ? 'instant' : 'smooth' });
  }

  /** The words for a stop; for none, what the place is. */
  function wordsFor(stop) {
    const links = (data.links ?? []).length > 0 && el('p', { class: 'in-links' }, data.links.map((link) => el('a', { class: 'more', href: link.href }, link.text)));
    if (!stop) {
      return [
        el('p', { class: 'ski-intro' }, data.lead),
        el('dl', { class: 'ski-facts' }, data.facts.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value)))),
        el('p', { class: 'ski-ask' }, data.ask),
        links].filter(Boolean);
    }
    const count = Object.values(stop.at).flat().length;
    return [
      el('p', { class: 'how ski-tag' }, el('i', { 'aria-hidden': 'true' }, SIGNS[stop.kind] ?? SIGNS.thing), stop.tag),
      el('h3', {}, stop.name),
      el('p', { class: 'ski-about' }, stop.about),
      stop.on.length > 0 && el('ul', { class: 'ski-on' }, stop.on.map((text) => el('li', {}, text))),
      el('p', { class: 'in-where' }, count > 1 ? `Marked in ${count} places on the plan.` : 'Marked on the plan.'),
      links].filter(Boolean);
  }
  function fill(stop) {
    detail.replaceChildren(...wordsFor(stop));
    if (stop) detail.dataset.stop = stop.id; else delete detail.dataset.stop;
    if (stop && !calm) detail.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, easing: EASE });
  }
  /** On a desk the list is under the words: room is kept for the longest of them, so that the list does not jump about. */
  function reserve() {
    detail.style.minHeight = '';
    if (!layer || layer.hidden || !data || isSheet()) return;
    const sizer = el('div', { class: 'ski-sizer', 'aria-hidden': 'true' }, [null, ...data.stops].map((stop) => el('div', { class: 'ski-detail' }, wordsFor(stop))));
    detail.after(sizer);
    const tallest = Math.max(...[...sizer.children].map((node) => node.offsetHeight));
    sizer.remove();
    // Kept, but never more than half the pane: the list under the words stays in sight.
    detail.style.minHeight = `${Math.min(tallest, Math.round(scroller.clientHeight * 0.5))}px`;
  }

  // ---- the plan: drawing in on what is chosen ----

  /** Draws the plan in on the chosen stop's marks, or out to the whole of it. `jump`: at once. */
  function aim(jump) {
    if (!view || !frame) return;
    const W = frame.clientWidth, H = frame.clientHeight, ar = view.wide / view.tall;
    if (!W || !H) return;
    const w = Math.min(W, H * ar), h = w / ar, left = (W - w) / 2, top = (H - h) / 2;
    const points = chosen ? [...(chosen.at[view.id] ?? [])] : [];
    let scale = 1, x = 0, y = 0;
    if (points.length) {
      let a0 = 1, a1 = 0, d0 = 1, d1 = 0;
      for (const [across, down] of points) { a0 = Math.min(a0, across); a1 = Math.max(a1, across); d0 = Math.min(d0, down); d1 = Math.max(d1, down); }
      const ring = chosen.ring?.[view.id], box = chosen.box?.[view.id];
      if (ring) { const [across, down, r] = ring; a0 = Math.min(a0, across - r); a1 = Math.max(a1, across + r); d0 = Math.min(d0, down - r * ar); d1 = Math.max(d1, down + r * ar); }
      if (box) { const [a, b, c, d] = box; a0 = Math.min(a0, a); a1 = Math.max(a1, c); d0 = Math.min(d0, b); d1 = Math.max(d1, d); }
      // What is chosen fills about two thirds of the frame, and is never drawn nearer than CLOSEST.
      scale = clamp(Math.min(0.66 * W / Math.max((a1 - a0) * w, 1), 0.66 * H / Math.max((d1 - d0) * h, 1)), 1, CLOSEST);
      if (scale < 1.12) scale = 1;
      if (scale > 1) {
        const cx = (a0 + a1) / 2 * w * scale, cy = (d0 + d1) / 2 * h * scale;
        // Its middle goes to the middle of the frame, but the plan is never drawn off to leave bare frame beside it.
        x = w * scale <= W ? (W - w * scale) / 2 - left : clamp(W / 2 - cx - left, W - w * scale - left, -left);
        y = h * scale <= H ? (H - h * scale) / 2 - top : clamp(H / 2 - cy - top, H - h * scale - top, -top);
      }
    }
    zoomed = scale > 1;
    plan.style.transition = jump || calm ? 'none' : '';
    plan.style.setProperty('--z', scale.toFixed(3));
    plan.style.transform = zoomed ? `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(3)})` : '';
    whole.hidden = !chosen;
    stage.dataset.near = zoomed ? 'true' : 'false';
  }

  /** A tap on the plan: the nearest mark, if one is near. A tap on bare plan draws back out. */
  function onPlan(event) {
    if (!data || !spots.length) return;
    const box = plan.getBoundingClientRect();
    let best = null, near = REACH;
    for (const spot of spots) {
      // Of two marks about as near as each other, the one that wakes a boss comes first: it is given a little start.
      const d = Math.hypot(box.left + spot.across * box.width - event.clientX, box.top + spot.down * box.height - event.clientY) - (spot.stop.kind === 'relic' ? 6 : 0);
      if (d < near) { near = d; best = spot; }
    }
    if (best) choose(best.stop.id); else if (chosen) choose(null);
  }

  // On a phone the sheet can be pulled down by its top to put it away.
  function mountPull(top) {
    let pull = null;
    top.addEventListener('pointerdown', (event) => {
      if (!isSheet() || event.target.closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
      pull = { id: event.pointerId, y: event.clientY, by: 0 };
      try { top.setPointerCapture(event.pointerId); } catch { /* a finger that has already gone */ }
    });
    top.addEventListener('pointermove', (event) => { if (pull && event.pointerId === pull.id) { pull.by = Math.max(0, event.clientY - pull.y); sheet.style.transform = `translateY(${pull.by}px)`; } });
    const drop = (event) => {
      if (!pull || event.pointerId !== pull.id) return;
      const by = pull.by;
      pull = null;
      sheet.style.transform = '';
      if (by > 90) close({ pulled: by });
      else if (by > 0 && !calm) sheet.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
    };
    top.addEventListener('pointerup', drop);
    top.addEventListener('pointercancel', drop);
  }

  function onKey(event) {
    if (!isOpen()) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const tabStops = [...sheet.querySelectorAll('button, [href], [tabindex="0"]')].filter((node) => node.tabIndex >= 0 && !node.hidden && node.getClientRects().length > 0), first = tabStops[0], end = tabStops.at(-1), at = document.activeElement;
    if (!tabStops.includes(at)) { event.preventDefault(); (event.shiftKey ? end : first).focus(); }
    else if (event.shiftKey && at === first) { event.preventDefault(); end.focus(); }
    else if (!event.shiftKey && at === end) { event.preventDefault(); first.focus(); }
  }

  // ---- opening and closing ----

  function open(id, { push = true, instant = false, from = null } = {}) {
    const next = byPlace.get(id);
    if (!next) return;
    if (isOpen()) { if (place === next) return; close({ viaHistory: true, swap: true }); }
    if (!layer) make();
    place = next;
    opener = from ?? links.get(id) ?? null;
    const address = `${HASH}${place.id}`, mine = ++turn;
    title.textContent = place.name;
    kicker.textContent = 'Inside';
    // Nothing of the last place is left showing while this one's data comes.
    data = null; view = null; chosen = null; spots = [];
    delete stage.dataset.state;
    delete plan.dataset.drawn;
    picture.removeAttribute('src');
    spotsBox.replaceChildren(); shapes.replaceChildren(); list.replaceChildren(); viewsBox.replaceChildren();
    viewsBox.hidden = true; whole.hidden = true;
    plan.style.transform = '';
    hint.textContent = 'Drawing the plan';
    detail.style.minHeight = '';
    detail.replaceChildren(el('p', { class: 'ski-intro' }, place.tagline));
    scroller.scrollTop = 0; words.scrollTop = 0;

    const bar = innerWidth - root.clientWidth;
    if (bar > 0) document.body.style.paddingRight = `${bar}px`;
    for (const a of [...sheet.getAnimations(), ...scrim.getAnimations()]) a.cancel();
    layer.hidden = false;
    layer.dataset.open = 'true';
    layer.dataset.place = place.id;
    root.classList.add('in-open');
    inerted = [...document.body.children].filter((node) => node !== layer && !node.hasAttribute('inert') && !node.matches('script, style, link'));
    for (const node of inerted) node.setAttribute('inert', '');
    if (location.hash !== address) {
      try { if (push) { history.pushState({ ...(history.state ?? {}), zcPlace: place.id }, '', address); pushed = true; } else history.replaceState(history.state, '', address); } catch { /* a page that may not touch its history still shows the view */ }
    }
    if (!calm && !instant) {
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease' });
      sheet.animate(isSheet() ? [{ transform: 'translateY(100%)' }, { transform: 'none' }] : [{ opacity: 0, transform: 'translateY(18px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: isSheet() ? 520 : 460, easing: EASE });
    }
    title.focus({ preventScroll: true });
    load(place).then((found) => { if (mine === turn && isOpen()) show(found); }, (error) => { if (mine === turn && isOpen()) fail(); console.error(error); });
  }

  /** `viaHistory`: the browser has already stepped. `pulled`: how far down a finger has drawn the sheet. `swap`: another place is about to open in its stead. */
  function close({ viaHistory = false, pulled = 0, swap = false } = {}) {
    if (!isOpen()) return;
    turn++;
    layer.dataset.open = 'closing';
    root.classList.remove('in-open');
    document.body.style.paddingRight = '';
    for (const node of inerted) node.removeAttribute('inert');
    inerted = [];
    const back = opener;
    opener = null;
    const refocus = () => {
      if (isOpen()) return;
      const at = document.activeElement;
      if (back?.isConnected && (!at || at === document.body || layer.contains(at))) back.focus({ preventScroll: true });
    };
    if (!viaHistory && pushed) {
      pushed = false;
      const late = () => { removeEventListener('popstate', late); setTimeout(refocus, 0); };
      addEventListener('popstate', late);
      setTimeout(late, 400);
      refocus();
      history.back();
    } else {
      if (!viaHistory) { try { history.replaceState(history.state, '', '#places'); } catch { /* as it was */ } }
      pushed = false;
      if (!swap) { refocus(); if (viaHistory) setTimeout(refocus, 0); }
    }
    const done = () => { if (layer.dataset.open === 'closing') { delete layer.dataset.open; layer.hidden = true; } };
    if (calm || swap) done();
    else {
      scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease', fill: 'forwards' });
      const out = isSheet() ? [{ transform: `translateY(${pulled}px)` }, { transform: 'translateY(100%)' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(14px) scale(.985)' }];
      sheet.animate(out, { duration: 240, easing: 'cubic-bezier(.5, 0, .9, .45)', fill: 'forwards' }).finished.then(done, done);
    }
  }

  /**
   * The address changed under the page (Back, Forward, a link): the view follows it. It closes at once and opens a
   * moment later, so that the trail map, which follows the same address, has always closed before a view opens and
   * never opens over one.
   */
  function follow() {
    const asked = placeInHash();
    if (asked && byPlace.has(asked)) setTimeout(() => { if (placeInHash() === asked && !(isOpen() && place?.id === asked)) open(asked, { push: false }); }, 0);
    else if (isOpen()) close({ viaHistory: true });
  }
  let wide = innerWidth;
  addEventListener('resize', () => { if (!isOpen()) return; if (innerWidth !== wide) reserve(); wide = innerWidth; aim(true); });
  addEventListener('zc:duo', () => { if (isOpen()) { reserve(); aim(true); } });
  document.fonts?.ready.then(() => { if (isOpen()) reserve(); });
  addEventListener('popstate', follow);
  addEventListener('hashchange', follow);

  for (const [id, link] of links) {
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      open(id, { from: link });
    });
  }
  // Arrived by its address: the view is simply there, over the card it belongs to.
  const asked = placeInHash();
  if (asked && byPlace.has(asked)) open(asked, { push: false, instant: true });

  return { open, close, isOpen, peek: () => ({ place: place?.id ?? null, view: view?.id ?? null, chosen: chosen?.id ?? null, zoomed }) };
}
