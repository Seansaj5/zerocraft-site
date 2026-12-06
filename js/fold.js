// A folding phone (the iPhone Duo): two screens, two layouts, and the moment between them.
//
//   closed  the outer screen, short and wide for a phone         html[data-duo="outer"]
//   open    the inner screen, nearly square, a hinge down the     html[data-duo="inner"]
//           middle: every section is two panes and nothing that
//           matters sits on the hinge (css/home.css)
//
// Which one this window is comes from window.zcDuo() (the small script in the page's head), and is asked again only
// when the WIDTH changes: the address bar sliding away is a height change and never swaps the layout.
//
// The unfold: when the window goes from closed to open the void opens from the hinge. A seam of light is struck
// down the hinge line, the dark parts to either side, the stars spread out from it (js/space.js zoom), and the two
// panes are there. Folding plays a short reverse. The section being read stays where it was, nothing is covered
// that can be pressed (the whole effect ignores the pointer), and with reduced motion the layouts simply swap.
//
// For showing it on a desk, in any browser:
//   ?duo=outer | inner   a phone-sized copy of the page on a stand, closed or open
//   ?duo=unfold          the stand, closed, then it opens (the buttons under it open and close it again)
//   ?duo=demo            the stand, opening and closing every few seconds: for a screen recording
// In a window that is already phone-sized, outer and inner force that layout, unfold plays it once, demo loops it.
// window.zcFold = { play(kind), seek(kind, p), log } is for the tests and for taking pictures of a moment.

const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const out3 = (p) => 1 - (1 - clamp(p)) ** 3;
const inOut = (p) => { const t = clamp(p); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const profile = () => (typeof window.zcDuo === 'function' ? window.zcDuo() : '');
const SCREENS = { outer: { w: 466, h: 678 }, inner: { w: 626, h: 890 } };
const READ = 0.3;   // the line, as a part of the window's height, that says which section is being read

/** Starts the folding-phone behaviour. Returns { settle() }: call it once the page's sections have been drawn. */
export function mountFold({ sky }) {
  const ask = window.zcDuo?.ask ?? '';
  if (root.hasAttribute('data-duo-stage')) { mountStand(root.getAttribute('data-duo-stage')); return { settle() {} }; }

  const sections = () => [...document.querySelectorAll('main > section[id]')];
  let now = root.dataset.duo ?? '', wide = innerWidth, ready = false, frame = 0, fx = null, reading = null;
  const log = [];

  /** Where the hinge is, in CSS pixels from the left. The middle, unless the browser says otherwise. */
  function hinge() {
    const parts = window.visualViewport?.segments;
    if (now === 'inner' && parts && parts.length === 2) return (parts[0].right + parts[1].left) / 2;
    return innerWidth / 2;
  }
  function measure() {
    const parts = window.visualViewport?.segments;
    if (now === 'inner' && parts && parts.length === 2) {
      root.style.setProperty('--hinge', `${hinge().toFixed(1)}px`);
      root.style.setProperty('--seam', `${Math.max(0, parts[1].left - parts[0].right).toFixed(1)}px`);
    } else { root.style.removeProperty('--hinge'); root.style.removeProperty('--seam'); }
  }

  // ---- the section being read stays put ----
  const read = () => {
    const line = innerHeight * READ;
    for (const section of sections()) {
      const box = section.getBoundingClientRect();
      if (box.top <= line && box.bottom > line) return { id: section.id, part: (line - box.top) / Math.max(1, box.height) };
    }
    return null;
  };
  const restore = (spot) => {
    const section = spot && document.getElementById(spot.id);
    if (!section) return;
    const box = section.getBoundingClientRect();
    window.scrollTo({ top: Math.max(0, window.scrollY + box.top + spot.part * box.height - innerHeight * READ), behavior: 'instant' });
  };
  addEventListener('scroll', () => { reading = read(); }, { passive: true });

  // ---- the moment ----
  function overlay() {
    if (fx) return fx;
    const box = document.createElement('div');
    box.className = 'fold-fx'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '<i class="door l"></i><i class="door r"></i><i class="seam"></i>';
    document.body.append(box);
    fx = { box, left: box.children[0], right: box.children[1], seam: box.children[2] };
    return fx;
  }
  /** One moment of the unfold (kind "unfold") or of the fold, p from 0 to 1. */
  function draw(kind, p) {
    const { box, left, right, seam } = overlay(), x = hinge();
    box.style.setProperty('--x', `${x.toFixed(1)}px`);
    box.dataset.kind = kind;
    let apart, line, tall, veil, spread;
    if (kind === 'unfold') {
      apart = inOut((p - 0.16) / 0.62);                    // the dark parts
      tall = out3(p / 0.2);                                // the seam is struck from the middle of the hinge,
      line = tall * (1 - clamp((p - 0.24) / 0.3));         // then rides out on the two edges
      veil = 1 - clamp((p - 0.82) / 0.18);
      spread = 0.56 + 0.44 * out3((p - 0.12) / 0.88);      // the stars come out from the hinge
    } else {
      apart = 1 - out3(p / 0.42);                          // the dark closes
      line = clamp((p - 0.22) / 0.2) * (1 - clamp((p - 0.5) / 0.3)); tall = 1;
      veil = 1 - inOut((p - 0.5) / 0.5);
      spread = 1 - 0.26 * Math.sin(Math.PI * clamp(p));
    }
    left.style.transform = `translate3d(${(-apart * 100).toFixed(2)}%, 0, 0)`;
    right.style.transform = `translate3d(${(apart * 100).toFixed(2)}%, 0, 0)`;
    left.style.opacity = right.style.opacity = veil.toFixed(3);
    seam.style.transform = `translate3d(-50%, 0, 0) scale(${(0.6 + 0.4 * line).toFixed(3)}, ${tall.toFixed(3)})`;
    seam.style.opacity = line.toFixed(3);
    box.style.setProperty('--edge-light', (kind === 'unfold' ? clamp((p - 0.16) / 0.1) * (1 - clamp((p - 0.6) / 0.3)) : clamp(p / 0.3) * (1 - clamp((p - 0.42) / 0.2))).toFixed(3));
    sky.zoom(x, innerHeight / 2, spread, 1);
    root.dataset.foldAt = p.toFixed(2);
  }
  function end() {
    cancelAnimationFrame(frame); frame = 0;
    fx?.box.remove(); fx = null;
    sky.zoom(0, 0, 1, 1);
    delete root.dataset.fold; delete root.dataset.foldAt;
  }
  function play(kind) {
    end();
    root.dataset.fold = kind === 'unfold' ? 'unfolding' : 'folding';
    root.dataset.folded = kind;
    const ms = kind === 'unfold' ? 1080 : 540, t0 = performance.now();
    draw(kind, 0);
    const step = (t) => {
      const p = clamp((t - t0) / ms);
      draw(kind, p);
      if (p < 1) frame = requestAnimationFrame(step); else end();
    };
    frame = requestAnimationFrame(step);
  }

  // ---- changing screens ----
  function change(to, { animate = true } = {}) {
    const from = now, spot = reading;
    now = to;
    if (to) root.dataset.duo = to; else delete root.dataset.duo;
    measure();
    dispatchEvent(new CustomEvent('zc:duo', { detail: { from, to } }));
    restore(spot);
    requestAnimationFrame(() => { restore(spot); reading = read(); });   // again once everything has re-measured itself
    const moment = from === 'outer' && to === 'inner' ? 'unfold' : from === 'inner' && to === 'outer' ? 'fold' : '';
    const how = !moment ? 'swap' : (calm.matches || !animate || !ready || document.hidden) ? 'instant' : moment;
    log.push({ from, to, how, section: spot?.id ?? null });
    root.dataset.folded = how;
    if (how === 'unfold' || how === 'fold') play(how); else end();
  }
  function resized() {
    if (innerWidth === wide) return;                       // only the height changed: the address bar, a keyboard
    const spot = reading;
    wide = innerWidth;
    const to = profile();
    if (to !== now) { change(to); return; }
    measure();
    if (window.scrollY > 0) { restore(spot); requestAnimationFrame(() => restore(spot)); }
  }
  addEventListener('resize', resized);
  window.visualViewport?.addEventListener?.('resize', resized);
  screen.orientation?.addEventListener?.('change', () => requestAnimationFrame(resized));
  measure();

  window.zcFold = {
    log,
    play,
    /** Holds the moment at p (0 to 1) for a picture; seek(kind, null) lets go. */
    seek(kind, p) { cancelAnimationFrame(frame); frame = 0; if (p == null) { end(); return; } root.dataset.fold = kind === 'unfold' ? 'unfolding' : 'folding'; draw(kind, p); },
    /** Pretend the phone was opened or closed, whatever size the window is. */
    turn(to, options) { window.zcDuo.force = to; change(to, options); },
  };

  return {
    settle() {
      ready = true; reading = read();
      if (innerWidth > 760 || (ask !== 'unfold' && ask !== 'demo')) return;
      // A phone-sized window asked to be shown the moment: close, then open (and, for demo, keep going).
      const turn = window.zcFold.turn;
      turn('outer', { animate: false });
      const open = () => { turn('inner'); if (ask === 'demo') setTimeout(shut, 3600); };
      const shut = () => { turn('outer'); setTimeout(open, 2400); };
      setTimeout(open, 1300);
    },
  };
}

/**
 * The stand: this (big) window shows a phone-sized copy of the page in a frame, closed or open, and opens and closes
 * it. The copy is the real page at the real size, so what it does when the frame changes size is the real unfold.
 */
function mountStand(ask) {
  const stand = document.createElement('div');
  stand.className = 'duo-stand';
  stand.innerHTML = `
    <div class="duo-device"><iframe title="ZeroCraft on a folding phone" src="index.html?duo=frame${location.hash}"></iframe><i class="crease" aria-hidden="true"></i></div>
    <p class="duo-bar"><button type="button" data-to="outer">Closed</button><button type="button" data-to="inner">Open</button><button type="button" data-to="demo">Loop</button><span data-size></span></p>`;
  document.body.append(stand);
  const device = stand.querySelector('.duo-device'), page = stand.querySelector('iframe'), size = stand.querySelector('[data-size]');
  let state = '', timer = 0;
  const fit = () => {
    const screen = SCREENS[state] ?? SCREENS.inner;
    stand.style.setProperty('--fit', Math.min(1, (innerHeight - 110) / SCREENS.inner.h, (innerWidth - 40) / SCREENS.inner.w).toFixed(4));
    return screen;
  };
  const show = (to) => {
    state = to;
    const screen = fit();
    device.dataset.screen = to;
    device.style.setProperty('--w', `${screen.w}px`); device.style.setProperty('--h', `${screen.h}px`);
    page.style.width = `${screen.w}px`; page.style.height = `${screen.h}px`;
    size.textContent = `${to === 'inner' ? 'Open' : 'Closed'} · ${screen.w} × ${screen.h}`;
    for (const button of stand.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.to === (timer ? 'demo' : to)));
  };
  const loop = () => { show(state === 'inner' ? 'outer' : 'inner'); timer = setTimeout(loop, state === 'inner' ? 4400 : 2800); };
  const stop = () => { clearTimeout(timer); timer = 0; };
  for (const button of stand.querySelectorAll('button')) {
    button.addEventListener('click', () => {
      stop();
      if (button.dataset.to === 'demo') { timer = setTimeout(loop, 400); show(state); } else show(button.dataset.to);
    });
  }
  addEventListener('resize', fit);
  show(ask === 'inner' ? 'inner' : 'outer');
  if (ask === 'unfold') setTimeout(() => show('inner'), 2200);
  if (ask === 'demo') { timer = setTimeout(loop, 2600); show(state); }
}
