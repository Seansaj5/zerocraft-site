// The 404's small game: one star is as lost as the visitor, and can be brought home.
//
//   drag     hold the star (finger or mouse) and carry it to the dark planet;
//   keys     with the star in focus, the arrow keys (or W A S D) move it; Shift moves it further;
//   tilt     on a phone, "Tilt to steer" asks for the phone's motion (only after that tap) and the star rolls
//            the way the phone leans.
//
// Inside the planet's ring the star is caught and settles into orbit; the way home (the page's own link) lights
// up, and a line says so for screen readers. Nothing here is needed to use the page: the links are always there.
//
// Kept light: nothing runs between touches (the star's idle wander is one CSS animation); the only loop is the
// tilt, and it stops when the tab is hidden, when the star is home, or when tilt is turned off.
//
// mountLost(root, sky) -> { reset, state } or null. `root` is the section; `sky` is what mountSpace returned
// (its well() bends the stars round the star while it is carried; a newer sky's pulse() is used if it is there).

const STEP = 24, LEAP = 72;      // one press of an arrow key, and with Shift, in CSS pixels
const SPEED = 320;               // tilted all the way, pixels a second
const LEAN = 24;                 // degrees of tilt that count as "all the way"
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function mountLost(root, sky) {
  const $ = (selector) => root.querySelector(selector);
  const star = $('[data-lost-star]'), home = $('[data-lost-home]'), say = $('[data-lost-say]'), hint = $('[data-lost-hint]');
  const tiltButton = $('[data-lost-tilt]'), again = $('[data-lost-again]'), way = $('a.btn');
  if (!star || !home) return null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const WORDS = { lost: hint?.textContent ?? '', keys: 'Arrow keys move it. Shift moves it further.', home: 'It is home. Now you.' };
  let x = 0, y = 0;                   // the star's centre, from the section's top left
  let share = null;                   // the same as a share of the section, kept for when the window changes size
  let won = false, held = null, far = Infinity, flight = null;
  let span = 420;                     // how far from the ring "far away" is: the whole way, from where the star starts

  const field = () => root.getBoundingClientRect();
  /** The planet's centre from the section's top left, and how near counts as home. */
  function harbour() {
    const f = field(), h = home.getBoundingClientRect();
    return { x: h.left + h.width / 2 - f.left, y: h.top + h.height / 2 - f.top, reach: h.width / 2 + parseFloat(getComputedStyle(home).getPropertyValue('--ring') || 30) };
  }
  /** Where the star may be: inside the section, clear of the top bar and the edges. */
  function bounds() {
    const f = field(), bar = document.querySelector('header.nav')?.getBoundingClientRect().height ?? 64;
    return { left: 26, right: f.width - 26, top: bar + 22, bottom: f.height - 26 };
  }
  function place() {
    star.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    const f = field();
    share = { x: x / f.width, y: y / f.height };
  }
  function start() {
    const f = field(), cs = getComputedStyle(root);
    x = f.width * (parseFloat(cs.getPropertyValue('--sx')) || 20) / 100;
    y = f.height * (parseFloat(cs.getPropertyValue('--sy')) || 76) / 100;
    const b = bounds();
    x = clamp(x, b.left, b.right); y = clamp(y, b.top, b.bottom);
    place();
    far = Infinity;
    const h = harbour();
    span = Math.max(260, Math.hypot(h.x - x, h.y - y) - h.reach);
    root.style.setProperty('--near', '0');
  }

  /** Bends the sky round the star while it is being moved. */
  function bend(strength) {
    if (!sky?.well) return;
    const f = field();
    sky.well(f.left + x, f.top + y, 150, strength);
  }

  /** Moves the star to (nx, ny), says whether that was nearer (for the keys), and catches it if it is near enough. */
  function move(nx, ny, { keys = false } = {}) {
    if (won) return;
    const b = bounds();
    x = clamp(nx, b.left, b.right); y = clamp(ny, b.top, b.bottom);
    place();
    const h = harbour(), d = Math.hypot(h.x - x, h.y - y);
    root.style.setProperty('--near', (1 - clamp((d - h.reach) / span, 0, 1)).toFixed(3));   // home warms as the star nears
    if (d <= h.reach) { win(); return; }
    if (keys && say) say.textContent = d < far - 0.5 ? 'Closer.' : d > far + 0.5 ? 'Further away.' : 'It cannot go further that way.';
    far = d;
    if (keys) star.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }

  function win() {
    won = true;
    const focused = document.activeElement === star, h = harbour();
    letGo();
    stopTilt();
    root.dataset.lost = 'home';
    root.style.setProperty('--near', '1');
    if (hint) hint.textContent = WORDS.home;
    if (say) say.textContent = 'The star is home. Now you: the link back to ZeroCraft is next.';
    way?.classList.add('beckons');
    if (again) again.hidden = false;
    if (tiltButton) tiltButton.hidden = true;   // nothing is left to steer
    sky?.well?.(0, 0, 0, 0);
    const f = field();
    sky?.pulse?.(f.left + h.x, f.top + h.y, 1);
    // The star falls in to the ring and is the planet's moon from here on (the stylesheet turns it).
    const land = () => { flight = null; star.hidden = true; };
    if (calm || !star.animate) land();
    else {
      flight = star.animate([{ translate: `${x}px ${y}px`, scale: 1, opacity: 1 }, { translate: `${h.x}px ${h.y - h.reach}px`, scale: 0.5, opacity: 0.2 }], { duration: 620, easing: 'cubic-bezier(.4, 0, .2, 1)' });
      flight.finished.then(land, land);
    }
    if (focused) way?.focus();
  }

  /** Loses it again: the game from the beginning. */
  function reset() {
    const focused = document.activeElement === again;
    flight?.cancel();
    won = false;
    star.hidden = false;
    root.dataset.lost = 'lost';
    way?.classList.remove('beckons');
    if (again) again.hidden = true;
    if (tiltButton) tiltButton.hidden = !canTilt;
    if (hint) hint.textContent = WORDS.lost;
    if (say) say.textContent = 'The star is lost again.';
    start();
    if (focused) star.focus();
  }

  // ---- carrying it ----
  function letGo() {
    if (!held) return;
    try { star.releasePointerCapture(held.id); } catch { /* it had gone already */ }
    held = null;
    star.classList.remove('held');
    bend(0);
  }
  star.addEventListener('pointerdown', (event) => {
    if (won || held || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const f = field();
    held = { id: event.pointerId, dx: event.clientX - f.left - x, dy: event.clientY - f.top - y };
    try { star.setPointerCapture(event.pointerId); } catch { /* an old browser: the move events below still come while over it */ }
    star.classList.add('held');
    bend(0.5);
  });
  star.addEventListener('pointermove', (event) => {
    if (!held || event.pointerId !== held.id) return;
    const f = field();
    move(event.clientX - f.left - held.dx, event.clientY - f.top - held.dy);
    if (held) bend(0.5);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) star.addEventListener(type, (event) => { if (held && event.pointerId === held.id) letGo(); });
  // (A long press on a phone must not open the browser's own menu over it.)
  star.addEventListener('contextmenu', (event) => event.preventDefault());

  // ---- the keys ----
  const WAYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
  star.addEventListener('keydown', (event) => {
    const dir = WAYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!dir || won || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();   // the arrows would scroll the page
    const by = event.shiftKey ? LEAP : STEP;
    move(x + dir[0] * by, y + dir[1] * by, { keys: true });
  });
  star.addEventListener('focus', () => { if (!won && hint && star.matches(':focus-visible')) hint.textContent = WORDS.keys; });
  star.addEventListener('blur', () => { if (!won && hint) hint.textContent = WORDS.lost; });

  // ---- tilting the phone: only ever after a tap that asks ----
  let canTilt = !!tiltButton && 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;
  let tilting = false, lean = null, level = null, frame = 0, before = 0, waiting = 0;
  const onLean = (event) => {
    if (event.gamma === null || event.beta === null) return;
    lean = { x: event.gamma, y: event.beta };
    level ??= { ...lean };   // however the phone is held when it starts is "level"
  };
  function roll(now) {
    frame = 0;
    if (!tilting || won || document.hidden) return;
    const dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    if (lean && !held) {
      const vx = clamp((lean.x - level.x) / LEAN, -1, 1), vy = clamp((lean.y - level.y) / LEAN, -1, 1);
      if (Math.abs(vx) > 0.06 || Math.abs(vy) > 0.06) move(x + vx * SPEED * dt, y + vy * SPEED * dt);
    }
    if (tilting && !won) frame = requestAnimationFrame(roll);
  }
  function startTilt() {
    tilting = true; lean = null; level = null;
    window.addEventListener('deviceorientation', onLean);
    tiltButton.setAttribute('aria-pressed', 'true');
    tiltButton.textContent = 'Stop tilting';
    if (say) say.textContent = 'Tilt your phone: the star rolls the way it leans.';
    before = performance.now();
    frame = requestAnimationFrame(roll);
    // A touch screen with no motion sensor never answers: say so, and go back to dragging.
    waiting = setTimeout(() => { if (tilting && !lean) { stopTilt(); canTilt = false; tiltButton.hidden = true; if (say) say.textContent = 'This device did not say how it is held. Drag the star instead.'; } }, 1800);
  }
  function stopTilt() {
    if (!tilting) return;
    tilting = false;
    clearTimeout(waiting);
    cancelAnimationFrame(frame); frame = 0;
    window.removeEventListener('deviceorientation', onLean);
    tiltButton?.setAttribute('aria-pressed', 'false');
    if (tiltButton) tiltButton.textContent = 'Tilt to steer';
  }
  if (tiltButton) {
    tiltButton.hidden = !canTilt;
    tiltButton.addEventListener('click', async () => {
      if (tilting) { stopTilt(); if (say) say.textContent = 'Tilt is off.'; return; }
      if (won) return;
      try {
        const ask = window.DeviceOrientationEvent?.requestPermission;
        if (typeof ask === 'function' && await ask.call(window.DeviceOrientationEvent) !== 'granted') throw new Error('refused');
      } catch {
        canTilt = false;
        tiltButton.hidden = true;
        if (say) say.textContent = 'This phone will not share how it is held. Drag the star instead.';
        return;
      }
      startTilt();
    });
  }
  document.addEventListener('visibilitychange', () => { if (tilting && !document.hidden && !frame) { before = performance.now(); frame = requestAnimationFrame(roll); } });

  again?.addEventListener('click', reset);

  // The window changed shape (a phone turned, a foldable opened): the star keeps its place as a share of the section.
  let wide = innerWidth;
  window.addEventListener('resize', () => {
    if (innerWidth === wide || won) { wide = innerWidth; return; }   // a phone's address bar coming and going changes only the height
    wide = innerWidth;
    const f = field(), b = bounds();
    x = clamp((share?.x ?? 0.2) * f.width, b.left, b.right); y = clamp((share?.y ?? 0.76) * f.height, b.top, b.bottom);
    place();
  });

  root.dataset.lost = 'lost';
  start();
  return { reset, state: () => ({ x, y, won, tilting, home: harbour() }) };
}
