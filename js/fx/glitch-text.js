// Glitch text: with a mouse over a heading, the letters near the pointer split into three coloured copies (violet, pink,
// blue) that push away from it and spring back when it leaves (the owner's GlitchText). The heading itself stays plain
// text: the copies are drawn on a canvas laid over it, so nothing about reading, selecting or finding it changes.
// Only for a mouse or trackpad, never under reduced motion; it draws only while something is moving.

const COLOURS = ['#8b5cf6', '#ff7ad9', '#5cc8f5'];
const LAYERS = [0.5, 0.7, 0.6];
const RADIUS = 170;

function glitch(heading) {
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-glitch';
  canvas.setAttribute('aria-hidden', 'true');
  heading.append(canvas);
  const ctx = canvas.getContext('2d');
  let chars = [], ratio = 1, raf = 0, inside = false;
  const pointer = { x: -1e4, y: -1e4 };

  // Where every letter of the heading is, measured from the page's own layout (so line breaks, the italic word and the
  // font are exactly the heading's).
  const measure = () => {
    ratio = Math.min(devicePixelRatio || 1, 2);
    const box = heading.getBoundingClientRect();
    canvas.width = Math.round(box.width * ratio);
    canvas.height = Math.round(box.height * ratio);
    chars = [];
    const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const style = getComputedStyle(node.parentElement);
      const font = `${style.fontStyle} ${style.fontWeight} ${parseFloat(style.fontSize) * ratio}px ${style.fontFamily}`;
      for (let i = 0; i < node.length; i++) {
        const ch = node.data[i];
        if (/\s/.test(ch)) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getBoundingClientRect();
        const cx = (r.left - box.left) * ratio, cy = (r.top - box.top + r.height / 2) * ratio;
        LAYERS.forEach((layer, n) => chars.push({ ch, font, cx, cy, dx: cx, dy: cy, layer, colour: COLOURS[n] }));
      }
    }
  };

  const frame = () => {
    raf = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'middle';
    ctx.globalCompositeOperation = 'lighter';
    const r = RADIUS * ratio;
    let moving = false;
    for (const c of chars) {
      const d = Math.hypot(pointer.x - c.cx, pointer.y - c.cy);
      let tx = c.cx, ty = c.cy;
      if (inside && d < r) {
        const angle = Math.atan2(c.cy - pointer.y, c.cx - pointer.x);
        const push = (c.layer * d * (r - d)) / r * 0.14;
        tx += push * Math.cos(angle);
        ty += push * Math.sin(angle);
      }
      c.dx += (tx - c.dx) * 0.2;
      c.dy += (ty - c.dy) * 0.2;
      const off = Math.hypot(c.dx - c.cx, c.dy - c.cy);
      if (off > 0.3 || (inside && d < r)) moving = true;
      if (off < 0.5) continue;
      ctx.globalAlpha = Math.min(1, off / 5) * 0.55;
      ctx.font = c.font;
      ctx.fillStyle = c.colour;
      ctx.fillText(c.ch, c.dx, c.dy);
    }
    ctx.globalAlpha = 1;
    if (moving) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };

  heading.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!chars.length) measure();
    const box = heading.getBoundingClientRect();
    pointer.x = (e.clientX - box.left) * ratio;
    pointer.y = (e.clientY - box.top) * ratio;
    inside = true;
    wake();
  });
  heading.addEventListener('pointerleave', () => { inside = false; wake(); });
  new ResizeObserver(() => { chars = []; ctx.clearRect(0, 0, canvas.width, canvas.height); }).observe(heading);
  document.fonts?.ready.then(() => { chars = []; });
}

if (matchMedia('(pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const heading of document.querySelectorAll('[data-fx-glitch]')) glitch(heading);
}
