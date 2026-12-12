// Text scramble: pointed at with a mouse, a link's letters flicker through others and settle back, left to right, in
// under half a second. Its name for a screen reader never changes (aria-label is set to the real words), its width is
// held so nothing beside it moves, and it is only for a mouse or trackpad, with motion allowed.

const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghkmnpqrstuvwxyz0123456789';
const LENGTH = 420;

function scramble(link) {
  const node = [...link.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
  if (!node) return;
  const real = node.textContent;
  if (!link.hasAttribute('aria-label')) link.setAttribute('aria-label', link.textContent.trim());
  let frame = 0;
  const stop = () => { cancelAnimationFrame(frame); frame = 0; node.textContent = real; link.style.width = ''; link.classList.remove('fx-scrambling'); };
  link.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse' || frame) return;
    link.style.width = `${link.getBoundingClientRect().width}px`;
    link.classList.add('fx-scrambling');
    const t0 = performance.now();
    const tick = (now) => {
      const p = (now - t0) / LENGTH;
      if (p >= 1) { stop(); return; }
      const settled = Math.floor(p * real.length * 1.15);
      node.textContent = [...real].map((ch, i) => (i < settled || ch === ' ' ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  });
  link.addEventListener('blur', stop);
}

export function mountScramble(links) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  links.forEach(scramble);
}
