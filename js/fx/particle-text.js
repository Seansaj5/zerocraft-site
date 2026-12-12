// Particle text: the name ZeroCraft, made of small lavender and violet specks that fly together when it comes on
// screen and scatter from a mouse, then settle back (the owner's ParticleText). It closes the front page, just above
// the footer. It is decoration (the name is everywhere else as text), it sleeps once every speck is home, it stops when
// it is off screen, and with less motion asked for the specks are simply in place.

const COLOURS = ['#efe6ff', '#c9b2ff', '#a78bfa', '#8b5cf6'];
const SIZE = 1.6, GAP = 1.6, EASE = 0.05, FRICTION = 0.75, RADIUS = 120, STRENGTH = 4;

export function particleText(host, { text = 'ZeroCraft' } = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const ctx = canvas.getContext('2d');
  let specks = [], ratio = 1, raf = 0, onScreen = false, started = false;
  const mouse = { x: 0, y: 0, on: false };

  const build = () => {
    ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(host.clientWidth * ratio)), h = Math.max(1, Math.round(host.clientHeight * ratio));
    canvas.width = w;
    canvas.height = h;
    const family = getComputedStyle(document.documentElement).getPropertyValue('--serif').trim() || 'serif';
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const o = off.getContext('2d', { willReadFrequently: true });
    let size = h * 0.78;
    o.font = `400 ${size}px ${family}`;
    const wide = o.measureText(text).width;
    if (wide > w * 0.9) size *= (w * 0.9) / wide;
    o.font = `400 ${size}px ${family}`;
    o.textAlign = 'center';
    o.textBaseline = 'middle';
    o.fillStyle = '#fff';
    o.fillText(text, w / 2, h / 2);
    const data = o.getImageData(0, 0, w, h).data;
    const step = Math.max(2, Math.floor((SIZE + GAP) * ratio));
    const old = specks;
    specks = [];
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        if (data[(y * w + x) * 4 + 3] < 128) continue;
        const from = old[specks.length];
        specks.push({
          x: still ? x : from?.x ?? Math.random() * w, y: still ? y : from?.y ?? Math.random() * h,
          ox: x, oy: y, vx: 0, vy: 0, colour: COLOURS[(Math.random() * COLOURS.length) | 0],
        });
      }
    }
  };

  const draw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const size = SIZE * ratio;
    for (const colour of COLOURS) {
      ctx.fillStyle = colour;
      for (const p of specks) if (p.colour === colour) ctx.fillRect(Math.round(p.x), Math.round(p.y), size, size);
    }
  };

  const frame = () => {
    raf = 0;
    if (!onScreen || document.hidden) return;
    const r = RADIUS * ratio;
    let moving = false;
    for (const p of specks) {
      let fx = 0, fy = 0;
      if (mouse.on) {
        const mx = mouse.x - p.x, my = mouse.y - p.y, d = Math.hypot(mx, my);
        if (d < r) { const f = ((r - d) / r) * STRENGTH * 5; fx = (-mx / (d || 1)) * f; fy = (-my / (d || 1)) * f; }
      }
      p.vx = (p.vx + (p.ox - p.x) * EASE + fx) * FRICTION;
      p.vy = (p.vy + (p.oy - p.y) * EASE + fy) * FRICTION;
      p.x += p.vx;
      p.y += p.vy;
      if (Math.abs(p.vx) + Math.abs(p.vy) > 0.05 || Math.abs(p.ox - p.x) + Math.abs(p.oy - p.y) > 0.5) moving = true;
    }
    draw();
    if (moving || mouse.on) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf && onScreen && !still) raf = requestAnimationFrame(frame); };

  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (!onScreen) return;
    if (!started) { started = true; build(); draw(); }
    wake();
  }, { threshold: 0.25 }).observe(host);
  new ResizeObserver(() => { if (started) { build(); draw(); wake(); } }).observe(host);
  document.fonts?.ready.then(() => { if (started) { build(); wake(); } });
  if (!still && matchMedia('(pointer: fine)').matches) {
    host.addEventListener('pointermove', (e) => {
      const box = canvas.getBoundingClientRect();
      mouse.x = (e.clientX - box.left) * ratio;
      mouse.y = (e.clientY - box.top) * ratio;
      mouse.on = true;
      wake();
    });
    host.addEventListener('pointerleave', () => { mouse.on = false; wake(); });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
}

/** The sign-off at the end of the front page's main. */
export function mountSign() {
  const main = document.querySelector('main');
  if (!main || main.querySelector('.fx-sign')) return;
  const sign = Object.assign(document.createElement('div'), { className: 'fx-sign' });
  sign.setAttribute('aria-hidden', 'true');
  main.append(sign);
  particleText(sign);
}
