// Things that arrive as you scroll to them. Anything marked [data-reveal] fades up the first time it comes into view,
// and anything marked [data-live] gets the class "live" only while it is on screen (looping motion rests off screen).
// With reduced motion on, or without IntersectionObserver, everything is simply there.
export function mountReveals(root = document) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window);
  const reveals = [...root.querySelectorAll('[data-reveal]:not(.in)')], lives = [...root.querySelectorAll('[data-live]')];
  if (still) { for (const el of reveals) el.classList.add('in'); return; }
  const show = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); show.unobserve(e.target); }
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.05 });
  for (const el of reveals) show.observe(el);
  const live = new IntersectionObserver((entries) => { for (const e of entries) e.target.classList.toggle('live', e.isIntersecting); }, { rootMargin: '10% 0px' });
  for (const el of lives) live.observe(el);
}

/**
 * Calls `fn(el)` once, the first time `el` comes into view (straight away where that cannot be watched).
 * `margin` is an IntersectionObserver rootMargin: "200px 0px" means "a little before it is on screen".
 */
export function whenSeen(el, fn, margin = '0px 0px -12% 0px') {
  if (!el) return;
  if (!('IntersectionObserver' in window)) { fn(el); return; }
  const watch = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { watch.disconnect(); fn(el); }
  }, { rootMargin: margin, threshold: 0.01 });
  watch.observe(el);
}
