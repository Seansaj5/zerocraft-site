// Numbers that arrive at speed: smeared sideways and leaning while they move fast, sharp as they land.
// A plain-JS version of the owner's "SpeedingText" component.
//
//   countTo(el, 8000)                 counts up and slows into place (grouped like 8,000)
//   swap(el, '12')                    the old text slips out, the new one slips in
//   spinTo(el, ['Three', 'Two', 'One'])   runs through words and settles on the last
//
// Calling any of them again on the same element drops the run before it. With reduced motion the final text is just set.

const SVG = 'http://www.w3.org/2000/svg';
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const running = new WeakMap(), lenses = new WeakMap();
let defs = null, made = 0;

/** One sideways blur per element. */
function lensFor(el) {
  if (lenses.has(el)) return lenses.get(el);
  if (!defs) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    defs = svg.appendChild(document.createElementNS(SVG, 'defs'));
    document.body.append(svg);
  }
  const filter = defs.appendChild(document.createElementNS(SVG, 'filter'));
  filter.id = `speeding-${++made}`;
  for (const [name, value] of [['x', '-50%'], ['y', '-20%'], ['width', '200%'], ['height', '140%']]) filter.setAttribute(name, value);
  const blur = filter.appendChild(document.createElementNS(SVG, 'feGaussianBlur'));
  const lens = { url: `url(#${filter.id})`, blur };
  lenses.set(el, lens);
  return lens;
}

/** How the element looks while moving: `smear` pixels of blur, `shift` pixels aside, `speed` 0..1 of lean. */
function move(el, smear, shift, speed, opacity = 1) {
  const lens = lensFor(el), moving = smear > 0.15;
  if (moving) lens.blur.setAttribute('stdDeviation', `${smear.toFixed(2)},0`);
  el.style.filter = moving ? lens.url : '';
  el.style.transform = shift || speed > 0.01 ? `translateX(${shift.toFixed(2)}px) skewX(${(-9 * speed).toFixed(2)}deg)` : '';
  el.style.opacity = opacity === 1 ? '' : opacity.toFixed(3);
}

/** Stops whatever is running on `el` and leaves it at rest. */
export function still(el) {
  cancelAnimationFrame(running.get(el));
  running.delete(el);
  move(el, 0, 0, 0);
  el.style.minWidth = '';
}

function run(el, duration, frame, done) {
  let origin = 0;
  const step = (now) => {
    origin ||= now;
    const t = Math.min(1, (now - origin) / duration);
    frame(t);
    if (t < 1) running.set(el, requestAnimationFrame(step));
    else { still(el); done?.(); }
  };
  running.set(el, requestAnimationFrame(step));
}

const ready = (el) => { still(el); if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block'; };

export function countTo(el, to, { from = 0, duration = 1800, maxBlur = 14, decimals = 0, prefix = '', suffix = '', format, done } = {}) {
  const shaper = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const say = format || ((n) => `${prefix}${shaper.format(n)}${suffix}`);
  ready(el);
  el.textContent = say(to);
  if (calm()) { done?.(); return; }
  el.style.fontVariantNumeric = 'tabular-nums';
  el.style.minWidth = `${el.offsetWidth}px`;   // the room it will need, so nothing beside it moves
  el.textContent = say(from);
  run(el, duration, (t) => {
    el.textContent = say(from + (to - from) * (1 - (1 - t) ** 4));
    const speed = (1 - t) ** 3;
    move(el, maxBlur * speed, 0, speed);
  }, () => { el.textContent = say(to); done?.(); });
}

export function swap(el, text, { duration = 420, travel = 22, maxBlur = 10, done } = {}) {
  ready(el);
  if (calm() || el.textContent === String(text)) { el.textContent = text; done?.(); return; }
  let flipped = false;
  run(el, duration, (t) => {
    const out = t < 0.5, half = out ? t * 2 : (t - 0.5) * 2;
    if (!out && !flipped) { flipped = true; el.textContent = text; }
    const away = out ? half : 1 - half;
    move(el, maxBlur * away, out ? travel * half : -travel * (1 - half), away, 1 - away);
  }, () => { el.textContent = text; done?.(); });
}

export function spinTo(el, words, { duration = 260, travel = 40, maxBlur = 14, done } = {}) {
  const last = words[words.length - 1];
  if (calm()) { still(el); el.textContent = last; done?.(); return; }
  el.textContent = words[0];
  const next = (i) => {
    if (i >= words.length) { done?.(); return; }
    // each swap slower than the one before, so the run settles
    swap(el, words[i], { duration: duration * (1 + i / words.length), travel, maxBlur, done: () => next(i + 1) });
  };
  next(1);
}
