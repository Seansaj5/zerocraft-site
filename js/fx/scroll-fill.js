// Scroll fill: a paragraph's words go from its own soft ink to bright, one after another, as it is read down the
// screen, and back as it leaves. Nothing moves; only the colour of words changes, and both colours are readable.
// Marked [data-fx-fill]; used for the front page's section paragraphs. Off with less motion asked for.

import { split } from './staggered-text.js';

function fill(node) {
  const words = split(node);
  if (!words.length) return;
  node.classList.add('fx-fill');
  words.forEach((w) => w.classList.add('fx-fill-word'));
  let lit = -1, frame = 0;
  const draw = () => {
    frame = 0;
    const box = node.getBoundingClientRect(), h = innerHeight;
    // Starts as the paragraph's top passes 85% down the screen, full by the time its bottom reaches 55%.
    const p = Math.min(1, Math.max(0, (h * 0.85 - box.top) / (box.height + h * 0.3)));
    const n = Math.round(p * words.length);
    if (n === lit) return;
    words.forEach((w, i) => w.classList.toggle('on', i < n));
    lit = n;
  };
  const ask = () => { if (!frame) frame = requestAnimationFrame(draw); };
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) { addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); ask(); }
    else { removeEventListener('scroll', ask); removeEventListener('resize', ask); ask(); }
  }).observe(node);
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const node of document.querySelectorAll('[data-fx-fill]')) fill(node);
}
