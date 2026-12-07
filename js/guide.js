// The Field guide: commands (searchable, tap to copy, and a practice chat to try them in), the three resource packs
// (and a few questions that pick one for you), voice chat, the rules, the modpack.
// The commands and the rules are drawn from data/*.json: change the data and the page follows.
import { VERSION } from './config.js';
import { DUO, copyText, mountNav } from './nav.js';
import { mountReveals } from './reveal.js';
import { mountSpace } from './space.js';

const GROUPS = [
  ['getting-around', 'Getting around'],
  ['relics', 'Relics and crystals'],
  ['economy', 'Candy canes'],
  ['social', 'Other players'],
  ['fun', 'For fun'],
];
// What each pack does, from the plugin's own pack menu. `hand` is how big things are in your hand, `motes` how many
// particles the picture shows and how big, `still` whether anything in it moves.
const PACKS = [
  { id: 'full', name: 'Full', line: 'The whole look, with everything moving.', best: 'Best for most computers',
    rows: [['In your hand', 'Full size'], ['Fire and particles', 'All of them, full size'], ['The world', 'Twinkling snow, snowy trees, and water, fire and lights that move']] },
  { id: 'low', name: 'Low', line: 'The same look, lighter on your computer.', best: 'Best for slower computers',
    rows: [['In your hand', 'Full size'], ['Fire and particles', 'Less smoke'], ['The world', 'Lighter snow and no clouds. Nothing animates: water, fire and lights hold still']] },
  { id: 'pvp', name: 'PvP', line: 'Built for fighting: less in your way.', best: 'Best for combat',
    rows: [['In your hand', 'Everything small, and a low shield'], ['Fire and particles', 'Low fire, tiny particles, a small totem pop'], ['The world', 'Light snow, short grass, clear glass']] },
];
const PACK_ART = 'img/cut/timeless-dagger.png';
// "Which pack is for me?": two or three questions. Fighting, or a bit of both, is asked whether a clear view is worth
// some of the look; whoever keeps the look is asked how the game runs.
const PICK = {
  play: { ask: 'What will you mostly be doing?', answers: [['fight', 'Fighting other players'], ['build', 'Building and exploring'], ['both', 'A bit of both']] },
  trade: { ask: 'In a fight, would you give up some of the look for a clearer view?', answers: [['yes', 'Yes, clear my screen'], ['no', 'No, keep the look']] },
  run: { ask: 'How does Minecraft run on your computer?', answers: [['smooth', 'Smoothly'], ['slow', 'It stutters'], ['unsure', 'Not sure']] },
};
const VERDICTS = {
  pvp: ['pvp', 'Small things in your hand, a low shield, low fire and tiny particles: nothing between you and the fight.'],
  full: ['full', 'Your computer can take it, so have all of it: twinkling snow, moving water and fire, everything full size.'],
  low: ['low', 'The same look with the heavy parts taken out: less smoke, no clouds, nothing animated. That should stop the stutter.'],
  try: ['full', 'Start with everything. If the game stutters, switch to Low: it is the same look, only lighter.'],
};
// The practice chat. Commands that move you count down the five seconds of standing still, then say where you are.
const ARRIVALS = { '/spawn': 'You are at spawn.', '/home': 'You are home.', '/back': 'You are back where you were.', '/rt': 'You are somewhere new, far from everyone.' };
const STARTERS = ['/menu', '/spawn', '/warp', '/home', '/shop', '/relics', '/packs', '/tiers'];
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

/** A small element builder: el('p', { class: 'x' }, 'text', child). Null and false children are left out. */
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'style') node.style.cssText = value; else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...kids.flat(Infinity).filter((kid) => kid !== null && kid !== false && kid !== undefined));
  return node;
}
const word = (n) => (n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '') : String(n));

// ---- the shell ----
mountNav();
mountSpace($('.sky canvas'));
for (const node of $$('[data-version]')) node.textContent = VERSION;
const spy = mountIndex();
mountFold();
mountNear();

// ---- the data ----
const load = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
try {
  const [commands, rules, art] = await Promise.all(['data/commands.json', 'data/rules.json', 'img/art.json'].map(load));
  drawCommands(commands);
  mountChat(commands);
  drawPacks(art);
  mountPick();
  drawRules(rules);
  $('main').dataset.ready = '1';
} catch (error) {
  for (const hole of $$('[data-commands], [data-packs], [data-rules]')) {
    hole.replaceChildren(el(hole.tagName === 'OL' ? 'li' : 'p', { class: 'failed' }, 'This part did not load. Refresh the page to try again.'));
  }
  $('main').dataset.ready = 'error';
  console.error(error);
}
// Each part of the guide arrives as you reach it: its heading, then what is in it, lists a row at a time.
// (Marked here, not in the page, so that everything can be read if this script never runs; and marked with the
// transitions off for a moment, so that what is waiting is simply gone, not seen fading out.)
root.classList.add('setting');
for (const node of $$('.part > .eyebrow, .part > .display, .part > .lede, .chat, .still, .group, .pick, .packs, .near, .soon-card')) node.setAttribute('data-reveal', '');
for (const list of $$('.ways, .rules')) [...list.children].forEach((li, i) => { li.setAttribute('data-reveal', ''); li.style.setProperty('--i', i % 3); });
for (const group of $$('.group')) $$('.cmd-row', group).forEach((row, i) => row.style.setProperty('--r', Math.min(i, 9)));
$('[data-near]')?.setAttribute('data-live', '');
void root.offsetWidth;
root.classList.remove('setting');
mountReveals();
spy.update();
// The lists grew after the page loaded: if the address asked for a section (guide.html#rules), go to it now.
if (location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();

// ---- commands ----

/** What tapping a command copies: the command itself, and a space after it if it wants more ("/home " for "/home [name]"). */
function splitCommand(cmd) {
  const at = cmd.indexOf(' [');
  return at < 0 ? { base: cmd, args: '', copy: cmd } : { base: cmd.slice(0, at), args: cmd.slice(at + 1), copy: `${cmd.slice(0, at)} ` };
}

/** `text` as nodes, with every part that matches one of `terms` wrapped in <mark>. */
function marked(text, terms) {
  if (!terms.length) return [text];
  const lower = text.toLowerCase(), hits = [];
  for (const term of terms) for (let at = lower.indexOf(term); at >= 0; at = lower.indexOf(term, at + term.length)) hits.push([at, at + term.length]);
  if (!hits.length) return [text];
  hits.sort((a, b) => a[0] - b[0]);
  const out = [];
  let done = 0;
  for (const [from, to] of hits) {
    if (to <= done) continue;
    const start = Math.max(from, done);
    if (start > done) out.push(text.slice(done, start));
    out.push(el('mark', {}, text.slice(start, to)));
    done = to;
  }
  if (done < text.length) out.push(text.slice(done));
  return out;
}

function drawCommands(commands) {
  const holder = $('[data-commands]'), input = $('[data-find]'), clear = $('[data-find-clear]'), found = $('[data-find-count]');
  const none = $('[data-find-none]'), live = $('[data-copy-live]');
  const known = new Map(GROUPS), order = [...GROUPS.map(([id]) => id), ...new Set(commands.map((c) => c.group).filter((g) => !new Map(GROUPS).has(g)))];
  const rows = [];
  let resetTimer = 0, lastRow = null;

  for (const node of $$('[data-count="commands"]')) node.textContent = `${word(commands.length)} commands`;

  async function copy(row) {
    const result = await copyText(row.copy, row.base);
    clearTimeout(resetTimer);
    if (lastRow && lastRow !== row) settle(lastRow);
    lastRow = row;
    row.li.dataset.state = result.state;
    row.state.textContent = result.state === 'done' ? 'Copied' : 'Selected';
    row.say.textContent = result.state === 'done' ? '' : result.say;
    live.textContent = result.state === 'done' ? `Copied ${row.base.textContent}. Paste it into chat.` : `${row.base.textContent}: ${result.say}`;
    if (result.state === 'done') resetTimer = setTimeout(() => settle(row), 2400);
  }
  function settle(row) {
    delete row.li.dataset.state;
    row.state.textContent = 'Copy';
    row.say.textContent = '';
  }

  holder.append(...order.map((group) => {
    const list = commands.filter((c) => c.group === group);
    if (!list.length) return null;
    const title = known.get(group) ?? group, id = `group-${group}`;
    const count = el('span', { class: 'group-n' }, String(list.length));
    const section = el('section', { class: 'group', 'data-group': group, 'aria-labelledby': id },
      el('h3', { id }, el('span', {}, title), count),
      el('ul', { class: 'cmds' }, list.map((command) => {
        const { base, args, copy: text } = splitCommand(command.cmd);
        const row = {
          command, copy: text,
          base: el('b', {}, base), args: args ? el('i', {}, args) : null, what: el('p', { class: 'cmd-what' }, command.what),
          state: el('span', { class: 'cmd-state', 'aria-hidden': 'true' }, 'Copy'), say: el('p', { class: 'cmd-say' }),
          hay: `${command.cmd} ${command.what} ${title}`.toLowerCase(), cmdHay: command.cmd.toLowerCase(),
        };
        const hit = el('button', { class: 'cmd-hit', type: 'button', 'aria-label': `Copy ${base}` });
        hit.addEventListener('click', () => copy(row));
        row.li = el('li', { class: 'cmd-row', 'data-cmd': command.cmd }, hit, el('code', { class: 'cmd-text' }, row.base, row.args && ' ', row.args), row.what, row.state, row.say);
        rows.push(row);
        return row.li;
      })));
    return section;
  }));
  for (const row of rows) row.group = row.li.closest('.group');

  /** Shows the commands that match what is typed. Every word typed has to be somewhere in the command, what it does, or its group. */
  function filter() {
    const typed = input.value.trim().toLowerCase();
    const slash = typed.startsWith('/');   // "/ho" looks only at the commands themselves
    const terms = typed.split(/\s+/).filter(Boolean);
    let shown = 0;
    const perGroup = new Map();
    for (const row of rows) {
      const match = terms.every((term) => (slash ? row.cmdHay : row.hay).includes(term));
      row.li.hidden = !match;
      if (match) { shown += 1; perGroup.set(row.group, (perGroup.get(row.group) ?? 0) + 1); }
      const { base, args } = splitCommand(row.command.cmd);
      row.base.replaceChildren(...marked(base, terms));
      row.args?.replaceChildren(...marked(args, terms));
      row.what.replaceChildren(...marked(row.command.what, slash ? [] : terms));
    }
    for (const group of $$('.group', holder)) {
      const n = perGroup.get(group) ?? 0;
      group.hidden = n === 0;
      $('.group-n', group).textContent = String(n);
    }
    clear.hidden = !typed;
    root.classList.toggle('finding', !!typed);
    none.hidden = shown > 0;
    if (!none.hidden) $('[data-find-term]', none).textContent = input.value.trim();
    found.textContent = !typed ? '' : shown === 0 ? '' : `${shown} of ${rows.length} commands match`;
    spy.update();
  }

  /** While something is typed, the results start right under the bars: bring them there if they are anywhere else. */
  function bringUp() {
    if (!input.value.trim()) return;
    const line = spy.line(true), top = found.getBoundingClientRect().top;
    if (top < line || top > line + 90) window.scrollTo({ top: Math.max(0, top + scrollY - line - 10), behavior: 'instant' });
  }

  input.addEventListener('input', () => { filter(); bringUp(); });
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (input.value) { event.preventDefault(); input.value = ''; filter(); } else input.blur();
  });
  const reset = () => { input.value = ''; filter(); input.focus({ preventScroll: true }); };
  clear.addEventListener('click', reset);
  $('[data-find-reset]').addEventListener('click', reset);
  // "/" anywhere on the page goes to the search box, as it does in game.
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    const on = event.target instanceof Element ? event.target : null;
    if (on?.closest('input, textarea, select, [contenteditable]') || root.classList.contains('menu-open')) return;
    event.preventDefault();
    spy.openFinder();
    input.focus({ preventScroll: true });
    input.select();
    bringUp();
  });
  input.addEventListener('focus', () => spy.update());
  input.addEventListener('blur', () => spy.update());
  if (input.value) filter();   // the browser kept what was typed (a reload, or Back)
}

// ---- resource packs ----

function drawPacks(art) {
  const holder = $('[data-packs]');
  const meta = art[PACK_ART];
  // The same motes every time: a small seeded generator.
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const motes = Array.from({ length: 18 }, (_, i) => el('i', { class: i % 2 ? 'few' : null, style: `--x: ${(4 + rand() * 92).toFixed(1)}%; --y: ${(6 + rand() * 80).toFixed(1)}%; --s: ${(2 + rand() * 3.2).toFixed(1)}px; --t: ${(5 + rand() * 6).toFixed(1)}s; --w: ${(-rand() * 8).toFixed(1)}s` }));

  const tabs = PACKS.map((pack, i) => el('button', { type: 'button', role: 'tab', id: `pack-tab-${pack.id}`, 'aria-controls': 'pack-panel', 'aria-selected': 'false', tabindex: i ? '-1' : '0', 'data-pack': pack.id }, pack.name));
  const tablist = el('div', { class: 'pack-tabs', role: 'tablist', 'aria-label': 'Choose a pack to see what it changes' }, tabs);
  const caption = el('span', { class: 'pack-caption' });
  const view = el('div', { class: 'pack-view', 'aria-hidden': 'true', 'data-live': true },
    el('span', { class: 'pack-motes' }, motes),
    el('span', { class: 'pack-cross' }),
    el('span', { class: 'pack-hand' },
      el('span', { class: 'lit', style: meta ? `--ar: ${(meta.w / meta.h).toFixed(4)}; --mx: ${meta.mx}; --my: ${meta.my}` : null },
        meta?.halo && el('img', { class: 'halo', src: meta.halo, alt: '', loading: 'lazy', decoding: 'async' }),
        el('img', { class: 'cut', src: PACK_ART, alt: '', width: meta?.w, height: meta?.h, loading: 'lazy', decoding: 'async' }))),
    caption);
  const name = el('h3', {}), line = el('p', { class: 'pack-line' }), best = el('p', { class: 'how' });
  const values = PACKS[0].rows.map(([label]) => ({ label, dd: el('dd', {}) }));
  const panel = el('div', { class: 'pack-say', role: 'tabpanel', id: 'pack-panel', tabindex: '0' },
    name, line, el('dl', {}, values.map(({ label, dd }) => el('div', {}, el('dt', {}, label), dd))), best);
  holder.append(tablist, view, panel);

  let chosen = -1;
  function choose(i, { quiet = false } = {}) {
    const pack = PACKS[i], before = chosen < 0 ? null : PACKS[chosen];
    chosen = i;
    tabs.forEach((tab, n) => { tab.setAttribute('aria-selected', String(n === i)); tab.tabIndex = n === i ? 0 : -1; });
    tablist.style.setProperty('--at', i);
    view.dataset.pack = pack.id; holder.dataset.pack = pack.id;
    panel.setAttribute('aria-labelledby', tabs[i].id);
    caption.textContent = `Your view · ${pack.name}`;
    name.textContent = pack.name; line.textContent = pack.line; best.textContent = pack.best;
    values.forEach(({ dd }, n) => {
      const changed = !quiet && before && before.rows[n][1] !== pack.rows[n][1];
      dd.textContent = pack.rows[n][1];
      dd.classList.remove('changed');
      if (changed) { void dd.offsetWidth; dd.classList.add('changed'); }   // what is different from the pack you were just looking at lights up
    });
  }
  tabs.forEach((tab, i) => tab.addEventListener('click', () => choose(i)));
  tablist.addEventListener('keydown', (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : step ? (chosen + step + tabs.length) % tabs.length : -1;
    if (to < 0) return;
    event.preventDefault();
    choose(to); tabs[to].focus();
  });
  // Keep room for the tallest description, so choosing a pack never moves the page under your finger.
  const reserve = () => {
    const keep = Math.max(0, chosen);
    panel.style.minHeight = '';
    let tallest = 0;
    PACKS.forEach((_, i) => { choose(i, { quiet: true }); tallest = Math.max(tallest, panel.offsetHeight); });
    panel.style.minHeight = `${tallest}px`;
    choose(keep, { quiet: true });
  };
  reserve();
  let wide = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; reserve(); } });
  document.fonts?.ready.then(reserve);
  drawPacks.reserve = reserve;
  /** Chooses a pack by its id, as if its tab had been pressed, and lights the tabs for a moment (for "which pack is for me?"). */
  drawPacks.choose = (id) => {
    const i = PACKS.findIndex((pack) => pack.id === id);
    if (i < 0) return;
    choose(i);
    holder.classList.remove('picked');
    void holder.offsetWidth;
    holder.classList.add('picked');
  };
}

// ---- which pack is for me? ----

/**
 * A few questions, one at a time, each answered with one tap; the answer is a pack, and the pack is chosen in the
 * picture below. Every question and every answer lies in the same place, one over the other, so the box is always
 * as tall as its tallest and the page never moves under a finger.
 */
function mountPick() {
  const box = $('[data-pick]'), stack = $('[data-pick-stack]'), say = $('[data-pick-say]');
  if (!box || !stack) return;
  const panels = new Map();
  let answers = {}, trail = [];

  for (const [id, { ask, answers: options }] of Object.entries(PICK)) {
    panels.set(id, el('div', { class: 'pick-panel', 'data-panel': id },
      el('h3', { tabindex: '-1' }, ask),
      el('p', { class: 'pick-answers' }, options.map(([value, label]) => el('button', { type: 'button', 'data-answer': value }, label))),
      id !== 'play' && el('button', { class: 'pick-back', type: 'button', 'data-pick-back': true }, 'Back')));
  }
  for (const [id, [pack, why]] of Object.entries(VERDICTS)) {
    const name = PACKS.find((p) => p.id === pack).name;
    panels.set(`is-${id}`, el('div', { class: 'pick-panel pick-verdict', 'data-panel': `is-${id}`, 'data-pack': pack },
      el('h3', { tabindex: '-1' }, el('span', { class: 'how' }, 'Your pack'), el('b', {}, name)),
      el('p', {}, why),
      el('button', { class: 'pick-back', type: 'button', 'data-pick-again': true }, 'Ask me again')));
  }
  stack.append(...panels.values());

  /** Which question is next, or which verdict it is. */
  const next = ({ play, trade, run }) => {
    if (!play) return 'play';
    if (play !== 'build' && !trade) return 'trade';
    if (trade === 'yes') return 'is-pvp';
    if (!run) return 'run';
    return run === 'slow' ? 'is-low' : run === 'unsure' ? 'is-try' : 'is-full';
  };

  let shown = null;
  function show(id, { focus = true, back = false } = {}) {
    for (const [key, panel] of panels) {
      const on = key === id;
      panel.classList.toggle('on', on);
      panel.classList.toggle('past', !on && !back && key === shown);
      panel.inert = !on;
    }
    shown = id;
    const panel = panels.get(id);
    box.dataset.at = id;
    if (focus) $('h3', panel).focus({ preventScroll: true });
    if (!id.startsWith('is-')) { say.textContent = ''; return; }
    // A verdict: the pack is chosen below, and the picture of it is brought into view if it is not.
    const pack = panel.dataset.pack, name = PACKS.find((p) => p.id === pack).name;
    drawPacks.choose?.(pack);
    say.textContent = `Your pack is ${name}. It is chosen below.`;
    const packs = $('[data-packs]').getBoundingClientRect(), tall = window.visualViewport?.height ?? innerHeight;
    const by = Math.min(packs.bottom - tall + 20, box.getBoundingClientRect().top - spy.line() - 10);
    if (by > 0) window.scrollBy({ top: by, behavior: calm ? 'instant' : 'smooth' });
  }

  stack.addEventListener('click', (event) => {
    const answer = event.target.closest('[data-answer]');
    if (answer) {
      const at = answer.closest('[data-panel]').dataset.panel;
      answers[at] = answer.dataset.answer;
      trail.push(at);
      show(next(answers));
    } else if (event.target.closest('[data-pick-back]')) {
      const last = trail.pop();
      if (last) delete answers[last];
      delete answers[shown];
      show(last ?? 'play', { back: true });
    } else if (event.target.closest('[data-pick-again]')) {
      answers = {}; trail = [];
      show('play', { back: true });
    }
  });
  show('play', { focus: false });
}

// ---- the practice chat ----

/** How many single-letter changes turn `a` into `b` (for "did you mean"). */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nextRow = [i];
    for (let j = 1; j <= b.length; j++) nextRow[j] = Math.min(row[j] + 1, nextRow[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = nextRow;
  }
  return row[b.length];
}

/**
 * The practice chat: type a command as in game (suggestions follow what is typed; Tab or a tap completes one), press
 * Enter, and read what it would do. It only knows the commands in data/commands.json: anything else, whatever it is,
 * is "unknown". Nothing typed here leaves the page.
 * The box never changes height: replies scroll inside the log, suggestions are one row that scrolls sideways.
 */
function mountChat(commands) {
  const chat = $('[data-chat]'), log = $('[data-chat-log]'), list = $('[data-chat-list]'), form = $('[data-chat-form]'), input = $('[data-chat-input]'), live = $('[data-copy-live]');
  if (!chat || !input) return;
  const known = commands.map((command) => { const parts = splitCommand(command.cmd); return { command, ...parts, key: parts.base.toLowerCase(), hay: `${command.cmd} ${command.what}`.toLowerCase() }; });
  const byLength = [...known].sort((a, b) => b.key.length - a.key.length);
  const sent = [];
  let options = [], active = -1, recall = -1, turns = 0;

  /**
   * The command a line of chat starts with (the longest that fits: "/mail send" before "/mail"), or null. A command
   * of two words answers to its first word as well ("/mail read" is told about "/mail send", which says how to read).
   */
  const find = (typed) => {
    const low = typed.toLowerCase(), first = low.split(' ')[0];
    return byLength.find((k) => low === k.key || low.startsWith(`${k.key} `)) ?? byLength.find((k) => k.key.includes(' ') && k.key.split(' ')[0] === first) ?? null;
  };

  /** The commands to offer for what is typed so far. */
  function matches(typed) {
    const raw = typed.trimStart().toLowerCase(), low = raw.trimEnd();
    if (!low) return STARTERS.map((base) => known.find((k) => k.key === base)).filter(Boolean);
    const exact = byLength.find((k) => raw.startsWith(`${k.key} `));
    if (exact) return [exact];   // already past the command and into what it takes
    if (low.startsWith('/')) {
      const word = low.slice(1);
      return [...known.filter((k) => k.key.startsWith(low)), ...known.filter((k) => !k.key.startsWith(low) && word.length > 1 && k.key.includes(word))].slice(0, 8);
    }
    const words = low.split(/\s+/);
    return [...known.filter((k) => k.key.includes(words[0])), ...known.filter((k) => !k.key.includes(words[0]) && words.every((w) => k.hay.includes(w)))].slice(0, 8);
  }

  function offer() {
    options = matches(input.value);
    active = -1;
    list.replaceChildren(...(options.length
      ? options.map((k, i) => el('li', { role: 'option', id: `chat-opt-${i}`, 'aria-selected': 'false', 'data-i': i }, el('b', {}, k.base), k.args && ' ', k.args && el('i', {}, k.args)))
      : [el('li', { class: 'chat-none', role: 'presentation' }, 'No command like that. Try /menu.')]));
    list.scrollLeft = 0;
    input.setAttribute('aria-expanded', String(options.length > 0));
    input.removeAttribute('aria-activedescendant');
  }
  function mark(i) {
    active = i;
    [...list.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
    if (i < 0) { input.removeAttribute('aria-activedescendant'); return; }
    const li = list.children[i];
    input.setAttribute('aria-activedescendant', li.id);
    list.scrollTo({ left: li.offsetLeft - (list.clientWidth - li.offsetWidth) / 2, behavior: calm ? 'instant' : 'smooth' });
  }

  /** A suggestion is taken: one that needs more (a name, a player) is finished for you to go on typing; any other is sent. */
  function take(k) {
    if (!k.args) { send(k.base); return; }
    input.value = k.copy;
    offer();
    input.focus({ preventScroll: true });
    keep();
  }

  /** What the game would do with a line of chat. Returns { kind, nodes, copy }. */
  function answer(typed) {
    const text = typed.replace(/\s+/g, ' ').trim();
    const tryIt = (base) => el('button', { class: 'chat-try', type: 'button', 'data-try': base }, base);
    if (!text.startsWith('/')) {
      return { kind: 'say', nodes: [el('p', { class: 'chat-what' }, 'That is not a command: everyone online would read it. Commands start with a slash.'), el('p', { class: 'chat-near' }, 'Try ', tryIt('/menu'))] };
    }
    const k = find(text);
    if (!k) {
      const word = text.split(' ')[0].toLowerCase();
      // Near misses: what it starts, what holds it, or what is a slip of the finger away. Nothing else is ever named.
      const near = known.filter((x) => (word.length > 1 && x.key.startsWith(word)) || (word.length > 3 && x.key.includes(word.slice(1))) || distance(word, x.key) <= (word.length > 5 ? 2 : 1)).slice(0, 3);
      return { kind: 'unknown', nodes: [el('p', { class: 'chat-what' }, 'Unknown command.'),
        el('p', { class: 'chat-near' }, near.length ? ['Did you mean ', near.map((x, i) => [i ? ' or ' : '', tryIt(x.base)]), '?'] : ['Try ', tryIt('/menu'), ' to see everything.'])] };
    }
    const more = text.toLowerCase().startsWith(`${k.key} `);
    const nodes = [el('p', { class: 'chat-what' }, k.command.what)];
    if (k.args && !more) nodes.push(el('p', { class: 'chat-more' }, 'In full: ', el('code', {}, el('b', {}, k.base), ' ', el('i', {}, k.args))));
    const arrive = ARRIVALS[k.key];
    if (arrive) nodes.push(el('p', { class: 'chat-wait', 'data-arrive': arrive }, calm ? `Stand still for 5 seconds. ${arrive}` : ['Stand still. ', el('b', {}, '5')]));
    // What Copy takes: the line as typed if it went past the command, and the command itself (ready to go on typing) if not.
    return { kind: 'ok', nodes, copy: more || (text.includes(' ') && text.toLowerCase() !== k.key) ? text : k.copy, name: k.base };
  }

  function send(typed) {
    const text = typed.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (sent.at(-1) !== text) sent.push(text);
    recall = -1;
    $('[data-chat-empty]', log)?.remove();
    const { kind, nodes, copy, name } = answer(text);
    const you = el('code', {}, text);
    const turn = el('div', { class: 'chat-turn', 'data-kind': kind, 'data-n': ++turns },
      el('p', { class: 'chat-you' }, el('span', { class: 'sr' }, 'You typed '), you),
      el('div', { class: 'chat-reply' }, nodes,
        copy && el('p', { class: 'chat-acts' }, el('button', { class: 'chat-copy', type: 'button', 'aria-label': `Copy ${copy.trim()}` }, 'Copy'), el('span', { class: 'chat-note' }))));
    if (copy) {
      const button = $('.chat-copy', turn), note = $('.chat-note', turn);
      button.addEventListener('click', async () => {
        const result = await copyText(copy, you);
        button.textContent = result.state === 'done' ? 'Copied' : 'Selected';
        note.textContent = result.state === 'done' ? 'Paste it into chat in game.' : result.say;
        live.textContent = result.state === 'done' ? `Copied ${name}. Paste it into chat.` : `${name}: ${result.say}`;
        if (result.state === 'done') setTimeout(() => { if (button.isConnected) { button.textContent = 'Copy'; note.textContent = ''; } }, 2400);
      });
    }
    // The five seconds of standing still, counted down; then where you are.
    const wait = $('.chat-wait b', turn);
    if (wait) {
      let left = 5;
      const tick = setInterval(() => {
        if (!turn.isConnected) { clearInterval(tick); return; }
        left -= 1;
        if (left > 0) { wait.textContent = String(left); return; }
        clearInterval(tick);
        const line = wait.parentElement;
        line.textContent = line.dataset.arrive;
        line.classList.add('there');
      }, 1000);
    }
    log.append(turn);
    while (log.children.length > 12) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
    input.value = '';
    offer();
  }

  // Keeping the bar in sight on a phone: when the keyboard comes up (the visual viewport shrinks; nothing in the
  // page changes size), the page is moved so the whole chat sits between the top bars and the keyboard; where there
  // is not room for all of it, the bar you type in and the last reply win, just above the keyboard.
  const view = window.visualViewport;
  function keep() {
    if (document.activeElement !== input) return;
    const box = chat.getBoundingClientRect();
    const top = view?.offsetTop ?? 0, bottom = top + (view?.height ?? innerHeight) - 8, line = top + spy.line(true);
    const by = box.height > bottom - line || box.bottom > bottom ? box.bottom - bottom : box.top < line ? box.top - line : 0;
    if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: 'instant' });
  }
  input.addEventListener('focus', () => { setTimeout(keep, 80); setTimeout(keep, 420); });
  view?.addEventListener('resize', keep);

  input.addEventListener('input', () => { recall = -1; offer(); });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      // An empty bar and the up arrow: what you sent before, as in game. Otherwise the arrows walk the suggestions.
      if (!input.value && step < 0 && active < 0 && sent.length) { event.preventDefault(); recall = recall < 0 ? sent.length - 1 : Math.max(0, recall - 1); input.value = sent[recall]; offer(); return; }
      if (!options.length) return;
      event.preventDefault();
      mark(active + step < -1 ? options.length - 1 : active + step >= options.length ? -1 : active + step);
    } else if (event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      // Tab finishes the command, as in game; with nothing to finish it is an ordinary Tab, and moves on.
      const k = options[Math.max(0, active)];
      if (!input.value.trim() || !k || input.value === k.copy || input.value.toLowerCase().startsWith(`${k.key} `)) return;
      event.preventDefault();
      input.value = k.copy;
      offer();
    } else if (event.key === 'Escape') {
      if (active >= 0) { event.preventDefault(); mark(-1); } else if (input.value) { event.preventDefault(); input.value = ''; offer(); }
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (active >= 0) take(options[active]); else send(input.value);
  });
  // A tap on a suggestion must not take the focus from the bar (a phone would drop its keyboard), nor give it.
  list.addEventListener('pointerdown', (event) => { if (event.target.closest('[role="option"]')) event.preventDefault(); });
  list.addEventListener('mousedown', (event) => { if (event.target.closest('[role="option"]')) event.preventDefault(); });
  list.addEventListener('click', (event) => {
    const li = event.target.closest('[role="option"]');
    if (li) take(options[Number(li.dataset.i)]);
  });
  log.addEventListener('click', (event) => {
    const again = event.target.closest('[data-try]');
    if (again) send(again.dataset.try);
  });
  offer();
}

// ---- voice chat: how near is near ----

function mountNear() {
  const box = $('[data-near]'), range = $('[data-near-range]'), say = $('[data-near-say]');
  if (!box || !range) return;
  const LEVELS = [
    [22, 'Loud and clear', 'They are right next to you.'],
    [50, 'Clear', 'Close enough to talk.'],
    [77, 'Faint', 'Almost out of range.'],
    [101, 'Silence', 'Too far away to hear.'],
  ];
  const bars = el('span', { class: 'near-bars', 'aria-hidden': 'true' }, Array.from({ length: 5 }, () => el('i')));
  const title = el('b'), rest = el('span');
  say.append(bars, title, ' ', rest);
  let shown = '';
  const paint = () => {
    const far = Number(range.value), loud = Math.max(0, Math.min(1, 1 - far / 78));
    const [, name, text] = LEVELS.find(([limit]) => far < limit);
    box.style.setProperty('--far', (far / 100).toFixed(3));
    box.style.setProperty('--loud', loud.toFixed(3));
    $$('i', bars).forEach((bar, i) => bar.classList.toggle('on', loud > 0 && loud * 5 > i));
    range.setAttribute('aria-valuetext', `${name}. ${text}`);
    if (name !== shown) { shown = name; title.textContent = name; rest.textContent = text; }
  };
  range.addEventListener('input', paint);
  paint();
}

// ---- rules ----

function drawRules(rules) {
  $('[data-rules]').append(...rules.map((rule, i) => el('li', {},
    el('span', { class: 'n', 'aria-hidden': 'true' }, String(i + 1)),
    el('div', {},
      el('h3', {}, rule.title),
      el('p', {}, rule.text),
      rule.placeholder && el('span', { class: 'tag' }, 'Placeholder')))));
}

// ---- the section index: where you are ----

/**
 * Keeps the index in step with the page: the section under the top of the screen is marked in it.
 * On a phone the index is a bar of chips stuck under the top bar, and the search box folds away outside Commands.
 */
function mountIndex() {
  const side = $('[data-side]'), list = $('[data-index]'), input = $('[data-find]');
  const links = $$('a', list), parts = links.map((a) => document.getElementById(a.hash.slice(1)));
  let current = -1, queued = false, forced = false;

  const isBar = () => getComputedStyle(side).getPropertyValue('--bar').trim() === '1';
  const fold = $('.finder-fold', side);
  /**
   * The height on the screen below which the page can be read: under the top bar, and under the chip bar where there
   * is one. `withFinder` counts the search box too, where it hangs open below the chips.
   */
  const line = (withFinder = false) => {
    if (!isBar()) return (parseFloat(getComputedStyle(root).scrollPaddingTop) || 84) + 8;
    const stuckAt = parseFloat(getComputedStyle(side).top) || 0;
    return Math.max(stuckAt, 0) + side.offsetHeight + (withFinder && side.dataset.finder === 'true' ? fold.scrollHeight : 0) + 8;
  };

  function update() {
    queued = false;
    const at = line() + 60;
    let now = 0;
    parts.forEach((part, i) => { if (part.getBoundingClientRect().top <= at) now = i; });
    if (innerHeight + scrollY >= root.scrollHeight - 2) now = Math.max(now, parts.findLastIndex((part) => part.getBoundingClientRect().top < innerHeight));
    // Stuck under the top bar (a phone, scrolled past the title)? Then the two bars are one solid header.
    const bar = isBar();
    root.classList.toggle('index-stuck', bar && side.getBoundingClientRect().top <= parseFloat(getComputedStyle(side).top) + 1);
    const finderOpen = now === 0 || forced || !!input.value || document.activeElement === input;
    if (side.dataset.finder !== String(finderOpen)) side.dataset.finder = String(finderOpen);
    if (now === current) return;
    current = now;
    links.forEach((link, i) => { if (i === now) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current'); });
    list.style.setProperty('--at', now);
    side.dataset.at = parts[now].id;
    if (bar) {
      const chip = links[now].parentElement;
      list.scrollTo({ left: chip.offsetLeft - (list.clientWidth - chip.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
    }
  }
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', () => { forced = false; ask(); }, { passive: true });
  addEventListener('resize', ask);
  update();
  return { update, line, openFinder: () => { forced = true; update(); }, current: () => current, parts };
}

// ---- an open foldable ----

/**
 * iPhone Duo and friends. Opened, the screen is two halves with a hinge between: the title, search and index go on
 * the left half and the guide itself on the right (the class "duo" on <html>, set before the first frame in guide.html).
 * Opening or closing the phone while the page is up rearranges it with a view transition where the browser has them,
 * and keeps you on the section you were reading.
 */
function mountFold() {
  const fold = matchMedia(DUO);
  const apply = () => {
    // Where you are: which section, and how far into it (as a share of its height, since its height is about to change).
    const now = Math.max(0, spy.current()), part = spy.parts[now], box = part.getBoundingClientRect(), line = spy.line();
    // (Or, where the section has only just come up to the bars, how far below them its top is.)
    const into = box.top < line ? (line - box.top) / Math.max(1, box.height) : null, gap = scrollY > 0 && box.top - line <= 60 ? box.top - line : null;
    root.classList.toggle('duo', fold.matches);
    drawPacks.reserve?.();
    if (into !== null || gap !== null) {
      const after = part.getBoundingClientRect();
      window.scrollTo({ top: Math.max(0, after.top + scrollY - spy.line() + (into !== null ? into * after.height : -gap)), behavior: 'instant' });
    }
    spy.update();
  };
  if (root.classList.contains('duo') !== fold.matches) apply();
  fold.addEventListener('change', () => {
    if (calm || !document.startViewTransition) { apply(); return; }
    root.classList.add('folding');
    const done = () => root.classList.remove('folding');
    try { document.startViewTransition(apply).finished.then(done, done); } catch { apply(); done(); }
  });
}
