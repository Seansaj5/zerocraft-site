// Text on a path: a line of words running slowly round the Discord logo, behind it (the owner's TextPath, without GSAP:
// two copies of the words on one circle, each sliding along it with SVG's own animation, so the ring never has a gap).
// It is decoration only (hidden from screen readers: the words are on the page already), it stops when it is off screen,
// and with less motion asked for it stands still.

const NS = 'http://www.w3.org/2000/svg';
const WORDS = 'ZeroCraft · direct.seansaj.net · Java 1.21.11 · ask here for the whitelist · ';
const SECONDS = 48;

function orbit(frame) {
  const host = frame.parentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'fx-orbit');
  svg.setAttribute('viewBox', '0 0 240 240');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const id = `fx-orbit-${Math.random().toString(36).slice(2, 8)}`;
  // A circle drawn as two arcs, starting at the top and going clockwise.
  svg.innerHTML = `<defs><path id="${id}" d="M120 12a108 108 0 1 1 0 216a108 108 0 1 1 0-216"/></defs><text></text>`;
  const text = svg.querySelector('text');
  const length = 2 * Math.PI * 108;
  for (const [from, to] of [['0%', '-100%'], ['100%', '0%']]) {
    const run = document.createElementNS(NS, 'textPath');
    run.setAttribute('href', `#${id}`);
    run.setAttribute('startOffset', from);
    run.setAttribute('textLength', String(length));
    run.setAttribute('lengthAdjust', 'spacing');
    run.textContent = WORDS;
    if (!still) {
      const move = document.createElementNS(NS, 'animate');
      move.setAttribute('attributeName', 'startOffset');
      move.setAttribute('from', from);
      move.setAttribute('to', to);
      move.setAttribute('dur', `${SECONDS}s`);
      move.setAttribute('repeatCount', 'indefinite');
      run.append(move);
    }
    text.append(run);
  }
  host.prepend(svg);

  // Centred on the logo, just outside its circle, wherever the layout puts it.
  const place = () => {
    const size = frame.offsetWidth * 1.22;
    Object.assign(svg.style, { width: `${size}px`, height: `${size}px`, left: `${frame.offsetLeft + frame.offsetWidth / 2 - size / 2}px`, top: `${frame.offsetTop + frame.offsetHeight / 2 - size / 2}px` });
  };
  place();
  new ResizeObserver(place).observe(host);
  if (!still) new IntersectionObserver(([entry]) => (entry.isIntersecting ? svg.unpauseAnimations() : svg.pauseAnimations())).observe(svg);
  requestAnimationFrame(() => svg.classList.add('on'));
}

const frame = document.querySelector('[data-fx-orbit]');
if (frame?.parentElement) orbit(frame);
