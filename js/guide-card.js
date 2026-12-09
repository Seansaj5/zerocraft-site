// A command's card: what it does in plain words, exactly how it is typed with each thing it takes explained, an
// example or two, its other forms and other names, what is worth knowing, and the commands it goes with. Copy copies
// it; "Try it" sends it into the practice chat.
//
// One card for the whole page, opened from anywhere a command is shown (a row, one of the eight, a goal's answer,
// "Yours", the chat, another card) and addressed by the page's own address: guide.html#cmd/tpa opens /tpa's.
// On a desktop it is a panel in the middle that grows out of whatever was pressed; on a phone a sheet that rises from
// the foot of the screen; on an open foldable a sheet on the right screen, clear of the hinge (css/guide.css decides,
// and says so with --sheet). While it is open the page behind is inert and does not scroll, Tab stays inside it,
// and Escape, the cross, a tap outside, a pull down on a phone, or the browser's Back closes it.
//
//   mountCard({ commands, groups, stars, tryLine })
//     commands   data/commands.json; groups [[id, title], ...]
//     stars      { has(name), toggle(name) } the visitor's kept commands
//     tryLine    (line) => sends a line into the practice chat
//   returns { open(name, from, { push, instant }), close(), current() }
import { copyText } from './nav.js';
import { baseOf, holesOf, nameOf } from './guide-find.js';
import { $, $$, EASE, calm, el, glyph, root, typedNodes } from './guide-kit.js';

const HASH = '#cmd/';
/** The command a page address asks for: "tpa" for guide.html#cmd/tpa, or null. */
export const cardInHash = (hash = location.hash) => (hash.startsWith(HASH) ? decodeURIComponent(hash.slice(HASH.length)).toLowerCase().replace(/^\//, '') : null);

export function mountCard({ commands, groups, stars, tryLine }) {
  const titles = new Map(groups);
  const byName = new Map(commands.map((command) => [nameOf(command.cmd), command]));
  const live = $('[data-copy-live]');

  // ---- the card itself, made once ----
  const kind = el('p', { class: 'card-kind' });
  const star = el('button', { class: 'card-star', type: 'button', 'aria-pressed': 'false' }, glyph('star'), el('span', {}, 'Keep'));
  const shut = el('button', { class: 'card-x', type: 'button' }, el('span', { class: 'sr' }, 'Close'), el('i', { 'aria-hidden': 'true' }), el('i', { 'aria-hidden': 'true' }));
  const title = el('h3', { id: 'card-title', tabindex: '-1' });
  const body = el('div', { class: 'card-body' });
  const tryIt = el('button', { class: 'btn', type: 'button', 'data-card-try': true }, 'Try it');
  const copy = el('button', { class: 'btn quiet', type: 'button', 'data-card-copy': true }, 'Copy');
  const note = el('p', { class: 'card-note' });
  const top = el('header', { class: 'card-top' }, el('span', { class: 'card-grab', 'aria-hidden': 'true' }), kind, star, shut);
  const panel = el('section', { class: 'cmd-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'card-title', tabindex: '-1' },
    top, el('div', { class: 'card-scroll' }, title, body), el('footer', { class: 'card-acts' }, tryIt, copy, note));
  const scrim = el('div', { class: 'card-scrim' });
  const layer = el('div', { class: 'card-layer', 'data-card-layer': true, hidden: true }, scrim, panel);
  document.body.append(layer);

  let now = null, opener = null, pushed = false, inerted = [], noteTimer = 0, syntax = null;
  const isSheet = () => getComputedStyle(panel).getPropertyValue('--sheet').trim() === '1';
  const isOpen = () => layer.dataset.open === 'true';

  // ---- what a card says ----

  /** A line that can be sent to the practice chat as it stands: its row is a button. */
  const tryRow = (line, what) => el('li', {}, el('button', { class: 'card-line', type: 'button', 'data-try': line, 'aria-label': `Try ${line} in the practice chat` },
    el('code', {}, typedNodes(line)), el('span', { class: 'card-line-what' }, what), el('span', { class: 'card-line-go', 'aria-hidden': 'true' }, 'Try')));
  const part = (label, ...kids) => el('section', { class: 'card-part' }, el('h4', { class: 'how' }, label), kids);

  function fill(command) {
    const name = nameOf(command.cmd), base = baseOf(command.cmd), holes = holesOf(command.cmd);
    const explained = new Map((command.args ?? []).map((a) => [a.name, a.what]));
    const every = holes.filter((h, i, all) => all.findIndex((x) => x.name === h.name) === i);
    /** What another form takes that the command itself does not, said under that form. */
    const formHoles = (use) => holesOf(use).filter((h) => !holes.some((x) => x.name === h.name) && explained.has(h.name))
      .map((h) => el('span', { class: 'card-line-arg' }, el('code', {}, h.text), ' ', explained.get(h.name)));
    kind.replaceChildren(glyph(command.group), titles.get(command.group) ?? command.group);
    title.textContent = command.title ?? base;
    syntax = el('code', {}, typedNodes(command.cmd));
    body.replaceChildren(...[
      el('p', { class: 'card-syntax' }, el('span', { class: 'sr' }, 'Type '), syntax),
      el('p', { class: 'card-what' }, command.what),
      every.length > 0 && el('dl', { class: 'card-args' }, every.map((hole) => el('div', {},
        el('dt', {}, el('code', {}, hole.text), el('span', {}, hole.needed ? 'Needed' : 'Optional')),
        el('dd', {}, explained.get(hole.name) ?? '')))),
      !every.length && el('p', { class: 'card-bare' }, 'Nothing to add: type it exactly as it is.'),
      command.still && el('p', { class: 'card-still' }, el('b', { class: 'figure', 'aria-hidden': 'true' }, '5'), el('span', {}, el('span', { class: 'how' }, 'Seconds, standing still'), ' It is a teleport, so stand still for 5 seconds. Move, and it is called off.')),
      command.examples?.length > 0 && part('For example', el('ul', { class: 'card-lines' }, command.examples.map((e) => tryRow(e.line, e.what)))),
      command.forms?.length > 0 && part('Also', el('ul', { class: 'card-lines' }, command.forms.map((f) => (holesOf(f.use).length
        ? el('li', {}, el('p', { class: 'card-line' }, el('code', {}, typedNodes(f.use)), el('span', { class: 'card-line-what' }, f.what), formHoles(f.use)))
        : tryRow(f.use, f.what))))),
      command.tips?.length > 0 && part('Good to know', el('ul', { class: 'card-tips' }, command.tips.map((tip) => el('li', {}, tip)))),
      command.aliases?.length > 0 && part('Same command, other names', el('p', { class: 'card-names' }, command.aliases.map((a) => el('code', {}, a)))),
      command.related?.length > 0 && part('Goes with', el('ul', { class: 'card-related' }, command.related.filter((r) => byName.has(r)).map((r) => el('li', {},
        el('button', { type: 'button', 'data-open': r, 'data-glow': true }, el('code', {}, baseOf(byName.get(r).cmd)), el('span', {}, byName.get(r).title ?? ''))))))].filter(Boolean));
    // "Try it" sends a whole line: the command itself, or its first example when it cannot be typed bare.
    const line = holes.some((h) => h.needed) ? command.examples?.[0]?.line ?? base : base;
    tryIt.dataset.try = line;
    tryIt.setAttribute('aria-label', `Try ${line} in the practice chat`);
    copy.dataset.copy = holes.length ? `${base} ` : base;
    copy.setAttribute('aria-label', `Copy ${base}`);
    copy.textContent = 'Copy';
    note.textContent = '';
    paintStar(name);
    panel.dataset.cmd = command.cmd;
    $('.card-scroll', panel).scrollTop = 0;
  }
  function paintStar(name) {
    const kept = stars.has(name);
    star.setAttribute('aria-pressed', String(kept));
    star.setAttribute('aria-label', kept ? `Take ${name} out of Yours` : `Keep ${name} in Yours`);
    $('span', star).textContent = kept ? 'Kept' : 'Keep';
  }

  // ---- opening and closing ----

  /** The page's address follows the card: #cmd/tpa while /tpa is open. `push` adds a step of history, so Back closes. */
  function address(name, push) {
    const url = `${HASH}${name.slice(1)}`;
    if (location.hash === url) return;
    try {
      if (push) { history.pushState({ ...(history.state ?? {}), zcCard: name }, '', url); pushed = true; } else history.replaceState(history.state, '', url);
    } catch { /* a page that may not touch its history still shows the card */ }
  }

  /**
   * Opens `name`'s card ("/tpa"). `from` is what was pressed: the card grows out of it, and it gets the focus back.
   * Already open, the card simply changes to the new command (and Back still closes it in one step).
   */
  function open(name, from = null, { push = true, instant = false } = {}) {
    const command = byName.get(name);
    if (!command) return false;
    if (isOpen()) {
      if (now === name) return true;
      now = name;
      fill(command);
      address(name, false);
      if (!calm) $('.card-scroll', panel).animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
      title.focus({ preventScroll: true });
      return true;
    }
    now = name;
    opener = from instanceof Element ? from : document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const origin = from instanceof Element ? (from.closest('[data-glow]') ?? from).getBoundingClientRect() : null;
    fill(command);
    layer.hidden = false;
    layer.dataset.open = 'true';
    root.classList.add('card-open');
    inerted = [...document.body.children].filter((node) => node !== layer && !node.hasAttribute('inert') && !node.matches('script, style, link, .toast'));
    for (const node of inerted) node.setAttribute('inert', '');
    address(name, push);
    for (const a of [...panel.getAnimations(), ...scrim.getAnimations()]) a.cancel();
    if (!calm && !instant) {
      scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease' });
      if (isSheet()) panel.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 520, easing: EASE });
      else {
        // Out of whatever was pressed: the card is uncovered from that spot outwards, and drifts in from its side.
        const to = panel.getBoundingClientRect(), from0 = origin && origin.width ? origin : { left: to.left + to.width / 2 - 60, right: to.left + to.width / 2 + 60, top: to.top + to.height / 2 - 30, bottom: to.top + to.height / 2 + 30, width: 120, height: 60 };
        const clamp = (v, max) => Math.max(0, Math.min(max, v));
        const l = clamp(from0.left - to.left, to.width - 80), t = clamp(from0.top - to.top, to.height - 60);
        const r = clamp(to.right - from0.right, to.width - l - 80), b = clamp(to.bottom - from0.bottom, to.height - t - 60);
        const dx = ((from0.left + from0.right) / 2 - (to.left + to.right) / 2) * 0.16, dy = ((from0.top + from0.bottom) / 2 - (to.top + to.bottom) / 2) * 0.16;
        panel.animate([
          { clipPath: `inset(${t}px ${r}px ${b}px ${l}px round 18px)`, transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`, opacity: 0.3 },
          { clipPath: 'inset(0px 0px 0px 0px round 26px)', transform: 'none', opacity: 1 }], { duration: 540, easing: EASE });
        $('.card-scroll', panel).animate([{ opacity: 0 }, { opacity: 0, offset: 0.25 }, { opacity: 1 }], { duration: 560, easing: 'ease' });
      }
    }
    title.focus({ preventScroll: true });
    return true;
  }

  /** `viaHistory`: the browser has already stepped back. `then` runs in place of giving the focus back. `pulled`: how far down a finger has already drawn the sheet. */
  function close({ viaHistory = false, then = null, pulled = 0 } = {}) {
    if (!isOpen()) { then?.(); return; }
    layer.dataset.open = 'closing';
    root.classList.remove('card-open');
    for (const node of inerted) node.removeAttribute('inert');
    inerted = [];
    const back = opener;
    opener = null; now = null;
    // What comes next: `then`, or the focus going back to what opened the card, if it is still there to go back to
    // (a row that a search has since taken away is not) and nothing else has taken the focus meanwhile.
    let ran = false;
    const next = () => {
      if (then) { if (!ran) { ran = true; then(); } return; }
      if (isOpen()) return;   // another card has been opened since
      const at = document.activeElement;
      if (back?.isConnected && back.getClientRects().length && (!at || at === document.body || layer.contains(at))) back.focus({ preventScroll: true });
    };
    if (!viaHistory && pushed) {
      // The browser steps back over the card's address. It puts the page where it was as it does (which would stop a
      // scroll that had already begun) and may drop the focus, so what comes next waits for it to have happened.
      pushed = false;
      const late = () => { removeEventListener('popstate', late); setTimeout(next, 0); };
      addEventListener('popstate', late);
      setTimeout(late, 400);
      if (!then) next();
      history.back();
    } else {
      if (!viaHistory) { try { history.replaceState(history.state, '', '#commands'); } catch { /* as it was */ } }
      pushed = false;
      next();
      if (viaHistory && !then) setTimeout(next, 0);
    }
    const done = () => { if (layer.dataset.open === 'closing') { delete layer.dataset.open; layer.hidden = true; } };
    if (calm) done();
    else {
      scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease', fill: 'forwards' });
      const out = isSheet() ? [{ transform: `translateY(${pulled}px)` }, { transform: 'translateY(100%)' }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(14px) scale(.985)' }];
      panel.animate(out, { duration: 240, easing: 'cubic-bezier(.5, 0, .9, .45)', fill: 'forwards' }).finished.then(done, done);
    }
  }

  /** The address changed under the page (Back, Forward, a link typed in): the card follows it. */
  function follow() {
    const asked = cardInHash(), name = asked ? `/${asked}` : null;
    if (name && byName.has(name)) { if (now !== name) open(name, null, { push: false }); } else if (isOpen()) close({ viaHistory: true });
  }
  addEventListener('popstate', follow);
  addEventListener('hashchange', follow);

  // ---- what can be pressed in it ----
  shut.addEventListener('click', () => close());
  scrim.addEventListener('click', () => close());
  star.addEventListener('click', () => {
    const kept = stars.toggle(now);
    paintStar(now);
    live.textContent = kept ? `Kept ${now}. It is under Yours, at the top of the commands.` : `${now} is no longer in Yours.`;
    if (!calm) star.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 420, easing: EASE });
  });
  copy.addEventListener('click', async () => {
    const base = copy.dataset.copy.trim(), result = await copyText(copy.dataset.copy, $('b', syntax));
    clearTimeout(noteTimer);
    copy.textContent = result.state === 'done' ? 'Copied' : 'Selected';
    note.textContent = result.state === 'done' ? 'Paste it into chat in game.' : result.say;
    live.textContent = result.state === 'done' ? `Copied ${base}. Paste it into chat.` : `${base}: ${result.say}`;
    if (result.state === 'done') noteTimer = setTimeout(() => { copy.textContent = 'Copy'; note.textContent = ''; }, 2400);
  });
  panel.addEventListener('click', (event) => {
    const go = event.target.closest('[data-try]'), other = event.target.closest('[data-open]');
    if (go) { const line = go.dataset.try; close({ then: () => tryLine(line) }); } else if (other) open(other.dataset.open);
  });
  document.addEventListener('keydown', (event) => {
    if (!isOpen()) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const stops = $$('button, [href], [tabindex="0"]', panel).filter((node) => node.getClientRects().length > 0), first = stops[0], last = stops.at(-1), at = document.activeElement;
    if (!stops.includes(at)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
    else if (event.shiftKey && at === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && at === last) { event.preventDefault(); first.focus(); }
  });
  // A finger dragged outside the card's own scrolling part never scrolls the page behind it.
  scrim.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });

  // On a phone the sheet can be pulled down by its top to put it away.
  let pull = null;
  top.addEventListener('pointerdown', (event) => {
    if (!isSheet() || event.target.closest('button') || (event.pointerType === 'mouse' && event.button !== 0)) return;
    pull = { id: event.pointerId, y: event.clientY, by: 0 };
    try { top.setPointerCapture(event.pointerId); } catch { /* a finger that has already gone */ }
  });
  top.addEventListener('pointermove', (event) => {
    if (!pull || event.pointerId !== pull.id) return;
    pull.by = Math.max(0, event.clientY - pull.y);
    panel.style.transform = `translateY(${pull.by}px)`;
  });
  const drop = (event) => {
    if (!pull || event.pointerId !== pull.id) return;
    const by = pull.by;
    pull = null;
    panel.style.transform = '';
    if (by > 90) close({ pulled: by });
    else if (by > 0 && !calm) panel.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
  };
  top.addEventListener('pointerup', drop);
  top.addEventListener('pointercancel', drop);

  return { open, close, current: () => now, has: (name) => byName.has(name) };
}
