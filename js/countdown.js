// The countdown to launch. One moment for every visitor, whatever their time zone, and "Live now" from then on.
import { LAUNCH } from './config.js';

/**
 * What is left until launch. Pure: give it the time, it gives the answer.
 * A part of a second still to go counts as a whole second, so it never reads zero before launch,
 * and at or after launch every field is 0 and `live` is true: there are no negative numbers.
 */
export function timeLeft(nowMs, launchIso) {
  const ms = Date.parse(launchIso) - nowMs;
  if (!(ms > 0)) return { live: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  const total = Math.ceil(ms / 1000);
  return { live: false, days: Math.floor(total / 86400), hours: Math.floor(total / 3600) % 24, minutes: Math.floor(total / 60) % 60, seconds: total % 60 };
}

/**
 * The launch moment in words: Eastern time, and the visitor's own time when that reads differently.
 * { day: "Friday 18 December", time: "3:30 PM EST", local: "8:30 PM your time" or "" }
 */
export function launchWords(launchIso) {
  const when = new Date(launchIso), zone = 'America/New_York';
  const part = (options, type) => new Intl.DateTimeFormat('en-US', options).formatToParts(when).find((p) => p.type === type)?.value ?? '';
  const dayOf = (timeZone) => `${part({ timeZone, weekday: 'long' }, 'weekday')} ${part({ timeZone, day: 'numeric' }, 'day')} ${part({ timeZone, month: 'long' }, 'month')}`;
  const clock = (timeZone) => new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(when);
  const day = dayOf(zone), time = `${clock(zone)} ${part({ timeZone: zone, timeZoneName: 'short' }, 'timeZoneName')}`;
  let local = '';
  try {
    const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (clock(mine) !== clock(zone) || dayOf(mine) !== day) local = `${dayOf(mine) === day ? '' : `${part({ timeZone: mine, weekday: 'long' }, 'weekday')} `}${clock(mine)} your time`;
  } catch { /* no time zone to be had: Eastern alone will do */ }
  return { day, time, local };
}

const UNITS = [['days', 'days'], ['hours', 'hours'], ['minutes', 'min'], ['seconds', 'sec']];

/**
 * Keeps `el` showing the time left, ticking once a second, then "Live now".
 * An element marked [data-launch-label] in the same block gets the date in words.
 */
export function mountCountdown(el) {
  const label = el.parentElement?.querySelector('[data-launch-label]');
  const words = launchWords(LAUNCH);
  const cells = {};
  let timer = 0, built = false;
  function build() {
    el.textContent = '';
    for (const [key, name] of UNITS) {
      const cell = document.createElement('span'), number = document.createElement('b'), unit = document.createElement('i');
      unit.textContent = name; cell.append(number, ' ', unit); el.append(cell, ' ');
      cells[key] = { cell, number };
    }
    built = true;
  }
  function tick() {
    const left = timeLeft(Date.now(), LAUNCH);
    if (left.live) {
      clearInterval(timer);
      el.textContent = 'Live now'; el.dataset.live = '1';
      if (label) label.textContent = `Open since ${words.day}`;
      return;
    }
    if (!built) build();
    for (const [key] of UNITS) {
      const text = String(left[key]);
      if (cells[key].number.textContent !== text) cells[key].number.textContent = text;
    }
    cells.days.cell.hidden = left.days === 0;
  }
  if (label) {
    label.textContent = `Opens ${words.day} · ${words.time}`;
    if (words.local) { const mine = document.createElement('span'); mine.className = 'local'; mine.textContent = ` · ${words.local}`; label.append(mine); }
  }
  tick();
  if (!el.dataset.live) timer = setInterval(tick, 1000);
}
