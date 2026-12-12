// A few tiny sparks where something lands: one small canvas laid over a box, a handful of square specks a burst, each
// flying a little way out, slowing and fading in a third of a second. No glow, no trails, no blending: just specks.
//
//   import { createSparks, colourOf } from './fx/sparks.js';
//   const sparks = createSparks(box);               // box is a positioned element; the canvas covers it, ignores the pointer
//   sparks.emit(280, () => ({ x, y, color }));      // 280 ms from now, a burst at x, y (CSS pixels inside the box)
//   sparks.stop();                                  // nothing more, and nothing left on the screen
//   sparks.destroy();                               // takes the canvas away
//
// It draws only while there is something to draw, and returns null where there is no 2D canvas. Callers keep it away
// from visitors who asked for less motion (it does not look at that itself).
// colourOf(img) is the colour an image mostly is (a few sampled pixels, lifted a little so it shows on the dark).

const TAU = Math.PI * 2;
const cache = new Map();

/** The colour of what a picture mostly shows, as "rgb(r g b)"; `fallback` where it cannot be read or is empty. */
export function colourOf(img, fallback) {
  try {
    if (!img || !img.complete || !img.naturalWidth) return fallback;
    const hit = cache.get(img.currentSrc || img.src);
    if (hit) return hit;
    const canvas = img.ownerDocument.createElement('canvas');
    canvas.width = canvas.height = 8;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(img, 0, 0, 8, 8);
    const data = context.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      // Pixels that are colourful (or bright) count for more than the greys and the dark edges.
      const high = Math.max(data[i], data[i + 1], data[i + 2]), low = Math.min(data[i], data[i + 1], data[i + 2]), w = 0.25 + (high - low) / 255 + high / 510;
      r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w; n += w;
    }
    if (!n) return fallback;
    const lift = (v) => Math.round(Math.min(255, v / n * 0.82 + 255 * 0.18));
    const colour = `rgb(${lift(r)} ${lift(g)} ${lift(b)})`;
    cache.set(img.currentSrc || img.src, colour);
    return colour;
  } catch {
    return fallback;
  }
}

export function createSparks(box, { count = 5, life = { min: 260, max: 420 }, reach = { min: 9, max: 22 }, size = { min: 1.8, max: 2.8 }, dpr = 2 } = {}) {
  const doc = box.ownerDocument, view = doc.defaultView;
  const canvas = doc.createElement('canvas');
  const context = canvas.getContext?.('2d');
  if (!context) return null;
  canvas.className = 'fx-sparks';
  canvas.setAttribute('aria-hidden', 'true');
  box.append(canvas);

  let queue = [], specks = [], frame = 0, ratio = 1, w = 0, h = 0;
  const fit = () => {
    ratio = Math.min(view.devicePixelRatio || 1, dpr);
    const nw = box.clientWidth, nh = box.clientHeight;
    if (nw === w && nh === h) return;
    w = nw;
    h = nh;
    canvas.width = Math.max(1, Math.round(w * ratio));
    canvas.height = Math.max(1, Math.round(h * ratio));
  };
  const between = ({ min, max }) => min + Math.random() * (max - min);

  const burst = ({ x, y, color }, now) => {
    for (let i = 0; i < count; i++) {
      // Out and a little upward, never straight down.
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * TAU * 0.72, life0 = between(life), far = between(reach);
      specks.push({ x, y, dx: Math.cos(angle) * far, dy: Math.sin(angle) * far, born: now, life: life0, size: between(size), color, turn: Math.random() * TAU });
    }
  };
  const tick = (now) => {
    frame = 0;
    while (queue.length && queue[0].due <= now) { const next = queue.shift(), point = next.at(); if (point) burst(point, now); }
    fit();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, w, h);
    specks = specks.filter((s) => now - s.born < s.life);
    for (const s of specks) {
      const t = (now - s.born) / s.life, move = 1 - (1 - t) ** 3;    // fast out, then slowing
      context.globalAlpha = (1 - t) ** 1.5 * 0.9;
      context.fillStyle = s.color;
      const side = s.size * (1 - t * 0.4), px = s.x + s.dx * move, py = s.y + s.dy * move + t * t * 5;
      context.translate(px, py);
      context.rotate(s.turn + t * 2);
      context.fillRect(-side / 2, -side / 2, side, side);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    if (queue.length || specks.length) frame = view.requestAnimationFrame(tick);
    else context.clearRect(0, 0, w, h);
  };
  const wake = () => { if (!frame) frame = view.requestAnimationFrame(tick); };
  const stop = () => {
    queue = [];
    specks = [];
    if (frame) view.cancelAnimationFrame(frame);
    frame = 0;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
  };
  return {
    canvas,
    /** `at()` is asked `delay` ms from now for where the burst is ({ x, y, color }), or null for none. */
    emit(delay, at) {
      queue.push({ due: view.performance.now() + delay, at });
      queue.sort((a, b) => a.due - b.due);
      wake();
    },
    stop,
    destroy() { stop(); canvas.remove(); },
  };
}
