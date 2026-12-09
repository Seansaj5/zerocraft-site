// Small things the Field guide's scripts share: making elements, the group glyphs, moving things smoothly when a
// list changes, the light that follows a pointer, and the note that says something was copied.
import { baseOf, holesOf } from './guide-find.js';

export const root = document.documentElement;
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const EASE = 'cubic-bezier(.2, .7, .2, 1)';
export const $ = (selector, scope = document) => scope.querySelector(selector);
export const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

/** A small element builder: el('p', { class: 'x' }, 'text', child). Null and false children are left out. */
export function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'style') node.style.cssText = value; else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== false && kid !== undefined));
  return node;
}

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** A number as a word: 42 is "forty-two". */
export const word = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '') : String(n));

/** A drawing kept in guide.html (the <symbol> called g-<name>): a group's glyph, the star, the cross. */
export function glyph(name, cls = 'glyph') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', cls); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#g-${name}`);
  svg.append(use);
  return svg;
}

/**
 * A line of chat as it is typed, as nodes: the command heavy, and each thing it takes (<player>, [name]) a part of
 * its own, marked data-arg, so a card can light the one it is explaining. `mark(text)` may wrap what a search matched.
 */
export function typedNodes(line, mark = (text) => [text]) {
  const base = baseOf(line), out = [el('b', {}, mark(base))];
  for (const hole of holesOf(line)) out.push(' ', el('i', { 'data-arg': hole.name, 'data-needed': hole.needed ? '' : null }, mark(hole.text)));
  return out;
}

/**
 * Moves things smoothly when a list changes. `nodes()` is what is in the list (asked before and after); `change()`
 * changes it. Whatever is still there slides from where it was to where it is; whatever is new fades up.
 * With reduced motion, the change is simply made.
 */
export function flip(nodes, change, { duration = 460, far = 700 } = {}) {
  if (calm || !document.body.animate) { change(); return; }
  const before = new Map(nodes().map((node) => [node, node.getBoundingClientRect()]));
  change();
  let i = 0;
  for (const node of nodes()) {
    const now = node.getBoundingClientRect();
    if (!now.width || !now.height || now.bottom < -200 || now.top > innerHeight + 200) continue;
    const was = before.get(node), dx = was ? was.left - now.left : 0, dy = was ? was.top - now.top : 0;
    if (!was || !was.width || !was.height || Math.abs(dy) > far) {
      node.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: duration * 0.9, delay: Math.min(i++, 8) * 22, easing: EASE, fill: 'backwards' });
    } else if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration, easing: EASE });
    }
  }
}

/**
 * The light that follows a pointer: anything marked [data-glow] inside `scope` is told where the pointer or the
 * finger is on it (--px, --py) and that it is there (--lit), and its stylesheet does the rest. A finger lights a
 * thing while it is down on it; a mouse while it is over it.
 */
export function mountGlow(scope = document) {
  let lit = null;
  const off = () => { lit?.style.setProperty('--lit', '0'); lit = null; };
  const on = (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-glow]') : null;
    if (target !== lit) off();
    if (!target) return;
    const box = target.getBoundingClientRect();
    target.style.setProperty('--px', `${(event.clientX - box.left).toFixed(1)}px`);
    target.style.setProperty('--py', `${(event.clientY - box.top).toFixed(1)}px`);
    target.style.setProperty('--lit', '1');
    lit = target;
  };
  scope.addEventListener('pointermove', on, { passive: true });
  scope.addEventListener('pointerdown', on, { passive: true });
  scope.addEventListener('pointerleave', off, { passive: true });
  scope.addEventListener('pointercancel', off, { passive: true });
  scope.addEventListener('pointerup', (event) => { if (event.pointerType !== 'mouse') off(); }, { passive: true });
}

/** The small note at the foot of the screen: `say('Copied /home', 'Paste it into chat')`. Seen, not read out (the page has a live region for that). */
export function mountToast() {
  const main = el('b'), more = el('span');
  const box = el('div', { class: 'toast', 'aria-hidden': 'true' }, el('i', { class: 'toast-tick' }), main, more);
  document.body.append(box);
  let timer = 0;
  return (text, rest = '') => {
    main.textContent = text; more.textContent = rest;
    box.classList.remove('on');
    void box.offsetWidth;
    box.classList.add('on');
    clearTimeout(timer);
    timer = setTimeout(() => box.classList.remove('on'), 2400);
  };
}
