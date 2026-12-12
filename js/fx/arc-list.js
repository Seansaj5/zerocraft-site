// Arc list: the Update log as a slow wheel of titles. The titles sit along a gentle arc, the one in front large and
// bright, the ones either side smaller, dimmer and a little soft; beside it (above it on a small screen) its picture
// sits on a dark plate. It turns itself every few seconds, stops while the pointer is over it or while it is off
// screen, and can be dragged or moved with the arrow keys. The mouse wheel is left alone, so the page scrolls
// normally over it. The front one, pressed, is handed to onSelect (the front page opens that entry in the list
// below). This is the owner's ArcList without React; titles, pictures and the line under each title (its date if the entry has one, else its kind) are the news items' own.
// Under reduced motion it does not turn by itself and moves in one step.

const REDUCED = '(prefers-reduced-motion: reduce)';
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrap = (i, n) => ((i % n) + n) % n;
/** The distance from a to b on a ring of n, the short way round. */
const around = (a, b, n) => wrap(a - b + n / 2, n) - n / 2;

const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);

export function arcList(host, items, { onSelect, start = 0, interval = 5200 } = {}) {
  const reduced = () => matchMedia(REDUCED).matches;
  const n = items.length;
  const root = make('div', { className: 'fx-arc', tabIndex: 0 });
  root.setAttribute('role', 'group');
  root.setAttribute('aria-roledescription', 'carousel');
  root.setAttribute('aria-label', 'What changed lately');
  const plate = make('div', { className: 'fx-arc-plate' });
  const wheel = make('div', { className: 'fx-arc-wheel' });
  const pics = items.map((item) => {
    const pic = make('div', { className: 'fx-arc-pic' });
    pic.style.backgroundImage = `url("${item.image}")`;
    plate.append(pic);
    return pic;
  });
  const rows = items.map((item, i) => {
    const row = make('button', { type: 'button', className: 'fx-arc-item' });
    // The row says its name once, to everyone; the drawn words beside it are only the picture of that name.
    row.setAttribute('aria-label', item.subtitle ? `${item.title}, ${item.subtitle}` : item.title);
    const title = make('span', { className: 'fx-arc-title', textContent: item.title }), sub = make('span', { className: 'fx-arc-sub', textContent: item.subtitle });
    title.setAttribute('aria-hidden', 'true');
    sub.setAttribute('aria-hidden', 'true');
    row.append(title, sub);
    row.addEventListener('click', () => { if (moved) return; if (i === active) onSelect?.(item, i); else goTo(i); });
    wheel.append(row);
    return row;
  });
  plate.addEventListener('click', () => { if (!moved) onSelect?.(items[active], active); });
  root.append(plate, wheel);
  host.before(root);

  // pos is where the wheel is drawn (it eases toward goal); the front item is the nearest whole number to the goal.
  let pos = start, goal = start, active = -1, horizontal = false, step = 76, frame = 0, last = 0;
  let down = null, moved = false, paused = false, visible = true, timer = 0;

  function setActive(i) {
    if (i === active) return;
    active = i;
    rows.forEach((row, k) => {
      row.classList.toggle('front', k === i);
      row.tabIndex = k === i ? 0 : -1;
      row.setAttribute('aria-current', k === i ? 'true' : 'false');
      row.setAttribute('aria-label', k === i ? `${items[k].title}, ${items[k].subtitle}: open it in the list below` : `Show ${items[k].title}`);
    });
    pics.forEach((pic, k) => pic.classList.toggle('on', k === i));
  }

  /** Puts every title where the wheel's position says: along a line, bowed a little out of it. */
  function draw() {
    const bow = step * 0.42;
    rows.forEach((row, i) => {
      const d = around(i, pos, n), a = Math.abs(d);
      const angle = clamp(d * 0.3, -1.3, 1.3);
      const along = Math.sin(angle) * step / 0.3, across = (1 - Math.cos(angle)) * bow / 0.045;
      const x = horizontal ? along : across, y = horizontal ? across : along;
      const scale = 1 - Math.min(a, 3) * 0.07, fade = clamp(1 - a * (horizontal ? 0.62 : 0.34), 0, 1);
      row.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(${horizontal ? '-50%, 0' : '0, -50%'}) scale(${scale.toFixed(3)})`;
      row.style.opacity = (fade * fade).toFixed(3);
      row.style.filter = a > 0.4 ? `blur(${Math.min(a - 0.4, 2.6).toFixed(2)}px)` : '';
      row.style.visibility = fade <= 0.01 ? 'hidden' : '';
      row.style.pointerEvents = fade <= 0.05 ? 'none' : '';
    });
    setActive(wrap(Math.round(pos), n));
  }

  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    pos += (goal - pos) * (1 - Math.exp(-dt / 0.13));
    if (Math.abs(goal - pos) < 0.001) pos = goal; else frame = requestAnimationFrame(tick);
    draw();
  }
  function run() {
    if (reduced()) { pos = goal; draw(); return; }
    if (!frame) { last = 0; frame = requestAnimationFrame(tick); }
  }
  function goTo(i, { exact = false } = {}) {
    // Choosing a line goes the short way round; stepping goes by one from where the goal is.
    goal = exact ? i : Math.round(goal) + around(i, Math.round(goal), n);
    run();
    restart();
  }
  const by = (d) => goTo(Math.round(goal) + d, { exact: true });

  // Turning by itself.
  function restart() {
    clearInterval(timer);
    if (reduced() || paused || !visible || document.hidden) return;
    timer = setInterval(() => goTo(Math.round(goal) + 1, { exact: true }), interval);
  }
  root.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { paused = true; restart(); } });
  root.addEventListener('pointerleave', () => { paused = false; restart(); });
  root.addEventListener('focusin', () => { paused = true; restart(); });
  root.addEventListener('focusout', () => { paused = false; restart(); });
  document.addEventListener('visibilitychange', restart);
  if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { visible = entries.at(-1).isIntersecting; restart(); }).observe(root);

  // Arrow keys (the mouse wheel is deliberately not used).
  root.addEventListener('keydown', (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    by(d);
    if (root.contains(document.activeElement) && document.activeElement !== root) rows[wrap(Math.round(goal), n)].focus({ preventScroll: true });
  });

  // Dragging along the wheel turns it and settles on the nearest. A phone's finger scrolls the page instead (its
  // taps, the buttons and the keys still work), so only a mouse or pen drags the up-and-down wheel.
  const along = (e) => (horizontal ? e.clientX : e.clientY);
  wheel.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (e.pointerType === 'touch' && !horizontal)) return;
    down = { at: along(e), from: goal, t: performance.now(), id: e.pointerId };
    moved = false;
  });
  wheel.addEventListener('pointermove', (e) => {
    if (!down || e.pointerId !== down.id) return;
    const dx = along(e) - down.at;
    if (!moved && Math.abs(dx) > 8) { moved = true; wheel.setPointerCapture?.(e.pointerId); root.classList.add('dragging'); }
    if (moved) { goal = pos = down.from - dx / step; draw(); }
  });
  const release = (e) => {
    if (!down) return;
    const dx = along(e) - down.at, v = dx / Math.max(1, performance.now() - down.t);
    const from = down.from;
    down = null;
    root.classList.remove('dragging');
    if (moved) { goal = Math.round(from - (dx + v * 120) / step); run(); restart(); }
    setTimeout(() => { moved = false; }, 0);
  };
  wheel.addEventListener('pointerup', release);
  wheel.addEventListener('pointercancel', () => { down = null; root.classList.remove('dragging'); });

  // Wide: the picture beside the wheel. Narrow (under 640px of its own width): the picture above, the wheel across.
  function measure() {
    const w = root.clientWidth;
    horizontal = w < 640 && document.documentElement.dataset.duo !== 'inner';
    root.classList.toggle('across', horizontal);
    const itemW = Math.min(250, w * 0.62);
    root.style.setProperty('--item', `${itemW.toFixed(0)}px`);
    step = horizontal ? itemW + 6 : 74;
    draw();
  }
  new ResizeObserver(measure).observe(root);
  addEventListener('zc:duo', measure);
  matchMedia(REDUCED).addEventListener?.('change', () => { pos = goal; draw(); restart(); });
  measure();
  restart();
  return { goTo, by };
}

/** The wheel above the front page's update log, once the log is drawn. */
export async function mountNewsArc() {
  const list = document.querySelector('[data-news-list]'), signals = document.querySelector('.signals');
  if (!list || !signals || document.querySelector('.fx-arc')) return;
  const data = await fetch(new URL('../../data/news.json', import.meta.url)).then((r) => r.json());
  const news = (Array.isArray(data) ? data : data.news ?? []).filter((item) => item.art?.length && list.querySelector(`[data-news="${item.id}"]`));
  if (news.length < 2) return;
  arcList(signals, news.map((item) => ({ id: item.id, title: item.title, subtitle: item.date ?? item.kind ?? '', image: item.art[0] })), {
    onSelect: (item) => {
      const entry = list.querySelector(`[data-news="${item.id}"]`);
      if (!entry) return;
      entry.querySelector('.signal')?.click();
      // On a phone the entry unfolds and the line under the finger is held for a moment: scroll once that is done.
      const wait = signals.dataset.panes === '2' ? 0 : 470;
      setTimeout(() => entry.scrollIntoView({ behavior: matchMedia(REDUCED).matches ? 'auto' : 'smooth', block: 'center' }), wait);
    },
  });
}
