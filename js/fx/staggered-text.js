// Staggered text: a heading's words drift down into place out of a soft blur, one after another, the first time the
// heading comes on screen (the owner's StaggeredText, without React or motion: the browser's own animations).
// Every heading marked [data-fx-stagger] gets it. The words stay the heading's real text, with the same spaces, so it
// reads and copies the same; with less motion asked for nothing moves. It plays once and is plain text after.

const FROM = { opacity: 0, transform: 'translateY(-0.42em)', filter: 'blur(10px)' };
const STEPS = [FROM, { opacity: 0.7, transform: 'translateY(0.05em)', filter: 'blur(5px)', offset: 0.5 }, { opacity: 1, transform: 'none', filter: 'blur(0)' }];
const GAP = 80, LENGTH = 600;

/** Splits `node`'s text into word spans (keeping its own child elements, such as <i>, whole). Returns the spans. */
export function split(node) {
  const words = [];
  const walk = (parent) => {
    for (const child of [...parent.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/);
        const bits = parts.map((part) => {
          if (!part) return null;
          if (/^\s+$/.test(part)) return document.createTextNode(part);
          const word = document.createElement('span');
          word.className = 'fx-word';
          word.textContent = part;
          words.push(word);
          return word;
        }).filter(Boolean);
        child.replaceWith(...bits);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (child.matches('br')) continue;
        if (child.childElementCount === 0 && !/\s/.test(child.textContent.trim())) {
          child.classList.add('fx-word');
          words.push(child);
        } else walk(child);
      }
    }
  };
  walk(node);
  return words;
}

function stagger(node) {
  const words = split(node);
  if (!words.length) return;
  for (const word of words) Object.assign(word.style, { opacity: '0' });
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    seen.disconnect();
    words.forEach((word, i) => {
      word.style.opacity = '';
      word.animate(STEPS, { duration: LENGTH, delay: i * GAP, easing: 'linear', fill: 'backwards' });
    });
  }, { threshold: 0.1 });
  seen.observe(node);
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const node of document.querySelectorAll('[data-fx-stagger]')) stagger(node);
}
