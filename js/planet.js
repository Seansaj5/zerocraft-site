// The planet under the wordmark, and the sunrise on its rim.
//
// The sunrise is one small box (.sun) holding a true piece of the rim's arc and the glare above it, turned about the
// planet's centre. So moving it only ever changes a transform: the planet itself, which is thousands of pixels
// wide, is never drawn again.
//
//   drag     put a finger (or the mouse) on the planet and drag sideways: the sunrise follows along the rim, and
//            keeps going a little when you let go;
//   tap      tap the planet and the sunrise glides to that place on the rim;
//   scroll   as the arrival scrolls away the sun comes up: the glare swells and a dawn spreads above the rim
//            (rise(), called by js/home.js from the scroll it already listens to).
//
// A press that this takes is marked `zcTaken`, so the wordmark (js/hero.js) leaves it alone. A press that something
// else took first (a caught shooting star) is left alone here.
// section.dataset.sun is the sunrise's angle in degrees from the top of the planet, for the tests.

const HOME = 6;   // degrees right of the top: where the sunrise waits
const FAST = 160;   // degrees a second: the most it keeps going at when let go
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const DEG = 180 / Math.PI;

/** Starts the planet in `section` (the arrival). Returns { has(x, y), rise(p), turn(deg) }, or null if it is not there. */
export function mountPlanet(section) {
  const horizon = section?.querySelector('.horizon'), planet = horizon?.querySelector('.planet'), sun = horizon?.querySelector('[data-sun]');
  if (!planet || !sun) return null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let angle = HOME, speed = 0, goal = null, frame = 0, last = 0, grab = null;

  /** The planet's circle in the window, and how far round the rim is in view. */
  const shape = () => {
    const box = planet.getBoundingClientRect(), view = section.getBoundingClientRect(), r = box.width / 2;
    return { cx: box.left + r, cy: box.top + r, r, most: Math.max(4, Math.asin(clamp(view.width / 2 / r, 0, 1)) * DEG - 7), view };
  };
  const has = (x, y) => {
    const s = shape();
    return y < s.view.bottom && y > s.view.top && Math.hypot(x - s.cx, y - s.cy) < s.r + 10;
  };
  const angleAt = (x, s = shape()) => Math.asin(clamp((x - s.cx) / s.r, -1, 1)) * DEG;
  function show() {
    sun.style.rotate = `${angle.toFixed(2)}deg`;
    section.dataset.sun = angle.toFixed(1);
  }
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const { most } = shape();
    if (goal !== null) {
      angle += (goal - angle) * (1 - Math.exp(-dt * 7));
      if (Math.abs(goal - angle) < 0.05) { angle = goal; goal = null; }
    } else {
      angle += speed * dt;
      speed *= Math.exp(-dt * 3);
      // Past the last of the rim that can be seen, it is drawn back.
      const over = angle > most ? angle - most : angle < -most ? angle + most : 0;
      if (over) { angle -= over * (1 - Math.exp(-dt * 9)); speed *= Math.exp(-dt * 14); }
      if (Math.abs(speed) < 0.4 && Math.abs(over) < 0.05) speed = 0;
    }
    show();
    if ((goal !== null || speed !== 0) && !grab) frame = requestAnimationFrame(tick); else last = 0;
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };
  /** Sends the sunrise to an angle (degrees from the top). At once with reduced motion. */
  function turn(to) {
    const { most } = shape();
    goal = clamp(to, -most, most); speed = 0;
    if (calm.matches) { angle = goal; goal = null; show(); } else wake();
  }

  section.addEventListener('pointerdown', (e) => {
    if (e.zcTaken || (e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('a, button, [data-own]') || !has(e.clientX, e.clientY)) return;
    e.zcTaken = true;
    const s = shape();
    grab = { id: e.pointerId, x: e.clientX, off: angle - angleAt(e.clientX, s), far: 0, at: performance.now(), lastX: e.clientX, lastT: performance.now(), v: 0 };
    goal = null; speed = 0;
    section.classList.add('turning');
  }, true);
  section.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) {
      if (e.pointerType === 'mouse') section.classList.toggle('over-planet', !e.target.closest('a, button, [data-own]') && has(e.clientX, e.clientY));
      return;
    }
    e.zcTaken = true;
    const s = shape(), now = performance.now(), to = angleAt(e.clientX, s) + grab.off;
    grab.far = Math.max(grab.far, Math.abs(e.clientX - grab.x));
    if (now > grab.lastT) grab.v = grab.v * 0.6 + ((angleAt(e.clientX, s) - angleAt(grab.lastX, s)) / ((now - grab.lastT) / 1000)) * 0.4;
    grab.lastX = e.clientX; grab.lastT = now;
    // Beyond the last of the rim in view it follows less and less.
    angle = Math.abs(to) > s.most ? Math.sign(to) * (s.most + (Math.abs(to) - s.most) * 0.25) : to;
    show();
  }, true);
  const drop = (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const was = grab; grab = null;
    section.classList.remove('turning');
    if (e.type === 'pointerup') e.zcTaken = true;
    if (e.type === 'pointerup' && was.far < 8 && performance.now() - was.at < 500) { turn(angleAt(e.clientX)); return; }
    speed = calm.matches || performance.now() - was.lastT > 120 ? 0 : clamp(was.v, -FAST, FAST);
    wake();
  };
  section.addEventListener('pointerup', drop, true);
  section.addEventListener('pointercancel', drop, true);
  section.addEventListener('pointerleave', (e) => { if (!grab) section.classList.remove('over-planet'); else drop(e); });

  /** How far the arrival has scrolled away, 0 to 1: the sun comes up with it. */
  function rise(p) {
    const up = clamp(p / 0.7, 0, 1);
    horizon.style.setProperty('--rise', (up * up * (3 - 2 * up)).toFixed(3));
  }
  show();
  return { has, rise, turn };
}
