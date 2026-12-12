// The numbers among a view's facts (the trail map and the inside of a place) speed up into place (js/speeding.js).
import { countTo, still } from './speeding.js';

const racers = [];   // (the same few, used again each time: js/speeding.js keeps its blur by the element)

/** Every fact in `root` that begins with a number runs up to it. What is read out is the fact itself, not the run. */
export function raceFacts(root) {
  root.querySelectorAll('.ski-facts dd').forEach((dd, n) => {
    const whole = dd.textContent, parts = /^([\d,]+)(\D*)$/.exec(whole);
    if (!parts) return;
    const number = racers[n] ??= document.createElement('span');
    number.setAttribute('aria-hidden', 'true');
    still(number);
    const spoken = Object.assign(document.createElement('span'), { className: 'sr', textContent: whole });
    dd.replaceChildren(spoken, number);
    countTo(number, Number(parts[1].replace(/,/g, '')), { suffix: parts[2], duration: 400, maxBlur: 5, done: () => { if (spoken.parentNode === dd) dd.textContent = whole; } });
  });
}
