// The countdown's orbit: a ring round the time left, with a small moon on it that goes round once a minute, in
// step with the seconds. And the moment the countdown reaches zero.
//
//   drag     drag sideways across the ring and the moon goes with your finger; let go and it keeps going, slows,
//            and finds its way back to where the seconds say it should be;
//   tap      a tap (or Enter, or Space: the ring is a real button) sends it once round;
//   flick    a hard enough spin throws a shooting star off the moon;
//   zero     when the countdown reaches zero while you are watching, the ring flares, light rolls out across the
//            sky, shooting stars cross, and the page says the server is open. Arriving after the launch, the page
//            simply says so.
//
// js/countdown.js owns the numbers; this only watches for the "live" mark it leaves. With reduced motion nothing
// moves by itself: the moon rests where the seconds put it when the page opened, and still answers a spin.
// opens.dataset.state is "counting" or "open"; opens.dataset.opened is "now" if it happened during this visit;
// opens.dataset.spins and .flung count what the player has done, for the tests.

const TAU = Math.PI * 2;
const FLING = 9;   // radians a second: spin it faster than this and a shooting star comes off

/** Starts the orbit in `opens` (the block that holds the countdown). `sky` is what mountSpace returned. */
export function mountOrbit(opens, { sky } = {}) {
  const button = opens?.querySelector('[data-orbit]'), ring = opens?.querySelector('[data-ring]'), timer = opens?.querySelector('[data-countdown]');
  if (!button || !ring || !timer) return null;
  const moon = ring.querySelector('.moon'), ghosts = [...ring.querySelectorAll('.ghost')], line = opens.querySelector('[data-open]');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let extra = 0, speed = 0, frame = 0, last = 0, drawn = 0, seen = true, grab = null, flung = false;
  let size = { w: 0, h: 0 }, rest = 0;
  const truth = () => ((Date.now() / 1000) % 60) / 60 * TAU - Math.PI / 2;   // on the minute the moon is at the top
  const measure = () => { size = { w: ring.clientWidth, h: ring.clientHeight }; };

  /** Where on the ring an angle is, in the ring's own box. The top half is the far side: smaller and dimmer. */
  const place = (el, a, dim = 1) => {
    const x = size.w / 2 + Math.cos(a) * (size.w / 2 - 1), y = size.h / 2 + Math.sin(a) * (size.h / 2 - 1), near = (Math.sin(a) + 1) / 2;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${(0.62 + 0.5 * near).toFixed(3)})`;
    el.style.opacity = ((0.4 + 0.6 * near) * dim).toFixed(3);
  };
  function show() {
    const a = (calm.matches && !speed && !grab && Math.abs(extra) < 0.001 ? rest : truth()) + extra;
    place(moon, a);
    const fast = Math.min(1, Math.abs(speed) / 5);
    ghosts.forEach((ghost, i) => place(ghost, a - Math.sign(speed || 1) * (i + 1) * 0.07 * (0.4 + fast), fast * (0.5 - i * 0.14)));
  }
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const moving = speed !== 0 || Math.abs(extra % TAU) > 0.001 || grab;
    if (!grab) {
      extra += speed * dt;
      speed *= Math.exp(-dt * 1.5);
      if (Math.abs(speed) < 0.7) {
        // Slow enough: it settles back to where the seconds say, by the shorter way round.
        speed = 0;
        const home = Math.round(extra / TAU) * TAU;
        extra += (home - extra) * (1 - Math.exp(-dt * 3.5));
        if (Math.abs(home - extra) < 0.002) { extra = 0; flung = false; rest = truth(); }
      }
    }
    // At rest the moon moves a few pixels a second: twenty frames a second is plenty.
    if (moving || now - drawn > 50) { drawn = now; show(); }
    if (seen && !document.hidden && (moving || !calm.matches)) frame = requestAnimationFrame(tick); else last = 0;
  }
  const wake = () => { if (!frame && seen && !document.hidden) frame = requestAnimationFrame(tick); };

  /** The moon's place and heading in the window: for the shooting star a hard spin throws off. */
  function fling() {
    if (flung || !sky?.shoot) return;
    flung = true;
    const box = ring.getBoundingClientRect(), a = truth() + extra, way = Math.sign(speed);
    const heading = Math.atan2(Math.cos(a) * size.h * way, -Math.sin(a) * size.w * way);
    sky.shoot({ x: box.left + size.w / 2 + Math.cos(a) * size.w / 2, y: box.top + size.h / 2 + Math.sin(a) * size.h / 2, angle: heading, speed: 520, life: 1.5 });
    opens.dataset.flung = String(Number(opens.dataset.flung ?? 0) + 1);
  }
  function spin(by) {
    speed = Math.max(-26, Math.min(26, speed + by));
    opens.dataset.spins = String(Number(opens.dataset.spins ?? 0) + 1);
    if (Math.abs(speed) >= FLING) fling();
    wake();
  }

  button.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    grab = { id: e.pointerId, x: e.clientX, far: 0, v: 0, t: performance.now() };
    speed = 0;
    try { button.setPointerCapture(e.pointerId); } catch { /* the pointer has already gone */ }
    wake();
  });
  button.addEventListener('pointermove', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const now = performance.now(), dx = e.clientX - grab.x, turn = -dx / Math.max(60, size.w / 2);   // along the near side of the ring
    grab.far += Math.abs(dx);
    if (now > grab.t) grab.v = grab.v * 0.5 + (turn / ((now - grab.t) / 1000)) * 0.5;
    grab.x = e.clientX; grab.t = now;
    extra += turn;
  });
  const drop = (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const was = grab; grab = null;
    // (The click a mouse sends after a drag is not another spin. A finger sends none, so the mark is soon forgotten.)
    if (was.far >= 8) { button.dataset.dragged = '1'; setTimeout(() => delete button.dataset.dragged, 120); spin(performance.now() - was.t > 120 ? 0 : was.v); }
    wake();
  };
  button.addEventListener('pointerup', drop);
  button.addEventListener('pointercancel', drop);
  // A tap, or the keyboard: once round.
  button.addEventListener('click', () => { if (button.dataset.dragged) { delete button.dataset.dragged; return; } spin(7.5); });

  // ---- zero ----
  function open(now) {
    opens.dataset.state = 'open';
    if (line) { line.hidden = false; line.textContent = 'The server is open.'; }
    button.setAttribute('aria-label', 'The server is open. Spin the orbit');
    if (!now) return;
    opens.dataset.opened = 'now';
    opens.classList.add('opening-now');
    setTimeout(() => opens.classList.remove('opening-now'), 4200);
    if (calm.matches) return;
    const box = ring.getBoundingClientRect(), x = box.left + box.width / 2, y = box.top + box.height / 2;
    sky?.pulse?.(x, y, 1);
    setTimeout(() => sky?.pulse?.(x, y, 0.7), 650);
    // Six shooting stars fan up and out from behind the planet, one of them golden.
    for (let i = 0; i < 6; i++) setTimeout(() => sky?.shoot?.({ x: x + (i - 2.5) * box.width * 0.16, y: y - 30, angle: -Math.PI / 2 + (i - 2.5) * 0.36, speed: 380 + (i % 3) * 60, life: 2.1, gold: i === 3 }), 180 + i * 190);
    spin(16);
  }
  opens.dataset.state = 'counting';
  if (timer.dataset.live) open(false);
  else {
    const watch = new MutationObserver(() => { if (timer.dataset.live) { watch.disconnect(); open(true); } });
    watch.observe(timer, { attributes: true, attributeFilter: ['data-live'] });
  }

  measure(); rest = truth(); show();
  addEventListener('resize', () => { measure(); show(); });
  addEventListener('zc:duo', () => requestAnimationFrame(() => { measure(); show(); }));
  if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { seen = entries.at(-1).isIntersecting; if (seen) { measure(); wake(); } }).observe(opens);
  document.addEventListener('visibilitychange', wake);
  wake();
  return { spin };
}
