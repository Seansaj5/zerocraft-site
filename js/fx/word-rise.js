// Word rise: a heading's words come up one after another from behind an unseen line, the first time it is on screen.
// The words stay the heading's own text (each is only wrapped), so it reads and copies the same; it plays once, and
// with less motion asked for nothing moves. Marked [data-fx-rise]; used for the front page's section headings.

import { split } from './staggered-text.js';

const GAP = 70, LENGTH = 760, EASE = 'cubic-bezier(.2, .75, .15, 1)';
const FROM = { transform: 'translateY(108%) rotate(3deg)', opacity: 0.2 };

function rise(node) {
  const words = split(node);
  if (!words.length) return;
  for (const word of words) {
    const mask = document.createElement('span');
    mask.className = 'fx-rise-mask';
    word.replaceWith(mask);
    mask.append(word);
    word.classList.add('fx-rise-word');
    Object.assign(word.style, FROM);
  }
  node.classList.add('fx-rise');
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    seen.disconnect();
    words.forEach((word, i) => {
      word.style.transform = ''; word.style.opacity = '';
      word.animate([FROM, { transform: 'none', opacity: 1 }], { duration: LENGTH, delay: 90 + i * GAP, easing: EASE, fill: 'backwards' });
    });
  }, { threshold: 0.35 });
  seen.observe(node);
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const node of document.querySelectorAll('[data-fx-rise]')) rise(node);
}
