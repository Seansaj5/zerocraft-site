// What the home page adds to the sky (js/space.js): things to find in it.
//
//   catch    shooting stars cross a little more often here, and a tap or a click on one catches it: it breaks into
//            sparks, and a small count of the stars you have caught is kept (in this browser only). About one in
//            twelve is golden. A press on a link, a button or anything else that answers a press is never taken:
//            only a press on open sky can catch a star.
//   trace    four of the stars near the top of the page are a constellation, a Z. Touch them in the order the
//            letter is written (or draw through them in one stroke) and the tagline is written across the sky in
//            their light. Typing "void" on a keyboard does the same. Nothing says so on the page: it is there to
//            be found, and nothing depends on it.
//
// A press this takes is marked `zcTaken`, so the planet (js/planet.js) leaves it alone.
// Kept in localStorage under "zerocraft.sky": { caught, gold, found }.

import { still, swap } from './speeding.js';

const SAVED = 'zerocraft.sky';
const WORD = 'void';
const OWN = 'a, button, input, select, textarea, summary, label, [role="button"], [data-own], .reel, .model, .menu-sheet';

/** Starts it. `sky` is what mountSpace returned; `section` is the arrival, where the constellation and the count are. */
export function mountSkyFx({ sky, section } = {}) {
  if (!sky || !section) return null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const count = section.querySelector('[data-caught]'), status = document.querySelector('[data-sky-status]');
  const zee = section.querySelector('[data-zee]'), omen = document.querySelector('[data-omen]');
  let saved = { caught: 0, gold: 0, found: false };
  try { saved = { ...saved, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') }; } catch { /* nothing kept: start from none */ }
  const keep = () => { try { localStorage.setItem(SAVED, JSON.stringify(saved)); } catch { /* private mode: kept for this visit only */ } };
  const say = (text) => { if (status) { status.textContent = ''; setTimeout(() => { status.textContent = text; }, 60); } };
  const inner = () => document.documentElement.dataset.duo === 'inner';

  // ---- the count ----
  function tally(fresh = false) {
    if (!count) return;
    count.hidden = saved.caught < 1;
    const number = count.querySelector('b'), words = count.querySelector('.sr');
    // The count slips to its next figure (js/speeding.js); what was kept from before is simply there.
    if (number && fresh && number.textContent !== '0') swap(number, String(saved.caught), { duration: 380, travel: 9, maxBlur: 6 });
    else if (number) { still(number); number.textContent = String(saved.caught); }
    if (words) words.textContent = `Shooting stars caught: ${saved.caught}${saved.gold ? `, ${saved.gold} of them golden` : ''}`;
    count.classList.toggle('golden', saved.gold > 0);
    count.dataset.caught = String(saved.caught); count.dataset.gold = String(saved.gold);
  }
  /** A small "+1" where the star was caught, drifting up and out. Never on the hinge of an open folding phone. */
  function plus(x, y, gold) {
    const note = document.createElement('span');
    note.className = `plus${gold ? ' golden' : ''}`; note.setAttribute('aria-hidden', 'true'); note.textContent = gold ? 'Golden +1' : '+1';
    const mid = innerWidth / 2;
    if (inner() && Math.abs(x - mid) < 70) x = mid + (x < mid ? -70 : 70);
    note.style.left = `${Math.max(40, Math.min(innerWidth - 40, x)).toFixed(0)}px`; note.style.top = `${Math.max(70, y - 26).toFixed(0)}px`;
    document.body.append(note);
    setTimeout(() => note.remove(), 1400);
  }

  // ---- catching ----
  /** The shooting star under a point, if any: generous along its tail, more generous to a finger. */
  function under(x, y, reach) {
    let best = null, least = reach;
    for (const m of sky.meteors()) {
      const v = Math.hypot(m.vx, m.vy) || 1, dx = m.vx / v, dy = m.vy / v;
      const along = Math.max(-120, Math.min(26, (x - m.x) * dx + (y - m.y) * dy));   // from the end of the tail to a little ahead of the head
      const d = Math.hypot(x - (m.x + dx * along), y - (m.y + dy * along));
      if (d < least) { least = d; best = m; }
    }
    return best;
  }
  document.addEventListener('pointerdown', (e) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || e.target.closest?.(OWN)) return;
    const star = under(e.clientX, e.clientY, e.pointerType === 'mouse' ? 30 : 46);
    const got = star && sky.take(star.id);
    if (!got) return;
    e.zcTaken = true;
    saved.caught += 1; if (got.gold) saved.gold += 1;
    keep(); tally(true); plus(got.x, got.y, got.gold);
    say(got.gold ? `You caught a golden shooting star. ${saved.caught} caught so far.` : `You caught a shooting star. ${saved.caught} so far.`);
  }, true);
  // A few more shooting stars than the sky sends by itself, while the top of the page is in view. Slow enough to catch.
  let seen = true, next = 0;
  if ('IntersectionObserver' in window) new IntersectionObserver((entries) => { seen = entries.at(-1).isIntersecting; }).observe(section);
  function send() {
    clearTimeout(next);
    next = setTimeout(() => {
      if (seen && !document.hidden && !calm.matches && sky.meteors().length === 0 && !document.documentElement.classList.contains('menu-open')) {
        const left = Math.random() < 0.5, fall = 0.16 + Math.random() * 0.3;
        sky.shoot({ x: (left ? 0.02 + Math.random() * 0.3 : 0.68 + Math.random() * 0.3) * innerWidth, y: (0.1 + Math.random() * 0.34) * innerHeight, angle: left ? fall : Math.PI - fall, speed: 150 + Math.random() * 90, life: 3.4, gold: Math.random() < 1 / 12 });
      }
      send();
    }, 6500 + Math.random() * 5500);
  }
  send();
  tally();

  // ---- the constellation ----
  let reveal = () => {};
  // The omen's letters come one at a time: each is wrapped once, here.
  if (omen) {
    let n = 0;
    for (const part of omen.querySelectorAll('.line span')) {
      const letters = [...part.textContent].map((ch) => { const l = document.createElement('span'); l.className = 'l'; l.style.setProperty('--i', String(n++)); l.textContent = ch === ' ' ? '\u00a0' : ch; return l; });
      part.replaceChildren(...letters);
    }
  }
  if (zee) {
    const stars = [...zee.querySelectorAll('[data-star]')], lines = [...zee.querySelectorAll('line')];
    let lit = 0, tracing = null, fade = 0;
    const paint = () => {
      stars.forEach((star, i) => star.classList.toggle('lit', i < lit));
      lines.forEach((line, i) => line.classList.toggle('lit', i < lit - 1));
      zee.dataset.lit = String(lit);
    };
    const centre = (star) => { const b = star.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
    const forget = () => { if (!saved.found) { lit = 0; paint(); } };
    function touch(i) {
      clearTimeout(fade);
      if (saved.found) { reveal(); return; }
      if (i === lit) lit += 1; else if (i < lit) return; else lit = i === 0 ? 1 : 0;   // out of order: it goes dark, and you start again
      paint();
      if (lit === stars.length) { found(); return; }
      fade = setTimeout(forget, 7000);
    }
    function found() {
      saved.found = true; keep();
      zee.classList.add('found'); zee.dataset.found = '1';
      lit = stars.length; paint();
      reveal();
    }
    /** The tagline, written across the sky. */
    reveal = () => {
      const box = zee.getBoundingClientRect();
      sky.pulse?.(box.left + box.width / 2, box.top + box.height / 2, 0.9);
      if (!calm.matches) for (let i = 0; i < 3; i++) setTimeout(() => sky.shoot?.({ x: box.left + box.width / 2, y: box.top + box.height / 2, angle: 0.5 + i * 0.9, speed: 330, life: 1.8, gold: i === 1 }), 250 + i * 220);
      say('You traced the constellation. The void is deciding.');
      if (!omen) return;
      omen.hidden = false;
      // The line lights up where the tagline is, when that is on the screen: otherwise in the middle of the window.
      omen.style.translate = '';
      const said = section.querySelector('.tagline')?.getBoundingClientRect(), line = omen.querySelector('.line').getBoundingClientRect();
      if (said && said.height && said.top > 70 && said.bottom < innerHeight - 70) omen.style.translate = `0 ${Math.round(said.top + said.height / 2 - line.top - line.height / 2)}px`;
      omen.classList.remove('show'); void omen.offsetWidth; omen.classList.add('show');
      omen.dataset.shown = String(Number(omen.dataset.shown ?? 0) + 1);
      clearTimeout(reveal.timer);
      reveal.timer = setTimeout(() => { omen.classList.remove('show'); omen.hidden = true; }, 5200);
    };
    stars.forEach((star, i) => {
      star.addEventListener('pointerdown', (e) => {
        e.zcTaken = true;
        tracing = e.pointerId;
        touch(i);
      });
    });
    // Drawing through them in one stroke: the next star lights as the finger reaches it.
    document.addEventListener('pointermove', (e) => {
      if (tracing !== e.pointerId || saved.found || lit >= stars.length) return;
      const [x, y] = centre(stars[lit]);
      if (Math.hypot(e.clientX - x, e.clientY - y) < 22) touch(lit);
    }, { passive: true });
    for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, (e) => { if (tracing === e.pointerId) tracing = null; });
    if (saved.found) { zee.classList.add('found'); zee.dataset.found = '1'; lit = stars.length; }
    paint();
    // On a keyboard: the word itself.
    let typed = '';
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
      typed = (typed + e.key.toLowerCase()).slice(-WORD.length);
      if (typed === WORD) { typed = ''; if (saved.found) reveal(); else found(); }
    });
  }
  return { reveal: () => reveal(), state: () => ({ ...saved }) };
}
