// "Learn the basics": a short game played in the practice chat. It sets a task in plain words ("You are lost. Get
// back to spawn."), and the answer is the command, typed into the chat as it would be in game. A right answer adds to
// the streak and brings the next task; a miss ends the streak and gets a hint, gentler first: the lesson's own hint,
// then how the command starts, then the answer itself. The best streak is kept on this device, and nowhere else.
// The tasks are data/practice.json's "lessons"; an answer is a line with holes ("/sethome [name]"), as a command is
// written, and other names for a command count ("/warps" for "/warp").
//
//   mountLearn({ lessons, grammar, chat })   chat is js/guide-chat.js's { judge, learn, focus }
import { fits } from './guide-grammar.js';
import { $, calm, el, word } from './guide-kit.js';

/** Where the best streak is remembered. */
const BEST = 'zc-guide-basics';

export function mountLearn({ lessons, grammar, chat }) {
  const strip = $('[data-learn]'), go = $('[data-learn-go]'), cap = $('[data-chat-cap]'), acts = $('[data-learn-acts]');
  const nth = $('[data-learn-n]'), ask = $('[data-learn-ask]'), streakAt = $('[data-learn-streak]'), bestAt = $('[data-learn-best]'), goBest = $('[data-learn-go-best]');
  const skip = $('[data-learn-skip]'), stop = $('[data-learn-stop]');
  // Only tasks whose answer is a command of the guide: a lesson about a command that has gone from the data goes with it.
  const tasks = (Array.isArray(lessons) ? lessons : []).filter((l) => l && typeof l.ask === 'string' && Array.isArray(l.answer) && l.answer.length && l.answer.every((a) => grammar.resolve(String(a).split(' ')[0])));
  if (!strip || !go || !tasks.length) return;

  let best = 0;
  try { const kept = Number(localStorage.getItem(BEST)); if (Number.isInteger(kept) && kept > 0 && kept < 10000) best = kept; } catch { /* nothing kept */ }
  const keep = () => { try { localStorage.setItem(BEST, String(best)); } catch { /* kept until the page goes */ } };

  let order = [], at = 0, streak = 0, misses = 0, playing = false;
  const over = () => at >= order.length;
  /** The tasks in a new order: the first is always the first of the data (the easiest), the rest are shuffled. */
  const deal = () => {
    const rest = tasks.map((_, i) => i).slice(1);
    for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    return [0, ...rest];
  };

  function paint({ bump = false } = {}) {
    goBest.textContent = best ? `Best ${best}` : '';
    cap.hidden = playing; strip.hidden = !playing; acts.hidden = !playing;
    if (!playing) return;
    nth.textContent = over() ? 'Learn the basics' : `Task ${at + 1} of ${order.length}`;
    ask.textContent = over() ? `That is all ${word(order.length)}. You know the basics.` : tasks[order[at]].ask;
    streakAt.textContent = String(streak); bestAt.textContent = String(best);
    skip.textContent = over() ? 'Go again' : 'Skip this one';
    strip.dataset.over = String(over());
    if (bump && !calm) { streakAt.classList.remove('bump'); void streakAt.offsetWidth; streakAt.classList.add('bump'); }
  }

  function start() {
    playing = true; order = deal(); at = 0; streak = 0; misses = 0;
    chat.learn(true);
    paint();
    chat.focus();
  }
  function end() {
    playing = false;
    chat.learn(false);
    paint();
    go.focus({ preventScroll: true });
  }

  /** What the game says about a line the visitor sent: a paragraph for the chat's reply, or nothing when no task is set. */
  chat.judge((line) => {
    if (!playing || over()) return null;
    const task = tasks[order[at]], typed = grammar.canon(line);
    if (task.answer.some((pattern) => fits(pattern, typed))) {
      streak += 1; misses = 0; at += 1;
      if (streak > best) { best = streak; keep(); }
      paint({ bump: true });
      return el('p', { class: 'chat-verdict', 'data-right': true }, el('i', { class: 'tick', 'aria-hidden': 'true' }), el('span', {}, 'That is it.', streak > 1 ? ` ${word(streak)[0].toUpperCase()}${word(streak).slice(1)} in a row.` : ''));
    }
    streak = 0; misses += 1;
    paint();
    const show = String(task.show ?? task.answer[0]), name = show.split(' ')[0], same = grammar.resolve(line.split(' ')[0])?.name === grammar.resolve(name)?.name;
    const said = misses === 1 ? [same ? 'Right command, but not quite the line. ' : 'Not that one. ', el('b', {}, 'A hint: '), task.hint ?? `It starts with ${name.slice(0, Math.max(2, Math.min(3, name.length - 1)))}.`]
      : misses === 2 ? ['Not quite. It starts with ', el('code', {}, name.slice(0, Math.max(2, Math.min(3, name.length - 1)))), '.']
        : ['It is ', el('code', {}, show), '. Type it to go on.'];
    return el('p', { class: 'chat-verdict' }, el('span', {}, said));
  });

  go.hidden = false;
  go.addEventListener('click', start);
  stop.addEventListener('click', end);
  skip.addEventListener('click', () => {
    if (over()) { order = deal(); at = 0; } else { at += 1; streak = 0; }
    misses = 0;
    paint();
    chat.focus();
  });
  paint();
}
