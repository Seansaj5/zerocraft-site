// Where the owner's text effects go, page by page, loaded by the shell (js/nav.js) so the pages themselves need nothing:
//   Codex, Field guide, How to join: section headings arrive word by word (staggered-text.js).
//   Discord: the heading splits into colours under a mouse (glitch-text.js), words run round the logo (text-orbit.js).
//   Discord and How to join: the opening paragraph comes into focus and marks its key words (blur-highlight.js).
//   How to join: a picture of spawn opened by scrolling, before the closing title (scroll-mask.js).
//   How to join: under the heading, an ending is suggested and accepted, editor-style (ghost-type.js).
//   Codex: inside the page (not the top bar), a mouse gets the violet gyroscope arrow (gyroscope-cursor.js).
//   Front page: the update log as a wheel of titles with their pictures (arc-list.js); the places in pictures, as a turning strip above the atlas (skewed-carousel.js); the name in specks
//   closes the page (particle-text.js).
// Each module looks after reduced motion, touch and being off screen for itself.

const page = document.querySelector('main');
const here = (selector) => [...document.querySelectorAll(selector)];

if (page) {
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: new URL('../../css/fx/text-fx.css', import.meta.url).href });
  document.head.append(css);

  const heads = here('.codex .shelf-head h2, .guide h2.display, .join-page h2:not(.word)');
  if (heads.length) { heads.forEach((h) => h.setAttribute('data-fx-stagger', '')); import('./staggered-text.js'); }

  const codex = document.querySelector('main.codex');
  if (codex) {
    codex.setAttribute('data-fx-gyro', '');
    // Cards say what pressing them does; they are drawn later, so they are labelled as they arrive.
    const label = () => codex.querySelectorAll('a.card:not([data-cursor-label])').forEach((a) => a.setAttribute('data-cursor-label', 'Open'));
    label();
    let queued = 0;
    new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; label(); }); }).observe(codex, { childList: true, subtree: true });
    import('./gyroscope-cursor.js');
  }

  const glitchy = here('.discord h1');
  if (glitchy.length) { glitchy.forEach((h) => h.setAttribute('data-fx-glitch', '')); import('./glitch-text.js'); }

  const logo = document.querySelector('.discord .frame.logo');
  if (logo) { logo.setAttribute('data-fx-orbit', ''); import('./text-orbit.js'); }

  const ledes = [['.discord .dc-words .lede', ['the way in', 'whitelisted']], ['.join-page .lede', ['whitelisted', 'Java Edition']]];
  const found = ledes.map(([sel, words]) => [document.querySelector(sel), words]).filter(([node]) => node);
  if (found.length) import('./blur-highlight.js').then(({ blurHighlight }) => found.forEach(([node, words]) => blurHighlight(node, words)));

  const joinHead = document.querySelector('.join-page h1');
  if (joinHead) import('./ghost-type.js').then(({ ghostType }) => ghostType(joinHead, ['on Java 1.21.11.', 'at direct.seansaj.net.', 'through the Discord.']));

  if (document.querySelector('#places [data-places]')) {
    const list = document.querySelector('#places [data-places]');
    const ready = () => import('./skewed-carousel.js').then(({ mountPlacesReel }) => mountPlacesReel());
    if (list.children.length) ready(); else new MutationObserver((_, o) => { o.disconnect(); ready(); }).observe(list, { childList: true });
  }

  if (document.querySelector('.join-page #finale')) import('./scroll-mask.js').then(({ mountSpawnMask }) => mountSpawnMask());

  const news = document.querySelector('[data-news-list]');
  if (news) {
    const ready = () => import('./arc-list.js').then(({ mountNewsArc }) => mountNewsArc());
    if (news.children.length) ready(); else new MutationObserver((_, o) => { o.disconnect(); ready(); }).observe(news, { childList: true });
  }

  if (document.querySelector('#arrival')) import('./particle-text.js').then(({ mountSign }) => mountSign());
}
