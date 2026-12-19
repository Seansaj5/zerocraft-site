// The front page's countdown is under a scratch-off (js/scratch-card.js): the date and the countdown stay hidden
// until a player has scratched it open (what shows through the holes before that is only question marks). When it opens, the countdown's numbers speed up into place (js/speeding.js).
import { mountScratch } from './scratch-card.js';
import { countTo } from './speeding.js';
import { timeLeft } from './countdown.js';
import { LAUNCH } from './config.js';

const host = document.querySelector('.arrival [data-opens]');
// (Once the server is open there is nothing left to hide: the page just says it is live.)
if (host && !timeLeft(Date.now(), LAUNCH).live) {
  mountScratch(host, { take: ':scope > p', label: 'Scratch for the countdown', describe: 'Scratch to reveal how long is left until the game starts. Press Enter to reveal.', foilColor: '#4a1f96' });
  // Until it is fully open the scratched holes show only question marks: the date and the countdown stay a mystery.
  const mystery = Object.assign(document.createElement('div'), { className: 'scratch-mystery' });
  mystery.setAttribute('aria-hidden', 'true');
  mystery.append(...['?', '?', '?'].map((mark) => Object.assign(document.createElement('b'), { textContent: mark })));
  host.querySelector('.scratch-content')?.append(mystery);
  // The day on one line, the time under it (js/countdown.js writes them as one).
  const label = host.querySelector('[data-launch-label]');
  const line = (className, text) => Object.assign(document.createElement('span'), { className, textContent: text });
  const split = () => {
    const [day, ...rest] = label.textContent.split(' · ');
    if (rest.length && label.firstElementChild?.className !== 'day') label.replaceChildren(line('day', day), line('time', rest.join(' · ')));
  };
  new MutationObserver(split).observe(label, { childList: true });
  split();
  host.addEventListener('scratchreveal', () => {
    for (const number of host.querySelectorAll('[data-countdown] b')) countTo(number, Number(number.textContent) || 0, { duration: 1500, maxBlur: 9 });
  });
}
