// Blur highlight: a paragraph comes into focus as it scrolls into view, and its key words are then marked with a soft
// violet stroke that sweeps in from the left (the owner's BlurHighlight, without React or motion). It plays once. The
// words are the paragraph's own; only their background is drawn. With less motion asked for, the marks are simply there.

const SHARP = [{ opacity: 0.3, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0)' }];

/** Wraps each of `phrases` (first time each appears) in `node` in a mark. Returns the marks. */
function mark(node, phrases) {
  const marks = [];
  for (const phrase of phrases) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const at = text.data.indexOf(phrase);
      if (at < 0) continue;
      const rest = text.splitText(at);
      rest.splitText(phrase.length);
      const span = Object.assign(document.createElement('span'), { className: 'fx-mark' });
      rest.replaceWith(span);
      span.append(rest);
      marks.push(span);
      break;
    }
  }
  return marks;
}

export function blurHighlight(node, phrases) {
  const marks = mark(node, phrases);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { marks.forEach((m) => m.classList.add('on')); return; }
  node.style.opacity = '0.3';
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    seen.disconnect();
    node.style.opacity = '';
    node.animate(SHARP, { duration: 800, easing: 'cubic-bezier(.25,.1,.25,1)', fill: 'backwards' });
    setTimeout(() => marks.forEach((m) => m.classList.add('on')), 400);
  }, { threshold: 0.5 });
  seen.observe(node);
}
