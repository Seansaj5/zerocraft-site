// The Field guide's practice chat: type a command as you would in game, press Enter, and read what it would do.
// It only knows the commands in data/commands.json: anything else, whatever it is, is "unknown". Nothing typed here
// leaves the page.
//
// Suggestions work as they do in game. Type a slash and a list opens above the bar, narrowing with every letter: the
// commands first, then, past the command, what it takes (a place, a pack, on or off). Tab finishes the word the list
// is offering (the first, or the one the arrows have chosen); a tap or Enter on a chosen one takes it, and sends the
// line when nothing more can follow. What is still to come is shown greyed after the cursor: the rest of the word,
// then "<player> <message>". Before anything is typed there is a row of the commands a new player uses most; words
// without a slash ("teleport") find commands by what they do.
// The box never changes height: replies scroll inside the log, and the list lies over it.
//
//   mountChat({ commands, grammar, spy, open })
//     grammar   js/guide-grammar.js made from the same commands: what can be typed next
//     spy       the page's section index (for where the bars end); open(name) opens a command's card
//   returns { run(line), judge(fn), learn(on), focus() }
//     run       sends a line for the visitor ("Try it", a postcard): typed out, then sent
//     judge     fn(line, { known }) is asked about each line the visitor sends, and may answer with nodes to add to
//               the reply (the basics game)
//     learn     true while the game is on: the row of starters gives way to the game's own buttons
import { copyText } from './nav.js';
import { baseOf, distance, holesOf, nameOf } from './guide-find.js';
import { $, calm, el, typedNodes } from './guide-kit.js';

/** A place asked for by name that is not one of those the page knows (and it knows only the ones that are never hidden). */
const NOWHERE = 'That is not a place you can warp to yet. Type /warp to see the ones you can.';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function mountChat({ commands, grammar, spy, open }) {
  const chat = $('[data-chat]'), log = $('[data-chat-log]'), list = $('[data-chat-list]'), form = $('[data-chat-form]'), input = $('[data-chat-input]'), live = $('[data-copy-live]');
  const ghost = $('[data-chat-ghost]');
  if (!chat || !input) return { run() {}, judge() {}, learn() {}, focus() {} };
  const known = commands.map((command) => {
    const base = baseOf(command.cmd), holes = holesOf(command.cmd), name = nameOf(command.cmd);
    return { command, base, name, args: holes.map((h) => h.text).join(' '), copy: holes.length ? `${base} ` : base, key: base.toLowerCase(), hay: `${command.cmd} ${command.title ?? ''} ${command.what} ${(command.tags ?? []).join(' ')}`.toLowerCase() };
  });
  const byName = new Map(known.map((k) => [k.name, k]));
  // What is offered before anything is typed: the ones a new player uses most.
  const starters = known.filter((k) => k.command.starter).sort((a, b) => a.command.starter - b.command.starter);
  const sent = [];
  // The greyed text after the cursor: what was typed (unseen, so the rest starts where the cursor is), then the rest.
  const ghostBefore = el('span', { class: 'ghost-typed' }), ghostWord = el('span', { class: 'ghost-typed' }), ghostRest = el('span', { class: 'ghost-rest' });
  ghost?.append(ghostBefore, ghostWord, ghostRest);
  let options = [], active = -1, recall = -1, turns = 0, typing = 0, shape = 'row', offered = null, asked = null, learning = false;

  /** The command a line of chat is: its first word says, by its name or one of its other names ("/mail read" is /mail, "/canes" is /candycanes). */
  const find = (typed) => { const entry = grammar.resolve(typed.split(' ')[0]); return entry ? byName.get(entry.name) : null; };

  /** A command as something to offer: taken, it is finished for you to go on typing if anything can follow it, and sent if nothing can. */
  const offerOf = (k) => { const first = grammar.step(grammar.resolve(k.name)), more = first.options.length > 0 || !!first.hole; return { k, show: k.command.cmd, fill: more ? `${k.name} ` : k.name, more }; };

  /** The commands to offer for words typed without a slash: by name first, then by what they do. */
  function byWords(typed) {
    const low = typed.trim().toLowerCase();
    if (!low) return learning ? [] : (starters.length ? starters : known.slice(0, 8)).map(offerOf);
    const words = low.split(/\s+/);
    return [...known.filter((k) => k.key.includes(words[0])), ...known.filter((k) => !k.key.includes(words[0]) && words.every((w) => k.hay.includes(w)))].slice(0, 8).map(offerOf);
  }

  /** One thing offered, as a row of the list: the word itself, and (in the list above the bar) what it is. */
  function row(o, i) {
    const word = o.k || o.entry ? (() => { const k = o.k ?? byName.get(o.entry.name), own = o.show === k.command.cmd; return el('span', { class: 'opt' }, el('b', {}, own ? k.base : o.show), own && k.args && ' ', own && k.args && el('i', {}, k.args)); })() : el('span', { class: 'opt' }, el('b', {}, o.show));
    const what = o.what ?? (o.k ? o.k.command.title : '');
    return el('li', { role: 'option', id: `chat-opt-${i}`, 'aria-selected': 'false', 'data-i': i }, word, shape === 'list' && what && el('span', { class: 'opt-what' }, what));
  }

  /** What stands in the row when there is nothing to offer: that nothing is like it, or how the rest of the line goes. */
  function nothing() {
    if (!input.value.trim()) return null;
    if (offered?.entry) {
      const typed = input.value.trim().split(/\s+/).slice(1), way = grammar.wayOf(offered.entry, typed);
      if (offered.hole && !offered.complete) return el('li', { class: 'chat-none', role: 'presentation' }, 'In full: ', el('code', {}, typedNodes(way.use)));
      return el('li', { class: 'chat-none', role: 'presentation' }, 'Press Enter to send it.');
    }
    return el('li', { class: 'chat-none', role: 'presentation' }, 'No command like that. Try /menu.');
  }

  function offer() {
    offered = grammar.suggest(input.value);
    options = offered ? offered.options : byWords(input.value);
    shape = offered && options.length ? 'list' : 'row';
    active = -1;
    list.dataset.shape = shape;
    const none = options.length ? null : nothing();
    list.replaceChildren(...(options.length ? options.map(row) : none ? [none] : []));
    list.scrollLeft = 0; list.scrollTop = 0;
    input.setAttribute('aria-expanded', String(options.length > 0));
    input.removeAttribute('aria-activedescendant');
    paintGhost();
  }

  /** The greyed text after the cursor, and where the list stands: under the word being finished, as in game. */
  function paintGhost() {
    if (!ghost) return;
    const value = input.value, atEnd = input.selectionStart === null || input.selectionStart === value.length;
    let rest = '';
    if (offered && atEnd && input.scrollWidth <= input.clientWidth + 1) {
      const chosen = active >= 0 ? options[active] : null;
      if (!chosen) rest = offered.ghost;
      else if (chosen.fill.toLowerCase().startsWith(value.toLowerCase())) rest = `${chosen.fill.slice(value.length).trimEnd()}${chosen.hint ? ` ${chosen.hint}` : ''}`;
    }
    const before = offered ? offered.before : '';
    ghostBefore.textContent = value.slice(0, before.length);
    ghostWord.textContent = value.slice(before.length);
    ghostRest.textContent = rest;
    list.style.setProperty('--x', offered ? `${ghostBefore.offsetWidth}px` : '0px');
  }

  function mark(i) {
    active = i;
    [...list.children].forEach((li, n) => li.setAttribute('aria-selected', String(n === i)));
    paintGhost();
    if (i < 0) { input.removeAttribute('aria-activedescendant'); return; }
    const li = list.children[i];
    input.setAttribute('aria-activedescendant', li.id);
    if (shape === 'list') {
      if (li.offsetTop < list.scrollTop) list.scrollTop = li.offsetTop; else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
    } else list.scrollTo({ left: li.offsetLeft - (list.clientWidth - li.offsetWidth) / 2, behavior: calm ? 'instant' : 'smooth' });
  }

  /** A suggestion is taken: where more can follow (a name, a place) the line is finished that far for you to go on; where nothing can, it is sent. */
  function take(o) {
    if (!o.more) { send(o.fill); return; }
    input.value = o.fill;
    offer();
    input.focus({ preventScroll: true });
    keep();
  }

  /** What the game would do with a line of chat. Returns { kind, nodes, copy, name, card }. */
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
    // (By another of its names, it is the same command: "/canes top" is read as "/candycanes top".)
    const line = grammar.canon(text), words = line.split(' '), other = words[0] !== text.split(' ')[0].toLowerCase() ? text.split(' ')[0].toLowerCase() : null;
    const way = grammar.wayOf(grammar.resolve(k.name), words.slice(1));
    const given = words.slice(baseOf(way.use).split(' ').length);            // what was typed after the command's own words
    const more = line.toLowerCase().startsWith(`${k.key} `);
    const nodes = [el('p', { class: 'chat-what' }, way.what)];
    if (other) nodes.push(el('p', { class: 'chat-more' }, el('code', {}, other), ' is another name for ', el('code', {}, k.name), '.'));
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
    return { kind: 'ok', nodes, copy: more || (line.includes(' ') && line.toLowerCase() !== k.key) ? line : k.copy, name: k.base, card: k.name };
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

  /** `judged`: a line the visitor sent themselves, which the basics game may have something to say about. */
  function send(typed, { judged = true } = {}) {
    const text = typed.replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (sent.at(-1) !== text) sent.push(text);
    recall = -1;
    $('[data-chat-empty]', log)?.remove();
    const { kind, nodes, copy, name, card } = answer(text);
    const verdict = judged && asked ? asked(text, { known: kind === 'ok' }) : null;
    const you = el('code', {}, text);
    const turn = el('div', { class: 'chat-turn', 'data-kind': kind, 'data-n': ++turns },
      el('p', { class: 'chat-you' }, el('span', { class: 'sr' }, 'You typed '), you),
      el('div', { class: 'chat-reply' }, nodes, verdict,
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
  // (The cursor moved back into the line: what is greyed belongs after its end, so it goes until the cursor is there again.)
  for (const type of ['keyup', 'click', 'select']) input.addEventListener(type, paintGhost);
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
      // Tab finishes the word, as in game: the command, then what it takes. With nothing to finish it is an ordinary Tab, and moves on.
      const o = options[Math.max(0, active)];
      if (!input.value.trim() || !o || input.value === o.fill) return;
      event.preventDefault();
      input.value = o.fill;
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
  // (Only while a list is open is there anything to measure: a resize with the bar empty reads nothing of the page.)
  addEventListener('resize', () => { if (offered) paintGhost(); });
  document.fonts?.ready.then(paintGhost);
  offer();

  /**
   * Sends a line for the visitor ("Try it" on a card, a postcard): the chat is brought into view, the line is typed
   * into the bar a letter at a time, and sent. With reduced motion it is simply sent. The bar is not given the focus
   * (a phone would raise its keyboard over the answer): the log is, so the answer is what is read next.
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
    send(line, { judged: false });
  }

  return {
    run,
    judge: (fn) => { asked = fn; },
    learn: (on) => { learning = !!on; if (learning) chat.dataset.learn = 'on'; else delete chat.dataset.learn; offer(); },
    focus: () => { input.focus({ preventScroll: true }); keep(); },
  };
}
