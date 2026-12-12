// Ghost type: under a heading, an ending is suggested in faint "ghost" letters, a Tab key shows, and the ending is
// accepted with a violet sweep, as in a code editor (the owner's GhostType, without React). It goes through its
// endings once and stays on the last. The heading's own words never change: the endings sit in their own line, hidden
// from screen readers, with room kept for the longest so nothing below jumps. Hover pauses it; a click accepts now.
// With less motion asked for it shows the last ending, still.

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export function ghostType(heading, endings) {
  const host = Object.assign(document.createElement('span'), { className: 'fx-ghost' });
  host.setAttribute('aria-hidden', 'true');
  for (const ending of endings) host.append(Object.assign(document.createElement('span'), { className: 'fx-ghost-room', textContent: `${ending} Tab` }));
  const line = Object.assign(document.createElement('span'), { className: 'fx-ghost-line' });
  const kept = document.createElement('span');
  const caret = Object.assign(document.createElement('span'), { className: 'fx-ghost-caret' });
  const ghost = Object.assign(document.createElement('span'), { className: 'fx-ghost-faint' });
  const key = Object.assign(document.createElement('span'), { className: 'fx-ghost-key', textContent: 'Tab' });
  line.append(kept, caret, ghost, key);
  host.append(line);
  // Its own line just under the heading (not inside it, so the heading's words stay exactly the heading's), at a size
  // taken from the heading's own.
  heading.after(host);
  const fit = () => { host.style.fontSize = `${parseFloat(getComputedStyle(heading).fontSize) * 0.4}px`; };
  fit();
  new ResizeObserver(fit).observe(heading);
  // Under a centred heading the line sits centred as a block, its words still starting at its left like an editor's.
  host.style.setProperty('--ghost-at', getComputedStyle(heading).textAlign === 'center' ? 'center' : 'start');

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { kept.textContent = endings.at(-1); caret.hidden = true; return; }

  let hover = false, skip = null;
  heading.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hover = true; });
  heading.addEventListener('pointerleave', () => { hover = false; });
  heading.addEventListener('click', () => skip?.());
  // A wait that hover holds and a click can cut short.
  const wait = async (ms, cuttable) => {
    let left = ms, cut = false;
    if (cuttable) skip = () => { cut = true; };
    while (left > 0 && !cut) { await sleep(60); if (!hover) left -= 60; }
    skip = null;
  };

  const run = async () => {
    for (const [n, ending] of endings.entries()) {
      await wait(n ? 500 : 700);
      ghost.textContent = '';
      caret.classList.remove('blink');
      for (const word of ending.match(/\s*\S+\s*/g) ?? [ending]) {
        const bit = Object.assign(document.createElement('span'), { textContent: word });
        ghost.append(bit);
        bit.animate([{ opacity: 0, filter: 'blur(.1em)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)' });
        await sleep(90);
      }
      caret.classList.add('blink');
      key.classList.add('on');
      await wait(1300, true);
      key.classList.remove('on');
      key.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.9)', background: '#8b5cf6', color: '#fff', offset: 0.4, opacity: 1 }, { transform: 'scale(1)', opacity: 0 }], { duration: 340, easing: 'ease-out' });
      await sleep(110);
      const letters = [...ghost.textContent];
      ghost.textContent = '';
      kept.textContent = '';
      letters.forEach((ch, i) => {
        const c = Object.assign(document.createElement('span'), { textContent: ch });
        kept.append(c);
        c.animate([{ color: '#f4eeff5c' }, { color: '#a78bfa', offset: 0.28 }, { color: '#f4eeff' }], { duration: 680, delay: i * 16, easing: 'ease-out', fill: 'backwards' });
      });
      await sleep(letters.length * 16 + 700);
      kept.textContent = letters.join('');
      if (n === endings.length - 1) break;
      await wait(1800, true);
      kept.classList.add('picked');
      caret.style.visibility = 'hidden';
      await sleep(420);
      kept.textContent = '';
      kept.classList.remove('picked');
      caret.style.visibility = '';
    }
    caret.classList.add('blink');
    // Done: the caret blinks a few more times, then goes for good (nothing on the page keeps moving).
    setTimeout(() => { caret.classList.remove('blink'); caret.style.transition = 'opacity .6s'; caret.style.opacity = '0'; }, 4000);
  };

  let begun = false;
  // It starts when first seen, and its caret only blinks while the heading is on screen.
  new IntersectionObserver(([entry]) => {
    host.classList.toggle('away', !entry.isIntersecting);
    if (entry.isIntersecting && !begun) { begun = true; run(); }
  }, { threshold: 0.25 }).observe(heading);
}
