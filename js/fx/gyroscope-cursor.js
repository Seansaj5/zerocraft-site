// Gyroscope cursor: inside one part of a page, the mouse pointer becomes a small violet arrow that leans into the way it
// is moving and springs back to rest, dips when pressed with a ring going out, grows over things that can be pressed,
// and shows a word beside it where a thing asks for one (data-cursor-label). The owner's GyroscopeCursor without React,
// and without its "agent" mode (a cursor that moves by itself): here it only ever follows a real mouse.
// Touch, pens and reduced motion keep the normal pointer; so do text fields, so typing looks as it always does.

const TAU = Math.PI * 2, SUB = 1 / 240;
const PRESSABLE = 'a[href],button:not(:disabled),[role="button"],[role="tab"],[role="option"],summary,label[for],select,input[type="checkbox"],input[type="radio"],input[type="range"]';
const TEXTUAL = 'input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]),textarea,[contenteditable]:not([contenteditable="false"])';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const wrap = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);
const near = (a, ref) => ref + wrap(a - ref);
// One damped spring, stepped finely so it stays steady at any frame rate. Returns [value, velocity].
function spring(x, v, to, omega, zeta, dt) {
  for (let left = dt; left > 1e-6; left -= SUB) {
    const h = Math.min(SUB, left);
    v += (omega * omega * (to - x) - 2 * zeta * omega * v) * h;
    x += v * h;
  }
  return [x, v];
}
// The arrow: a notched dart with rounded corners, its tip at the origin, pointing along +x.
function dart(len) {
  const half = len / 2, pts = [[0, 0, len * 0.09], [-len, -half, len * 0.16], [-len * 0.8, 0, len * 0.12], [-len, half, len * 0.16]];
  let d = '';
  pts.forEach(([x, y, r], i) => {
    const [px, py] = pts[(i + 3) % 4], [qx, qy] = pts[(i + 1) % 4];
    const lp = Math.hypot(px - x, py - y), lq = Math.hypot(qx - x, qy - y);
    d += `${i ? 'L' : 'M'}${(x + (px - x) / lp * r).toFixed(2)} ${(y + (py - y) / lp * r).toFixed(2)}Q${x} ${y} ${(x + (qx - x) / lq * r).toFixed(2)} ${(y + (qy - y) / lq * r).toFixed(2)}`;
  });
  return `${d}Z`;
}

export function gyroscopeCursor(zone, { size = 20, outline = 2.5, rest = -45 } = {}) {
  const layer = Object.assign(document.createElement('div'), { className: 'fx-gyro' });
  layer.setAttribute('aria-hidden', 'true');
  const pad = outline + 2, w = size + pad * 2;
  layer.innerHTML = `<i class="fx-gyro-ring"></i><i class="fx-gyro-ring"></i><i class="fx-gyro-ring"></i><span class="fx-gyro-tag"></span><div class="fx-gyro-body"><svg viewBox="${-size - pad} ${-size / 2 - pad} ${w} ${w}" width="${w}" height="${w}" style="left:${-size - pad}px;top:${-size / 2 - pad}px;transform-origin:${size + pad}px ${size / 2 + pad}px"><path d="${dart(size)}" stroke-width="${outline * 2}" stroke-linejoin="round" paint-order="stroke"/></svg></div>`;
  document.body.append(layer);
  const body = layer.querySelector('.fx-gyro-body'), arrow = layer.querySelector('svg'), tag = layer.querySelector('.fx-gyro-tag');
  const rings = [...layer.querySelectorAll('.fx-gyro-ring')];
  let ringAt = 0;

  const restAngle = ((rest - 90) * Math.PI) / 180;
  const p = { x: 0, y: 0, vx: 0, vy: 0, t: 0, inside: false, fresh: true, heard: 0 };
  const s = { angle: restAngle, spin: 0, aim: restAngle, fast: -1e9, stretch: 0, press: 0, pressV: 0, down: false, hover: 0, hoverV: 0, on: 0, onV: 0, lx: 0, ly: 0, lvx: 0, lvy: 0, show: 0, showV: 0 };
  let pressable = false, textual = false, word = '', shown = '', raf = 0, last = 0, flip = 1;

  const look = (target) => {
    const node = target?.nodeType === 1 ? target : null;
    textual = !!node?.closest(TEXTUAL);
    pressable = !!node?.closest(PRESSABLE);
    word = node?.closest('[data-cursor-label]')?.getAttribute('data-cursor-label') ?? '';
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };

  function frame(stamp) {
    raf = 0;
    const dt = last ? clamp((stamp - last) / 1000, 0, 0.05) : 1 / 60;
    last = stamp;
    const now = performance.now() / 1000;
    if (now - p.heard > 0.03) { const k = Math.exp(-dt / 0.05); p.vx *= k; p.vy *= k; }
    const speed = Math.hypot(p.vx, p.vy);
    // Lean into fast movement; back to rest a moment after it slows.
    if (smooth((speed - 40) / 260) > 0.25) { s.aim = near(Math.atan2(p.vy, p.vx), s.angle); s.fast = now; }
    else if (now - s.fast > 0.45) s.aim = near(restAngle, s.angle);
    const restNear = near(restAngle, s.angle);
    let off = wrap(s.aim - restNear);
    if (Math.abs(off) > Math.PI * 0.9) off = Math.abs(off) * flip; else flip = Math.sign(off) || 1;
    const to = near(restNear + off, s.angle);
    [s.angle, s.spin] = spring(s.angle, s.spin, to, TAU * 2.6, 0.75, dt);
    s.stretch += (0.1 * smooth((speed - 120) / 1600) - s.stretch) * (1 - Math.exp(-dt / 0.06));
    [s.press, s.pressV] = spring(s.press, s.pressV, s.down ? 1 : 0, 42, 0.5, dt);
    [s.hover, s.hoverV] = spring(s.hover, s.hoverV, p.inside && pressable ? 1 : 0, 26, 0.72, dt);
    const onTo = p.inside && !textual ? 1 : 0;
    [s.on, s.onV] = spring(s.on, s.onV, onTo, 24, 0.9, dt);
    const on = clamp(s.on, 0, 1);
    const scale = (0.62 + 0.38 * on) * (1 - 0.16 * s.press) * (1 + 0.14 * s.hover);
    body.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    body.style.opacity = on.toFixed(3);
    arrow.style.transform = `rotate(${s.angle.toFixed(4)}rad) scale(${(scale * (1 + s.stretch)).toFixed(4)}, ${(scale * (1 - s.stretch * 0.45)).toFixed(4)})`;
    // The word trails a little behind, on its own spring.
    if (word && word !== shown) { tag.textContent = word; if (shown) s.showV += 4; shown = word; }
    const showTo = word ? on : 0;
    [s.show, s.showV] = spring(s.show, s.showV, showTo, 24, 0.8, dt);
    const ax = p.x + size * 0.58 + outline, ay = p.y + size * 0.82 + outline;
    [s.lx, s.lvx] = spring(s.lx, s.lvx, ax, 34, 0.86, dt);
    [s.ly, s.lvy] = spring(s.ly, s.lvy, ay, 34, 0.86, dt);
    const show = clamp(s.show, 0, 1.2);
    tag.style.transform = `translate3d(${s.lx.toFixed(1)}px, ${s.ly.toFixed(1)}px, 0) scale(${(0.7 + 0.3 * show).toFixed(3)})`;
    tag.style.opacity = clamp(show, 0, 1).toFixed(3);
    const busy = speed > 1 || Math.abs(s.spin) > 1e-3 || Math.abs(to - s.angle) > 1e-3 || Math.abs(s.pressV) > 1e-3 || Math.abs(s.hoverV) > 1e-3
      || Math.abs(s.on - onTo) > 1e-3 || Math.abs(s.show - showTo) > 1e-3 || Math.abs(s.lx - ax) > 0.05 || Math.abs(s.ly - ay) > 0.05 || now - s.fast < 0.5;
    if (busy) wake(); else last = 0;
  }

  const track = (e) => {
    if (e.pointerType !== 'mouse') return;
    for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const t = m.timeStamp / 1000;
      if (p.fresh) { p.vx = p.vy = 0; p.fresh = false; s.lx = m.clientX; s.ly = m.clientY; }
      else { const gap = Math.max(t - p.t, 0.004), k = 1 - Math.exp(-gap / 0.045); p.vx += ((m.clientX - p.x) / gap - p.vx) * k; p.vy += ((m.clientY - p.y) / gap - p.vy) * k; }
      p.x = m.clientX; p.y = m.clientY; p.t = t;
    }
    p.heard = performance.now() / 1000;
    if (!p.inside) { p.inside = true; zone.classList.add('fx-gyro-on'); }
    look(e.target);
    wake();
  };
  const leave = () => { p.inside = false; p.fresh = true; s.down = false; zone.classList.remove('fx-gyro-on'); wake(); };
  zone.addEventListener('pointermove', track, { passive: true });
  zone.addEventListener('pointerover', track, { passive: true });
  zone.addEventListener('pointerleave', leave);
  zone.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button > 0) return;
    track(e);
    s.down = true;
    if (textual) return;
    const ring = rings[ringAt++ % rings.length];
    ring.getAnimations().forEach((a) => a.cancel());
    ring.animate([{ transform: `translate3d(${p.x}px, ${p.y}px, 0) scale(.12)`, opacity: 0.9 }, { transform: `translate3d(${p.x}px, ${p.y}px, 0) scale(1)`, opacity: 0 }],
      { duration: 560, easing: 'cubic-bezier(.16,.84,.3,1)', fill: 'forwards' });
    wake();
  }, { passive: true });
  addEventListener('pointerup', () => { s.down = false; wake(); }, { passive: true });
  addEventListener('blur', leave);
  addEventListener('scroll', () => { if (p.inside) { look(document.elementFromPoint(p.x, p.y)); wake(); } }, { passive: true, capture: true });
}

if (matchMedia('(pointer: fine)').matches && matchMedia('(hover: hover)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const zone = document.querySelector('[data-fx-gyro]');
  if (zone) gyroscopeCursor(zone);
}
