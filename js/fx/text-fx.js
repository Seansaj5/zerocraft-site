// Where the owner's text effects go, page by page, loaded by the shell (js/nav.js) so the pages themselves need nothing:
//   Codex, Field guide, How to join: section headings arrive word by word (staggered-text.js).
//   Discord: the heading splits into colours under a mouse (glitch-text.js), words run round the logo (text-orbit.js).
//   Discord and How to join: the opening paragraph comes into focus and marks its key words (blur-highlight.js);
//   Field guide: the same for the line over the rules, so what breaking them costs is what stands out.
//   How to join: a picture of spawn opened by scrolling, before the closing title (scroll-mask.js).
//   How to join: under the heading, an ending is suggested and accepted, editor-style (ghost-type.js).
//   Codex: inside the page (not the top bar), a mouse gets the violet gyroscope arrow (gyroscope-cursor.js).
//   Front page: the update log as a wheel of titles with their pictures (arc-list.js); the builds round spawn as models, a turning strip above the atlas (skewed-carousel.js); the name in specks
//   closes the page (particle-text.js).
//   Front page: section headings rise from behind a line (word-rise.js), section paragraphs brighten as read (scroll-fill.js).
//   Every page: the top bar's links scramble and settle under a mouse (text-scramble.js).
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

  // Front page: section headings rise word by word; section paragraphs brighten word by word as they are read.
  const rising = here('section.band h2.display');
  if (rising.length) { rising.forEach((h) => h.setAttribute('data-fx-rise', '')); import('./word-rise.js'); }
  const filling = here('section.band p.lede[data-reveal]');
  if (filling.length) { filling.forEach((p) => p.setAttribute('data-fx-fill', '')); import('./scroll-fill.js'); }

  // Every page: the links in the top bar scramble and settle under a mouse.
  const navLinks = here('header.nav a:not(.mark):not(.join):not(.btn)');
  if (navLinks.length) import('./text-scramble.js').then(({ mountScramble }) => mountScramble(navLinks));

  const glitchy = here('.discord h1');
  if (glitchy.length) { glitchy.forEach((h) => h.setAttribute('data-fx-glitch', '')); import('./glitch-text.js'); }

  const logo = document.querySelector('.discord .frame.logo');
  if (logo) { logo.setAttribute('data-fx-orbit', ''); import('./text-orbit.js'); }

  const ledes = [['.discord .dc-words .lede', ['the players', 'no whitelist']], ['.join-page .lede', ['no whitelist', 'Java Edition']], ['.guide [data-rules-lede]', ['your relics', 'banned']]];
  const found = ledes.map(([sel, words]) => [document.querySelector(sel), words]).filter(([node]) => node);
  if (found.length) import('./blur-highlight.js').then(({ blurHighlight }) => found.forEach(([node, words]) => blurHighlight(node, words)));

  const joinHead = document.querySelector('.join-page h1');
  if (joinHead) import('./ghost-type.js').then(({ ghostType }) => ghostType(joinHead, ['on Java 1.21.11.', 'at direct.seansaj.net.', 'with no whitelist.']));

  if (document.querySelector('#places [data-places]')) {
    const list = document.querySelector('#places [data-places]');
    const ready = () => import('./skewed-carousel.js').then(({ mountSpawnReel }) => mountSpawnReel());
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
