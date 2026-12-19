// The line that says you can come in already: the server can be joined before launch, and there is no whitelist.
// Put data-join-note on a <p>; it is written as two short sentences, a <span> each (an open foldable puts one on each
// screen: css/home.css), and it changes by itself at the moment of launch. The moment is LAUNCH in js/config.js.
// (A file of its own, so a page never asks an older, cached js/countdown.js for something it does not have.)
import { LAUNCH } from './config.js';
import { launchWords, timeLeft } from './countdown.js';

/**
 * What the join line says, as two short sentences: before launch, that you can come in already and when the game
 * starts; from then on, only that anyone can.
 */
export function joinWords(nowMs, launchIso) {
  if (timeLeft(nowMs, launchIso).live) return ['No whitelist needed.', 'Anyone can join.'];
  return ['You can join now, no whitelist needed.', `The game starts at ${launchWords(launchIso).time}.`];
}

/** Keeps `el` (a [data-join-note] line) saying that, a span for each sentence, and changes it at the moment of launch. */
export function mountJoinNote(el) {
  let shown = '';
  const say = () => {
    const words = joinWords(Date.now(), LAUNCH);
    if (shown !== words.join(' ')) {
      shown = words.join(' ');
      el.replaceChildren(...words.flatMap((sentence, i) => [i ? ' ' : '', Object.assign(document.createElement('span'), { textContent: sentence })]));
    }
    return timeLeft(Date.now(), LAUNCH).live;
  };
  if (say()) return;
  const timer = setInterval(() => { if (say()) clearInterval(timer); }, 1000);
}
