// The Field guide: commands (say what you want and get the command for it, the ones you will use most, a card for each
// that says exactly how it is typed and builds it a tap at a time, a search that knows the words players use, a
// practice chat that suggests as the game does, a short game to learn the basics in it, and the /warp menu's
// postcards), the three resource packs (and a few questions that pick one for you), voice chat, the rules, the modpack.
// The commands, the goals, the game's tasks, the postcards and the rules are drawn from data/*.json: change the data
// and the page follows.
//
//   js/guide-find.js     finding a command from what was typed    js/guide-card.js    a command's card, and its builder
//   js/guide-grammar.js  what can be typed next in a line         js/guide-chat.js    the practice chat
//   js/guide-learn.js    the basics game                          js/guide-warps.js   the postcards
//   js/guide-kit.js      small shared things
import { VERSION } from './config.js';
import { DUO, copyText, mountNav } from './nav.js';
import { mountReveals } from './reveal.js';
import { mountSpace } from './space.js';
import { baseOf, holesOf, makeIndex, nameOf, search } from './guide-find.js';
import { $, $$, calm, el, flip, glyph, mountGlow, mountToast, root, typedNodes, word } from './guide-kit.js';
import { mountChat } from './guide-chat.js';
import { cardInHash, mountCard } from './guide-card.js';
import { makeGrammar } from './guide-grammar.js';
import { mountLearn } from './guide-learn.js';
import { mountPostcards } from './guide-warps.js';

// The groups, in the order they are shown: [id in the data, its name, what is in it].
const GROUPS = [
  ['getting-around', 'Getting around', 'Spawn, warps, homes, and going to your friends.'],
  ['relics', 'Relics and crystals', 'The halls, the bosses, and looking after what you hold.'],
  ['economy', 'Candy canes', 'The money here: earning it, spending it, trading.'],
  ['social', 'Other players', 'Messages, mail, and who is online.'],
  ['fun', 'For fun', 'Boards, the arena, and things to do in between.'],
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
/** Where a visitor's kept commands are remembered: on this device, and nowhere else. */
const KEPT = 'zc-guide-yours';

// ---- the shell ----
mountNav();
mountSpace($('.sky canvas'));
for (const node of $$('[data-version]')) node.textContent = VERSION;
const spy = mountIndex();
mountFold();
mountNear();
mountGlow();
/** The commands' cards, once the commands are drawn. */
let cards = null;

// ---- the data ----
const load = (path) => fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
try {
  // (What the page plays with, data/practice.json, is not needed to read it: without it there is no game and there are no postcards.)
  const [commands, goals, rules, art, practice] = await Promise.all([...['data/commands.json', 'data/goals.json', 'data/rules.json', 'img/art.json'].map(load), load('data/practice.json').catch(() => ({}))]);
  drawCommands(commands, goals, practice ?? {});
  drawPacks(art);
  mountPick();
  drawRules(rules);
  $('main').dataset.ready = '1';
} catch (error) {
  for (const hole of $$('[data-commands], [data-packs], [data-rules]')) {
    hole.replaceChildren(el(hole.tagName === 'OL' ? 'li' : 'p', { class: 'failed' }, 'This part did not load. Refresh the page to try again.'));
  }
  for (const node of $$('[data-want], [data-starters], [data-yours], .browse-head')) node.hidden = true;
  $('main').dataset.ready = 'error';
  console.error(error);
}
// Each part of the guide arrives as you reach it: its heading, then what is in it, lists a row at a time.
// (Marked here, not in the page, so that everything can be read if this script never runs; and marked with the
// transitions off for a moment, so that what is waiting is simply gone, not seen fading out.)
root.classList.add('setting');
for (const node of $$('.part > .eyebrow, .part > .display, .part > .lede, .want, .starters > .how, .chat, .cards, .still, .browse-head, .group, .pick, .packs, .pack-music, .near, .soon-card')) node.setAttribute('data-reveal', '');
for (const list of $$('.ways, .rules')) [...list.children].forEach((li, i) => { li.setAttribute('data-reveal', ''); li.style.setProperty('--i', i % 3); });
$$('.tiles > li').forEach((li, i) => { li.setAttribute('data-reveal', ''); li.style.setProperty('--i', i % 4); });
for (const group of $$('.group')) $$('.cmd-row', group).forEach((row, i) => row.style.setProperty('--r', Math.min(i, 9)));
$('[data-near]')?.setAttribute('data-live', '');
void root.offsetWidth;
root.classList.remove('setting');
mountReveals();
spy.update();
// The lists grew after the page loaded: if the address asked for a section (guide.html#rules), go to it now; and if it
// asked for a command (guide.html#cmd/tpa), go to the commands and open its card.
const asked = cardInHash();
if (asked !== null) {
  document.getElementById('commands')?.scrollIntoView();
  cards?.open(`/${asked}`, null, { push: false, instant: true });
} else if (location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();

// ---- commands ----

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

/**
 * A sentence with the commands in it set as commands: "Type /home and stand still". A command that goes on for another
 * word is set whole when the two together are something that can be typed (`lines`): "/warp arena takes you there".
 */
function withCommands(text, lines = new Set()) {
  const out = [];
  let done = 0;
  for (const found of text.matchAll(/\/[a-z]+/g)) {
    let line = found[0];
    const more = text.slice(found.index + line.length).match(/^ [a-z]+/);
    if (more && lines.has(line + more[0])) line += more[0];
    if (found.index > done) out.push(text.slice(done, found.index));
    out.push(el('b', { class: 'cmd' }, line));
    done = found.index + line.length;
  }
  if (done < text.length) out.push(text.slice(done));
  return out;
}

/**
 * The commands a visitor has kept (the star on a card), remembered on this device. Only names of commands that are
 * in the data are kept or shown; a browser that will not store anything simply forgets them when the page goes.
 */
function keptCommands(byName, changed) {
  let list = [];
  try {
    const stored = JSON.parse(localStorage.getItem(KEPT) ?? '[]');
    if (Array.isArray(stored)) list = [...new Set(stored.filter((name) => typeof name === 'string' && byName.has(name)))];
  } catch { /* nothing kept */ }
  const save = () => { try { localStorage.setItem(KEPT, JSON.stringify(list)); } catch { /* kept until the page goes */ } };
  return {
    list: () => [...list],
    has: (name) => list.includes(name),
    /** Keeps `name`, or lets it go if it is kept. Returns whether it is kept now. */
    toggle(name) {
      if (!byName.has(name)) return false;
      const kept = !list.includes(name);
      list = kept ? [...list, name] : list.filter((n) => n !== name);
      save();
      changed(name, kept);
      return kept;
    },
  };
}

function drawCommands(commands, goals, practice) {
  const section = $('#commands'), holder = $('[data-commands]'), results = $('[data-results]'), pills = $('[data-pills]');
  const input = $('[data-find]'), clear = $('[data-find-clear]'), found = $('[data-find-count]'), none = $('[data-find-none]'), live = $('[data-copy-live]');
  const about = new Map(GROUPS.map(([id, title, text]) => [id, { title, text }]));
  const order = [...GROUPS.map(([id]) => id), ...new Set(commands.map((c) => c.group).filter((g) => !about.has(g)))];
  const byName = new Map(commands.map((command) => [nameOf(command.cmd), command]));
  const index = makeIndex(commands, { groups: GROUPS, goals });
  const say = mountToast();

  for (const node of $$('[data-count="commands"]')) node.textContent = `${word(commands.length)} commands`;

  // ---- the ones you have kept ----
  const yours = $('[data-yours]'), yoursList = $('[data-yours-list]');
  const chipFor = new Map();
  const chip = (name) => {
    if (!chipFor.has(name)) {
      const command = byName.get(name);
      chipFor.set(name, el('li', {}, el('button', { class: 'yours-chip', type: 'button', 'data-open': name, 'data-glow': true, 'aria-label': `${baseOf(command.cmd)}: ${command.title}. How it works` },
        glyph('star'), el('code', {}, baseOf(command.cmd)))));
    }
    return chipFor.get(name);
  };
  const drawYours = () => { yoursList.replaceChildren(...stars.list().map(chip)); yours.hidden = stars.list().length === 0; };
  const stars = keptCommands(byName, () => flip(() => [...yoursList.children], drawYours, { duration: 380 }));
  drawYours();

  // ---- the cards and the practice chat ----
  let chat = null;
  const grammar = makeGrammar(commands, practice.names ?? {});
  cards = mountCard({ commands, groups: GROUPS, grammar, stars, tryLine: (line) => chat.run(line) });
  chat = mountChat({ commands, grammar, spy, open: (name, from) => cards.open(name, from) });
  mountLearn({ lessons: practice.lessons, grammar, chat });
  // The postcards: only of places the practice chat can warp to (the ones that are never hidden).
  const arrive = byName.get('/warp')?.arrive;
  mountPostcards({ warps: practice.warps, locked: practice.locked, places: new Set(arrive && typeof arrive === 'object' ? Object.keys(arrive) : []), run: (line) => chat.run(line) });

  // ---- "I want to..." ----
  mountWant(goals, byName);

  // ---- the ones you will use most ----
  const starters = commands.filter((c) => Number.isInteger(c.starter)).sort((a, b) => a.starter - b.starter);
  const startBox = $('[data-starters]');
  if (!starters.length) startBox.hidden = true;
  else {
    $('[data-starters-h]').textContent = `The ${word(starters.length)} you will use most`;
    $('[data-tiles]').append(...starters.map((command, i) => {
      const base = baseOf(command.cmd);
      return el('li', {}, el('button', { class: 'tile', type: 'button', 'data-open': nameOf(command.cmd), 'data-glow': true, 'aria-label': `${base}: ${command.title}. How it works` },
        el('span', { class: 'tile-n' }, String(i + 1).padStart(2, '0')), glyph(command.group, 'glyph tile-glyph'),
        el('code', {}, base), el('span', { class: 'tile-title' }, command.title)));
    }));
  }

  // ---- every command, by group ----

  /** A command's row: the whole of it opens its card, and the small button at its end copies it. */
  function makeRow(command) {
    const name = nameOf(command.cmd), base = baseOf(command.cmd);
    const row = { command, name, base, text: el('code', { class: 'cmd-text' }, typedNodes(command.cmd)), what: el('p', { class: 'cmd-what' }, command.what) };
    row.hit = el('button', { class: 'cmd-hit', type: 'button', 'data-open': name, 'aria-label': `${base}: ${command.title}. How it works` });
    row.li = el('li', { class: 'cmd-row', 'data-cmd': command.cmd, 'data-glow': true }, row.hit, row.text, row.what,
      el('button', { class: 'cmd-copy', type: 'button', 'data-copy': name, 'aria-label': `Copy ${base}` }, 'Copy'), el('p', { class: 'cmd-say' }));
    return row;
  }

  const sections = order.map((group) => {
    const list = commands.filter((c) => c.group === group);
    if (!list.length) return null;
    const { title = group, text = '' } = about.get(group) ?? {}, id = `group-${group}`;
    return el('section', { class: 'group', 'data-group': group, 'aria-labelledby': id },
      el('header', { class: 'group-head' }, el('span', { class: 'group-mark', 'aria-hidden': 'true' }, glyph(group)),
        el('h4', { id }, title), text && el('p', {}, text),
        el('span', { class: 'group-n' }, String(list.length), el('span', { class: 'sr' }, list.length === 1 ? ' command' : ' commands'))),
      el('ul', { class: 'cmds' }, list.map((command) => makeRow(command).li)));
  }).filter(Boolean);
  holder.append(...sections);

  // One kind at a time: the pills.
  let kind = 'all';
  const pill = (id, label, n) => el('button', { type: 'button', 'aria-pressed': String(id === kind), 'data-kind': id }, el('span', {}, label), el('b', {}, String(n)));
  pills.append(pill('all', 'All', commands.length), ...sections.map((s) => pill(s.dataset.group, about.get(s.dataset.group)?.title ?? s.dataset.group, $$('.cmd-row', s).length)));
  pills.addEventListener('click', (event) => {
    const button = event.target.closest('[data-kind]');
    if (!button || button.dataset.kind === kind) return;
    kind = button.dataset.kind;
    for (const other of $$('[data-kind]', pills)) other.setAttribute('aria-pressed', String(other === button));
    button.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'instant' : 'smooth' });
    flip(() => sections.filter((s) => !s.hidden), () => {
      for (const s of sections) { s.hidden = kind !== 'all' && s.dataset.group !== kind; s.classList.add('in'); }
    });
    spy.update();
  });

  // ---- copying ----
  let resetTimer = 0, lastRow = null;
  const settle = (li) => { delete li.dataset.state; $('.cmd-copy', li).textContent = 'Copy'; $('.cmd-say', li).textContent = ''; };
  async function copy(button) {
    const command = byName.get(button.dataset.copy), li = button.closest('.cmd-row');
    if (!command || !li) return;
    const base = baseOf(command.cmd);
    // What is copied: the command itself, and a space after it if it takes more ("/home " for "/home [name]").
    const result = await copyText(holesOf(command.cmd).length ? `${base} ` : base, $('.cmd-text b', li));
    clearTimeout(resetTimer);
    if (lastRow && lastRow !== li && lastRow.isConnected) settle(lastRow);
    lastRow = li;
    li.dataset.state = result.state;
    button.textContent = result.state === 'done' ? 'Copied' : 'Selected';
    $('.cmd-say', li).textContent = result.state === 'done' ? '' : result.say;
    live.textContent = result.state === 'done' ? `Copied ${base}. Paste it into chat.` : `${base}: ${result.say}`;
    if (result.state === 'done') { say(`Copied ${base}`, 'Paste it into chat in game.'); resetTimer = setTimeout(() => settle(li), 2400); }
  }
  // Anything in the section that shows a command opens its card; the small buttons copy.
  section.addEventListener('click', (event) => {
    const on = event.target instanceof Element ? event.target : null;
    const copier = on?.closest('[data-copy]'), opener = on?.closest('[data-open]');
    if (copier) copy(copier); else if (opener) cards.open(opener.dataset.open, opener);
  });

  // ---- the search ----
  const resultRows = new Map();
  const resultRow = (entry) => {
    if (!resultRows.has(entry.name)) resultRows.set(entry.name, makeRow(entry.command));
    return resultRows.get(entry.name);
  };
  /**
   * Why a command is among the results when what was typed cannot be seen in it and is not a word for it either:
   * the word it was found by ("bal" finds /candycanes by "balance"). Null when there is nothing to explain.
   */
  function foundBy(entry, terms) {
    const seen = `${entry.command.cmd} ${entry.command.what}`.toLowerCase();
    for (const term of terms) {
      if (term.startsWith('/')) {
        // Typed as a command: it is one of this command's other names, or the start of one ("/sp" finds /music by /spawnmusic).
        const typed = term.slice(1), other = entry.name.startsWith(typed) ? null : entry.others.find((o) => o.startsWith(typed));
        if (other) return `/${other}`;
        continue;
      }
      if (seen.includes(term) || entry.phrases.includes(term) || entry.others.includes(term)) continue;   // typed as it is known
      const other = entry.others.find((o) => o.startsWith(term));
      if (other) return `/${other}`;
      const phrase = entry.phrases.find((p) => p.split(' ').some((w) => w.startsWith(term))) ?? (entry.command.title.toLowerCase().includes(term) ? entry.command.title : null);
      if (phrase) return phrase;
    }
    return null;
  }

  /** Shows the commands that fit what is typed, best first, in place of the groups; with nothing typed, the groups. */
  function filter() {
    const typed = input.value.trim(), finding = !!typed;
    const { terms, results: hits, loose, near } = search(index, typed);
    const slash = typed.startsWith('/'), marks = terms.filter((t) => t.length > 1);
    root.classList.toggle('finding', finding);
    clear.hidden = !finding;
    pills.hidden = finding;
    holder.hidden = finding;
    none.hidden = !finding || hits.length > 0;
    if (!none.hidden) $('[data-find-term]', none).textContent = typed;
    const draw = () => {
      results.hidden = !finding || hits.length === 0;
      results.replaceChildren(...(finding ? hits : []).map(({ entry }, i) => {
        const row = resultRow(entry), why = foundBy(entry, terms);
        row.text.replaceChildren(...typedNodes(entry.command.cmd, (text) => marked(text, marks)));
        row.what.replaceChildren(...marked(entry.command.what, slash ? [] : marks), ...(why ? [el('span', { class: 'cmd-why' }, 'Found by ', el('q', {}, why))] : []));
        if (i === 0) row.li.dataset.best = ''; else delete row.li.dataset.best;
        return row.li;
      }));
    };
    if (finding && !results.hidden) flip(() => [...results.children], draw, { duration: 360 }); else draw();
    const n = hits.length, of = `${n} of ${commands.length} commands`;
    found.textContent = !finding || !n ? '' : near ? `Nothing is called that. The closest: ${of}.` : loose ? `Nothing fits every word. ${of} fit some.` : `${of} match`;
    spy.update();
    return hits;
  }

  /** While something is typed, the results start right under the bars: bring them there if they are anywhere else. */
  function bringUp() {
    if (!input.value.trim()) return;
    const line = spy.line(true), top = found.getBoundingClientRect().top;
    if (top < line || top > line + 90) window.scrollTo({ top: Math.max(0, top + scrollY - line - 10), behavior: 'instant' });
  }

  input.addEventListener('input', () => { filter(); bringUp(); });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      // Enter opens the best match.
      const best = $('.cmd-row .cmd-hit', results);
      if (input.value.trim() && best && !results.hidden) { event.preventDefault(); cards.open(best.dataset.open, best); }
      return;
    }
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
    if (on?.closest('input, textarea, select, [contenteditable]') || root.classList.contains('menu-open') || root.classList.contains('card-open')) return;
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

// ---- "I want to..." ----

/**
 * Players think in goals, not in command names: a row of things to want (data/goals.json), each a button. Choosing
 * one finishes the sentence ("I want to go home"), says how in a line, and shows the command or commands for it; each
 * of those opens its card. The answers all lie in the same place, one over another, each folded shut until it is
 * asked for (css/guide.css), so the space is as tall as the answer in it and what lies below moves smoothly.
 */
function mountWant(goals, byName) {
  const box = $('[data-want]'), list = $('[data-want-goals]'), stack = $('[data-want-stack]'), line = $('[data-want-goal]'), live = $('[data-want-live]');
  const asks = goals.map((goal) => ({ ...goal, use: goal.use.filter((name) => byName.has(name)) })).filter((goal) => goal.use.length);
  if (!box || !asks.length) { if (box) box.hidden = true; return; }
  /** What can be typed whole, beyond a command's own name: its examples, and its other forms that take nothing. */
  const lines = new Set([...byName.values()].flatMap((command) => [...(command.examples ?? []).map((e) => e.line), ...(command.forms ?? []).map((f) => f.use).filter((use) => !holesOf(use).length)]));
  const buttons = asks.map((goal, i) => el('button', { type: 'button', 'aria-pressed': 'false', 'data-goal': i }, goal.goal));
  const panels = asks.map((goal, i) => el('div', { class: 'want-panel', 'data-panel': i }, el('div', { class: 'want-in' },
    el('p', { class: 'want-how' }, withCommands(goal.say, lines)),
    el('ul', { class: 'want-use' }, goal.use.map((name) => {
      const command = byName.get(name);
      return el('li', {}, el('button', { class: 'use', type: 'button', 'data-open': name, 'data-glow': true, 'aria-label': `${baseOf(command.cmd)}: ${command.title}. How it works` },
        el('code', {}, typedNodes(command.cmd)), el('span', {}, command.title)));
    })))));
  for (const panel of panels) panel.inert = true;
  list.append(...buttons.map((button) => el('li', {}, button)));
  stack.append(...panels);

  let chosen = -1, typing = 0;
  /** The goal is written into the sentence a letter at a time (at once, with reduced motion). */
  function write(text) {
    const mine = ++typing;
    if (calm) { line.textContent = text; return; }
    let i = 0;
    line.textContent = '';
    const step = () => {
      if (mine !== typing) return;
      line.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(step, 26);
    };
    step();
  }
  function choose(i) {
    chosen = i === chosen ? -1 : i;
    buttons.forEach((button, n) => button.setAttribute('aria-pressed', String(n === chosen)));
    panels.forEach((panel, n) => { panel.classList.toggle('on', n === chosen); panel.inert = n !== chosen; });
    box.dataset.open = String(chosen >= 0);
    if (chosen < 0) { typing += 1; line.textContent = '…'; live.textContent = ''; return; }
    const goal = asks[chosen];
    write(goal.goal);
    live.textContent = `To ${goal.goal}: ${goal.say}`;
  }
  list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-goal]');
    if (button) choose(Number(button.dataset.goal));
  });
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
  let current = -1, queued = false, forced = false, place = null;
  // While a foldable is half-way between its two layouts (the screen has changed, the page not yet), nothing here is
  // where it will be: the section you are in, and how far, are then kept as they last were.
  const between = matchMedia(DUO), midFold = () => root.classList.contains('duo') !== between.matches;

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
    if (midFold()) return;
    const at = line() + 60;
    let now = 0;
    parts.forEach((part, i) => { if (part.getBoundingClientRect().top <= at) now = i; });
    if (innerHeight + scrollY >= root.scrollHeight - 2) now = Math.max(now, parts.findLastIndex((part) => part.getBoundingClientRect().top < innerHeight));
    // Where you are, for a fold to come: how far into the section (as a share of its height, which a fold changes), or,
    // where it has only just come up to the bars, how far below them its top is.
    const box = parts[now].getBoundingClientRect(), under = at - 60;
    place = { now, into: box.top < under ? (under - box.top) / Math.max(1, box.height) : null, gap: scrollY > 0 && box.top - under <= 60 ? box.top - under : null };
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
  return { update, line, openFinder: () => { forced = true; update(); }, current: () => current, place: () => place, parts };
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
    // Where you were when the page last stood still in one layout (the index keeps it: by now the screen has changed
    // under the page, and what is on it is no longer what was being read).
    const { now, into, gap } = spy.place() ?? { now: 0, into: null, gap: null }, part = spy.parts[now];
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
