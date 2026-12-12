// The shell every page shares: the top bar, the phone menu, the footer, and getting from page to page.
//
//   mountNav()          adds the skip link, the top bar, the phone menu and the footer, and marks the page you are on.
//                       Safe to call once per page, from any page of the site (also the 404 page, at any address).
//   copyText(text, el)  copies, or selects `el` and says how to copy by hand. Resolves to { state, say }.
//   mountCopy(...)      wires a Copy button to a piece of text and a status line.
//   warm(href)          fetches another page of the site ahead of the click, with its stylesheets and scripts.
//   PAGES, DUO          the pages of the site, and the media query for an open foldable (iPhone Duo).
//
// The flight between pages itself is CSS (css/base.css, "going from page to page"); the sky hands its clock on in js/space.js.
import { ADDRESS, VERSION } from './config.js';

export const PAGES = [
  { href: 'index.html', name: 'Home', about: 'What ZeroCraft is, and how to get in.' },
  { href: 'codex.html', name: 'Codex', about: 'Every relic and crystal, and what each one does.' },
  { href: 'guide.html', name: 'Field guide', about: 'Commands, resource packs, voice chat and the rules.' },
  { href: 'discord.html', name: 'Discord', about: 'Ask to be whitelisted, and talk to everyone.' },
  { href: 'modpack.html', name: 'Modpack', about: 'Join with the PvP modpack, step by step in Prism Launcher.' },
];
/** An open foldable: two screens side by side with a hinge down the middle. The same query is in css/base.css. */
export const DUO = '(horizontal-viewport-segments: 2), (min-width: 600px) and (max-width: 720px) and (min-height: 560px)';
const PHONE = '(max-width: 720px)';   // where the page links leave the bar and the menu button appears

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value);
  node.append(...kids.flat().filter((kid) => kid !== null && kid !== false && kid !== undefined));
  return node;
};

/** "guide" for guide.html, /guide and /some/where/guide.html; "index" for a folder. */
const pageName = (path) => (path.split('/').pop() || 'index.html').replace(/\.html?$/, '') || 'index';

// ---- copying ----

/**
 * Copies `text`. With the Clipboard API it copies and resolves to { state: 'done' }. Without it (a plain-http preview,
 * an old phone), or when the browser refuses, it selects `source` and resolves to { state: 'manual', say }, where `say`
 * tells the visitor how to copy what is now selected. It never does nothing.
 */
export async function copyText(text, source) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('no Clipboard API');
    await navigator.clipboard.writeText(text);
    return { state: 'done', say: 'Copied.' };
  } catch {
    if (source) {
      const range = document.createRange(); range.selectNodeContents(source);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
    }
    const touch = matchMedia('(pointer: coarse)').matches, mac = /Mac|iPhone|iPad/.test(navigator.platform ?? '');
    return { state: 'manual', say: touch ? 'It is selected. Tap it and choose Copy.' : `It is selected. Press ${mac ? '⌘C' : 'Ctrl+C'} to copy it.` };
  }
}

/** A Copy button for one piece of text: `button` copies `text`, `source` is what gets selected by hand, `status` says what happened. */
export function mountCopy({ button, source, status, text, done = 'Copied.' }) {
  let timer = 0;
  button.addEventListener('click', async () => {
    const result = await copyText(text, source);
    clearTimeout(timer);
    status.textContent = result.state === 'done' ? done : result.say;
    status.dataset.state = result.state;
    button.textContent = result.state === 'done' ? 'Copied' : 'Copy';
    if (result.state === 'done') timer = setTimeout(() => { button.textContent = 'Copy'; status.textContent = ''; delete status.dataset.state; }, 2600);
  });
}

// ---- getting the next page ready ----

const warmed = new Set();
/**
 * Fetches another page of the site before it is asked for, then its stylesheets and scripts, so the click lands on
 * something already here. Quietly does nothing for other sites, the page you are on, or a visitor saving data.
 */
export function warm(href) {
  let url;
  try { url = new URL(href, document.baseURI); } catch { return; }
  if (url.origin !== location.origin || url.pathname === location.pathname || navigator.connection?.saveData) return;
  if (!/(\/|\.html?)$/.test(url.pathname) && url.pathname.split('/').pop().includes('.')) return;   // a page, not a picture
  url.hash = '';
  if (warmed.has(url.href)) return;
  warmed.add(url.href);
  fetch(url.href, { credentials: 'same-origin' }).then((r) => (r.ok ? r.text() : '')).then((html) => {
    if (!html) return;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    for (const node of doc.querySelectorAll('link[rel~="stylesheet"][href], script[type="module"][src]')) {
      const ref = new URL(node.getAttribute('href') ?? node.getAttribute('src'), url).href;
      if (warmed.has(ref) || [...document.querySelectorAll('link[href], script[src]')].some((have) => (have.href || have.src) === ref)) continue;
      warmed.add(ref);
      if (node.tagName === 'SCRIPT') document.head.append(el('link', { rel: 'modulepreload', href: ref }));
      else fetch(ref, { credentials: 'same-origin' }).catch(() => {});
    }
  }).catch(() => {});
}

/** Warms a page when a link to it is about to be used: the mouse rests on it, or a finger lands on it. */
function mountWarming() {
  let timer = 0;
  const linkOf = (event) => (event.target instanceof Element ? event.target.closest('a[href]') : null);
  document.addEventListener('pointerover', (event) => {
    const link = event.pointerType === 'mouse' ? linkOf(event) : null;
    clearTimeout(timer);
    if (link) timer = setTimeout(() => warm(link.href), 70);
  }, { passive: true });
  document.addEventListener('touchstart', (event) => { const link = linkOf(event); if (link) warm(link.href); }, { passive: true });
}

// ---- the phone menu ----

/**
 * The menu on a phone: a sheet over the whole screen. While it is open the rest of the page is inert and does not
 * scroll, Tab stays inside the bar and the sheet, and Escape, the button, or the browser's Back closes it.
 * Choosing a page leaves with the sheet still open, so it is the sheet that the next page arrives through.
 */
function mountMenu(bar, sheet, toggle) {
  const root = document.documentElement;
  const phone = matchMedia(PHONE);
  let open = false, pushed = false, toTop = false, inerted = [];

  const focusable = () => [...bar.querySelectorAll('a[href], button'), ...sheet.querySelectorAll('a[href], button')].filter((node) => node.getClientRects().length > 0);

  function show() {
    if (open) return;
    open = true;
    const at = toggle.getBoundingClientRect();
    sheet.style.setProperty('--menu-x', `${(at.left + at.width / 2).toFixed(1)}px`);
    sheet.style.setProperty('--menu-y', `${(at.top + at.height / 2).toFixed(1)}px`);
    root.classList.add('menu-seen', 'menu-open');
    sheet.classList.remove('instant');
    sheet.classList.add('open');
    sheet.scrollTop = 0;
    toggle.setAttribute('aria-expanded', 'true');
    inerted = [...document.body.children].filter((node) => node !== bar && node !== sheet && !node.hasAttribute('inert') && !node.matches('script, style, link'));
    for (const node of inerted) node.setAttribute('inert', '');
    // One step of history, so that Back (or the swipe for it) closes the menu instead of leaving the page.
    try { history.pushState({ ...(history.state ?? {}), zcMenu: true }, ''); pushed = true; } catch { pushed = false; }
    for (const page of PAGES) warm(page.href);
  }

  /** `viaHistory`: the browser has already stepped back. `instant`: no closing animation (the page is coming back from a visit elsewhere). */
  function hide({ viaHistory = false, instant = false } = {}) {
    if (!open) return;
    open = false;
    const inside = sheet.contains(document.activeElement);
    if (instant) sheet.classList.add('instant');
    sheet.classList.remove('open');
    root.classList.remove('menu-open');
    toggle.setAttribute('aria-expanded', 'false');
    for (const node of inerted) node.removeAttribute('inert');
    inerted = [];
    if (inside) toggle.focus({ preventScroll: true });
    if (pushed && !viaHistory) { pushed = false; history.back(); } else pushed = false;
  }

  /**
   * Go to `href` from the open menu. The menu's own step of history is handed to wherever you are going (replace, not
   * a step back and then a step forward: two moves that can overtake each other on a slow phone), so Back from the
   * next page comes straight back here.
   */
  function leave(href) {
    const to = new URL(href, document.baseURI);
    const go = (url) => (pushed ? location.replace(url) : location.assign(url));
    if (to.origin !== location.origin || to.pathname !== location.pathname || to.search !== location.search) {
      go(to.href);   // the sheet stays open: it is what the next page arrives through
      pushed = false;
      return;
    }
    // Somewhere on the page you are already on: close, then go to that part of it, or back to the top.
    if (to.hash.length > 1) {
      const url = to.href, replace = pushed;
      hide({ viaHistory: true });
      if (replace) location.replace(url); else location.assign(url);
      return;
    }
    toTop = pushed;
    hide();
    if (!toTop) window.scrollTo({ top: 0 });
  }

  toggle.addEventListener('click', () => (open ? hide() : show()));
  for (const part of [bar, sheet]) {
    part.addEventListener('click', (event) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!open || !link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank') return;
      event.preventDefault();
      leave(link.href);
    });
  }
  addEventListener('popstate', () => {
    if (open) hide({ viaHistory: true });
    // (A moment later: the browser puts the scroll back where this step of history had it, right after telling us.)
    if (toTop) { toTop = false; setTimeout(() => window.scrollTo({ top: 0 }), 60); }
  });
  addEventListener('pageshow', (event) => { if (event.persisted) hide({ viaHistory: true, instant: true }); });
  phone.addEventListener('change', () => { if (!phone.matches) hide(); });

  document.addEventListener('keydown', (event) => {
    if (!open) return;
    if (event.key === 'Escape') { event.preventDefault(); hide(); toggle.focus({ preventScroll: true }); return; }
    if (event.key !== 'Tab') return;
    const stops = focusable(), first = stops[0], last = stops.at(-1), now = document.activeElement;
    if (!stops.includes(now)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
    else if (event.shiftKey && now === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && now === last) { event.preventDefault(); first.focus(); }
  });
  // A finger dragged on the open menu never scrolls the page behind it. (The sheet itself scrolls if it is taller than the screen.)
  for (const part of [bar, sheet]) {
    part.addEventListener('touchmove', (event) => { if (open && (part === bar || sheet.scrollHeight <= sheet.clientHeight + 1)) event.preventDefault(); }, { passive: false });
  }
}

// ---- the shell ----

/** Adds the skip link, the top bar and the phone menu to the start of the page and the footer to its end. */
export function mountNav() {
  if (document.querySelector('header.nav')) return;
  const here = pageName(location.pathname);
  const home = here === 'index';
  const current = (href) => (pageName(href) === here ? 'page' : false);
  const link = (href, text, cls) => el('a', { href, class: cls ?? false, 'aria-current': current(href) }, text);
  const join = home ? '#join' : 'index.html#join';

  const toggle = el('button', { class: 'menu-toggle', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'site-menu' },
    el('span', { class: 'sr' }, 'Menu'), el('i', { 'aria-hidden': 'true' }), el('i', { 'aria-hidden': 'true' }));
  const bar = el('header', { class: 'nav' },
    el('a', { class: 'mark', href: 'index.html' }, 'ZeroCraft'),
    el('nav', { 'aria-label': 'Site' },
      el('ul', {},
        el('li', { class: 'wide' }, link('index.html', 'Home')),
        el('li', { class: 'nav-pages' }, link('codex.html', 'Codex')),
        el('li', { class: 'nav-pages' }, link('guide.html', 'Field guide')),
        el('li', { class: 'wide' }, link('discord.html', 'Discord')),
        el('li', { class: 'nav-pages' }, link('modpack.html', 'Modpack')),
        el('li', {}, el('a', { class: 'join', href: join }, 'Join')),
        el('li', { class: 'nav-menu' }, toggle))));

  const row = (href, name, about, i, attrs = {}) => el('li', { style: `--i: ${i}` },
    el('a', { href, 'aria-current': current(href), ...attrs }, el('span', { class: 'menu-name' }, name), ' ', el('span', { class: 'menu-about' }, about)));
  const sheetCode = el('code', {}, ADDRESS), sheetCopy = el('button', { class: 'btn', type: 'button' }, 'Copy'), sheetNote = el('p', { class: 'copy-note', role: 'status' });
  const sheet = el('div', { class: 'menu-sheet', id: 'site-menu' },
    el('nav', { class: 'menu-pages', 'aria-label': 'Menu' },
      el('ul', {}, PAGES.map((page, i) => row(page.href, page.name, page.about, i)))),
    el('div', { class: 'menu-end' },
      el('p', { class: 'eyebrow' }, 'Server address'),
      el('div', { class: 'menu-address' }, sheetCode, sheetCopy),
      sheetNote,
      el('p', { class: 'fine' }, `Java Edition ${VERSION} · Whitelisted`)));
  mountCopy({ button: sheetCopy, source: sheetCode, status: sheetNote, text: ADDRESS, done: 'Copied. Paste it into Add Server.' });

  document.body.prepend(el('a', { class: 'skip', href: '#main' }, 'Skip to the page'), bar, sheet);

  const footCode = el('code', {}, ADDRESS), footCopy = el('button', { class: 'foot-copy', type: 'button' }, 'Copy'), footNote = el('span', { class: 'copy-note', role: 'status' });
  document.body.append(el('footer', { class: 'foot' },
    el('div', { class: 'foot-top' },
      el('a', { class: 'mark', href: 'index.html' }, 'ZeroCraft'),
      el('nav', { 'aria-label': 'Footer' },
        el('ul', {},
          el('li', {}, link('codex.html', 'Codex')),
          el('li', {}, link('guide.html', 'Field guide')),
          el('li', {}, link('discord.html', 'Discord')),
          el('li', {}, link('modpack.html', 'Modpack')),
          el('li', {}, el('a', { href: join }, 'How to join'))))),
    el('div', { class: 'foot-address' }, el('span', { class: 'eyebrow' }, 'Server address'), footCode, footCopy, footNote),
    el('p', { class: 'fine' }, 'A private survival server. Not an official Minecraft product, and not approved by or associated with Mojang or Microsoft.')));
  mountCopy({ button: footCopy, source: footCode, status: footNote, text: ADDRESS, done: 'Copied. Paste it into Add Server.' });

  mountMenu(bar, sheet, toggle);
  mountWarming();
}
