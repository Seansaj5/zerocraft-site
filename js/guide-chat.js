// The Field guide's practice chat: type a command as you would in game (suggestions follow what is typed; Tab or a tap
// completes one), press Enter, and read what it would do. It only knows the commands in data/commands.json: anything
// else, whatever it is, is "unknown". Nothing typed here leaves the page.
// The box never changes height: replies scroll inside the log, suggestions are one row that scrolls sideways.
//
//   mountChat({ commands, spy, open })   `spy` is the page's section index (for where the bars end); `open(name)`
//                                        opens a command's card. Returns { run(line, { typed }) } for "Try it".
import { copyText } from './nav.js';
import { baseOf, distance, holesOf, nameOf } from './guide-find.js';
import { $, calm, el, typedNodes } from './guide-kit.js';

/** A place asked for by name that is not one of those the page knows (and it knows only the ones that are never hidden). */
const NOWHERE = 'That is not a place you can warp to yet. Type /warp to see the ones you can.';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function mountChat({ commands, spy, open }) {
  const chat = $('[data-chat]'), log = $('[data-chat-log]'), list = $('[data-chat-list]'), form = $('[data-chat-form]'), input = $('[data-chat-input]'), live = $('[data-copy-live]');
  if (!chat || !input) return { run() {} };
  const known = commands.map((command) => {
    const base = baseOf(command.cmd), holes = holesOf(command.cmd);
    return { command, base, name: nameOf(command.cmd), args: holes.map((h) => h.text).join(' '), copy: holes.length ? `${base} ` : base, key: base.toLowerCase(), hay: `${command.cmd} ${command.title ?? ''} ${command.what} ${(command.tags ?? []).join(' ')}`.toLowerCase() };
  });
  const byName = new Map(known.map((k) => [k.name, k]));
  const byLength = [...known].sort((a, b) => b.key.length - a.key.length);
  // What is offered before anything is typed: the ones a new player uses most.
  const starters = known.filter((k) => k.command.starter).sort((a, b) => a.command.starter - b.command.starter);
  const sent = [];
  let options = [], active = -1, recall = -1, turns = 0, typing = 0;

  /** The command a line of chat is: its first word says ("/mail read" is /mail, and is told about /mail). */
  const find = (typed) => byName.get(typed.toLowerCase().split(' ')[0]) ?? null;

  /**
   * Which way of typing a command a line is: the command as it is listed, or one of its other forms ("/mail read",
   * "/warp <place>"). The one whose own words all match and that accounts best for what was typed.
   */
  function formOf(k, text) {
    const typed = text.toLowerCase().split(' ');
    let best = { use: k.command.cmd, what: k.command.what, main: true }, bestScore = -1;
    for (const way of [best, ...(k.command.forms ?? [])]) {
      const words = baseOf(way.use).toLowerCase().split(' '), holes = holesOf(way.use);
      if (words.some((w, i) => typed[i] !== w)) continue;
      const extra = typed.length - words.length;
      const score = words.length * 10 + (holes.length && extra > 0 ? 5 : 0) + (!holes.length && extra === 0 ? 6 : 0) + (way.main ? 1 : 0);
      if (score > bestScore) { best = way; bestScore = score; }
    }
    return best;
  }

  /** The commands to offer for what is typed so far. */
  function matches(typed) {
    const raw = typed.trimStart().toLowerCase(), low = raw.trimEnd();
    if (!low) return starters.length ? starters : known.slice(0, 8);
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

  /** What the game would do with a line of chat. Returns { kind, nodes, copy, name }. */
  function answer(typed) {
    const text = typed.replace(/\s+/g, ' ').trim();
    const tryIt = (base) => el('button', { class: 'chat-try', type: 'button', 'data-try': base }, base);
    if (!text.startsWith('/')) {
      return { kind: 'say', nodes: [el('p', { class: 'chat-what' }, 'That is not a command: everyone online would read it. Commands start with a slash.'), el('p', { class: 'chat-near' }, 'Try ', tryIt('/menu'))] };
    }
    const k = find(text);
    if (!k) {
      const first = text.split(' ')[0].toLowerCase();
      // Near misses: what it starts, what holds it, or what is a slip of the finger away. Nothing else is ever named.
      const near = known.filter((x) => (first.length > 1 && x.key.startsWith(first)) || (first.length > 3 && x.key.includes(first.slice(1))) || distance(first, x.key) <= (first.length > 5 ? 2 : 1)).slice(0, 3);
      return { kind: 'unknown', nodes: [el('p', { class: 'chat-what' }, 'Unknown command.'),
        el('p', { class: 'chat-near' }, near.length ? ['Did you mean ', near.map((x, i) => [i ? ' or ' : '', tryIt(x.base)]), '?'] : ['Try ', tryIt('/menu'), ' to see everything.'])] };
    }
    const way = formOf(k, text), words = text.split(' ');
    const given = words.slice(baseOf(way.use).split(' ').length);            // what was typed after the command's own words
    const more = text.toLowerCase().startsWith(`${k.key} `);
    const nodes = [el('p', { class: 'chat-what' }, way.what)];
    if (holesOf(way.use).length && !given.length) nodes.push(el('p', { class: 'chat-more' }, 'In full: ', el('code', {}, typedNodes(way.use))));
    // Commands that move you count down the five seconds of standing still, then say where you are.
    const there = k.command.arrive;
    const arrive = typeof there === 'string' ? (way.main ? there : null) : there && given.length ? there[given[0].toLowerCase()] ?? false : null;
    if (arrive === false) nodes.push(el('p', { class: 'chat-near' }, NOWHERE));
    else if (arrive) {
      nodes.push(el('p', { class: 'chat-wait', 'data-arrive': arrive }, calm ? `Stand still for 5 seconds. ${arrive}`
        : ['Stand still. ', el('b', {}, el('span', {}, '5'), ring()), el('i', { class: 'trip-way', 'aria-hidden': 'true' }, el('i', { class: 'trip-dot' })), el('i', { class: 'trip-star', 'aria-hidden': 'true' })]));
    }
    // What Copy takes: the line as typed if it went past the command, and the command itself (ready to go on typing) if not.
    return { kind: 'ok', nodes, copy: more || (text.includes(' ') && text.toLowerCase() !== k.key) ? text : k.copy, name: k.base, card: k.name };
  }

  /** The ring round the count: it closes as the five seconds pass. */
  function ring() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 28 28'); svg.setAttribute('aria-hidden', 'true');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '14'); circle.setAttribute('cy', '14'); circle.setAttribute('r', '12');
    svg.append(circle);
    return svg;
  }

  function send(typed) {
    const text = typed.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (sent.at(-1) !== text) sent.push(text);
    recall = -1;
    $('[data-chat-empty]', log)?.remove();
    const { kind, nodes, copy, name, card } = answer(text);
    const you = el('code', {}, text);
    const turn = el('div', { class: 'chat-turn', 'data-kind': kind, 'data-n': ++turns },
      el('p', { class: 'chat-you' }, el('span', { class: 'sr' }, 'You typed '), you),
      el('div', { class: 'chat-reply' }, nodes,
        copy && el('p', { class: 'chat-acts' },
          el('button', { class: 'chat-copy', type: 'button', 'aria-label': `Copy ${copy.trim()}` }, 'Copy'),
          card && el('button', { class: 'chat-card', type: 'button', 'data-card': card, 'aria-label': `How ${name} works` }, 'How it works'),
          el('span', { class: 'chat-note' }))));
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
    // The five seconds of standing still, counted down; then the short trip, and where you are.
    const count = $('.chat-wait b span', turn);
    if (count) {
      let left = 5;
      const line = count.closest('.chat-wait');
      const tick = setInterval(() => {
        if (!turn.isConnected) { clearInterval(tick); return; }
        left -= 1;
        if (left > 0) { count.textContent = String(left); return; }
        clearInterval(tick);
        line.classList.add('go');
        setTimeout(() => {
          line.replaceChildren(line.dataset.arrive, el('i', { class: 'trip-star', 'aria-hidden': 'true' }));
          line.classList.remove('go');
          line.classList.add('there');
        }, 520);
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

  input.addEventListener('input', () => { recall = -1; typing += 1; offer(); });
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
    typing += 1;
    if (active >= 0) take(options[active]); else send(input.value);
  });
  // A tap on a suggestion must not take the focus from the bar (a phone would drop its keyboard), nor give it.
  list.addEventListener('pointerdown', (event) => { if (event.target.closest('[role="option"]')) event.preventDefault(); });
  list.addEventListener('mousedown', (event) => { if (event.target.closest('[role="option"]')) event.preventDefault(); });
  list.addEventListener('click', (event) => {
    const li = event.target.closest('[role="option"]');
    if (li) { typing += 1; take(options[Number(li.dataset.i)]); }
  });
  log.addEventListener('click', (event) => {
    const again = event.target.closest('[data-try]'), card = event.target.closest('[data-card]');
    if (again) send(again.dataset.try);
    else if (card) open(card.dataset.card, card);
  });
  offer();

  /**
   * Sends a line for the visitor ("Try it" on a card): the chat is brought into view, the line is typed into the
   * bar a letter at a time, and sent. With reduced motion it is simply sent. The bar is not given the focus (a
   * phone would raise its keyboard over the answer): the log is, so the answer is what is read next.
   */
  async function run(line, { typed = true } = {}) {
    const mine = ++typing;
    const box = chat.getBoundingClientRect(), top = spy.line(true), tall = window.visualViewport?.height ?? innerHeight;
    if (box.top < top || box.bottom > tall - 12) window.scrollBy({ top: box.top - Math.max(top + 12, (tall - box.height) / 2), behavior: calm ? 'instant' : 'smooth' });
    log.focus({ preventScroll: true });
    if (typed && !calm) {
      input.value = '';
      await wait(260);
      const pause = Math.max(14, Math.min(42, 520 / line.length));
      for (let i = 1; i <= line.length && mine === typing; i++) { input.value = line.slice(0, i); await wait(pause); }
      if (mine !== typing) return;   // the visitor started typing for themselves
      offer();
      chat.classList.add('sending');
      await wait(220);
      chat.classList.remove('sending');
      if (mine !== typing) return;
    }
    send(line);
  }
  return { run };
}
