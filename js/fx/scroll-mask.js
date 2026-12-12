// Scroll mask: a picture opened by scrolling, the owner's ScrollMask (iris variant) without React. The section is
// taller than the screen; its stage stays pinned while you scroll through it, and a soft round opening grows from the
// middle of the stage until the whole picture shows, the picture settling from a slight zoom as it does. Words laid
// over the picture come in last. The scroll is followed with a little easing, only while it is moving.
// Under reduced motion nothing is pinned or animated: the picture is simply shown with its words.
// On a folding phone's open screen (html[data-duo="inner"]) the picture spans both panes but the words keep to the
// left pane, clear of the hinge.

const REDUCED = '(prefers-reduced-motion: reduce)';
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const glide = (t) => t * t * (3 - 2 * t);
const ramp = (p, from, to) => clamp((p - from) / (to - from), 0, 1);

/**
 * Puts the mask section before `before`.
 *   scrollLength: how much scrolling the reveal takes, in screens beyond the pinned one.
 *   feather: softness of the opening's edge, in percent of the stage.
 */
export function scrollMask(before, { src, alt = '', words, scrollLength = 1, feather = 16, zoom = 1.1, smooth = 0.14 } = {}) {
  const root = Object.assign(document.createElement('section'), { className: 'fx-mask' });
  root.setAttribute('aria-label', alt || words);
  const pin = Object.assign(document.createElement('div'), { className: 'fx-mask-pin' });
  const stage = Object.assign(document.createElement('div'), { className: 'fx-mask-stage' });
  const picture = Object.assign(document.createElement('div'), { className: 'fx-mask-pic' });
  picture.style.backgroundImage = `url("${src}")`;
  picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', alt);
  const shade = Object.assign(document.createElement('div'), { className: 'fx-mask-shade' });
  const text = Object.assign(document.createElement('p'), { className: 'fx-mask-words display', textContent: words });
  stage.append(picture, shade, text);
  pin.append(stage);
  root.append(pin);
  root.style.setProperty('--run', String(scrollLength));
  root.style.setProperty('--feather', `${feather}%`);
  before.before(root);

  const reduced = () => matchMedia(REDUCED).matches;
  let shown = -1, frame = 0, last = 0;

  /** How far through the runway the page is, 0 to 1. */
  function progress() {
    const rect = root.getBoundingClientRect();
    const run = rect.height - innerHeight;
    return run <= 0 ? 1 : clamp(-rect.top / run, 0, 1);
  }
  function paint(raw) {
    const p = glide(clamp(raw / 0.85, 0, 1));
    // The opening runs from nothing (its soft edge just outside the middle) to past the far corner.
    root.style.setProperty('--open', `${(p * (100 + 2 * feather) - feather).toFixed(2)}%`);
    root.style.setProperty('--zoom', (1 + (zoom - 1) * (1 - p)).toFixed(4));
    const w = glide(ramp(p, 0.5, 0.94));
    root.style.setProperty('--words', w.toFixed(3));
  }
  function step(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const target = progress();
    shown += (target - shown) * (1 - Math.pow(1 - smooth, dt * 60));
    if (Math.abs(target - shown) > 0.0004) frame = requestAnimationFrame(step); else shown = target;
    paint(shown);
  }
  function wake() {
    if (reduced()) { root.classList.add('still'); return; }
    root.classList.remove('still');
    if (shown < 0) shown = progress();
    if (!frame) { last = 0; frame = requestAnimationFrame(step); }
  }
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', wake);
  matchMedia(REDUCED).addEventListener?.('change', wake);
  wake();
  return root;
}

/** How to join: the arrival at spawn, between the steps and the closing title. */
export function mountSpawnMask() {
  const finale = document.querySelector('#finale');
  if (!finale || document.querySelector('.fx-mask')) return;
  scrollMask(finale, { src: 'img/cut/place-spawn.png', alt: 'Spawn, drawn in pixels', words: 'See you at spawn.', scrollLength: 1 });
}
