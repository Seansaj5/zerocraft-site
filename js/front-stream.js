// The front page's opening: the stream of letters (js/stream.js) and how the name sits in it. The bright line through
// the middle runs through the exact middle of the letters, and its light goes through them: they are lit along the
// line, and brighter where a pulse travelling down it, or the pointer, is passing.
import { mountStream } from './stream.js';

/** The middle of the small letters, above the baseline: the height every letter of the name has ink at, capitals and
 *  small letters alike, so the line cuts through all of them (the owner: "even the lower case ones, in the sweet spot"). */
const middleOf = (font, size) => {
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = font;
  return (pen.measureText('x').actualBoundingBoxAscent || size * 0.45) * 0.5;
};

/** Mounts it in `section`. Returns the stream, or null (the planet's page: ?plain, or a device that cannot draw it). */
export function mountFrontStream(section) {
  const name = section?.querySelector('[data-wordmark]');
  if (!name || new URLSearchParams(location.search).has('plain')) return null;
  section.classList.add('has-stream');   // (first, so the name is measured where it will be)

  // A mark with no size sitting on the letters' baseline, to measure up from.
  const probe = document.createElement('i'), bars = new Map();
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  name.firstElementChild?.append(probe);
  let box = { left: 0, width: 0 };

  /** Where the line must run: through the middle of the small letters. Also remembers where the name is, for the light on it. */
  const aim = () => {
    const style = getComputedStyle(name), size = parseFloat(style.fontSize), font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const key = `${font} ${document.fonts?.status}`;
    if (!bars.has(key)) bars.set(key, middleOf(font, size));
    const line = probe.getBoundingClientRect().top - name.getBoundingClientRect().top - bars.get(key);
    let top = 0, left = 0;
    for (let node = name; node && node !== section; node = node.offsetParent) { top += node.offsetTop; left += node.offsetLeft; }
    box = { left, width: name.offsetWidth };
    name.style.setProperty('--line-y', `${line.toFixed(1)}px`);
    const off = 2 * (top + line) / section.clientHeight - 1;
    // (A tall screen would stand the stream on end; it is laid flat there too, so the line always goes through the name.)
    return section.clientWidth / section.clientHeight < 0.85 ? { angle: -90, originX: off, originY: 0, flare: 0.25 } : { angle: 0, originX: 0, originY: off, flare: 0.25 };
  };

  // The light of a pulse, on the letters it is passing. Written only when it changes.
  let shown = '';
  const onLight = ({ x, length, pulses }) => {
    let power = 0, at = -999;
    for (const pulse of pulses) {
      const px = x + pulse.at * length - box.left;
      if (pulse.power > power && px > -140 && px < box.width + 140) { power = pulse.power; at = px; }
    }
    const next = power > 0.02 ? `${at.toFixed(0)} ${Math.min(1, power).toFixed(2)}` : '';
    if (next === shown) return;
    shown = next;
    name.style.setProperty('--pulse-x', `${at.toFixed(0)}px`);
    name.style.setProperty('--pulse', next ? Math.min(1, power).toFixed(2) : '0');
  };

  const stream = mountStream(section, { backgroundColor: '#020106', clear: true, burstEvery: 9, glow: 0.7, intensity: 0.8, sheen: 0.5, grain: 0.12, onLight, ...aim() });
  if (!stream) { probe.remove(); section.classList.remove('has-stream'); return null; }

  const again = () => stream.set(aim());
  new ResizeObserver(again).observe(name);
  addEventListener('resize', again, { passive: true });
  document.fonts?.ready.then(again);
  name.addEventListener('pointermove', (e) => {
    name.style.setProperty('--touch-x', `${(e.clientX - name.getBoundingClientRect().left).toFixed(0)}px`);
    name.style.setProperty('--touch', '0.95');
  }, { passive: true });
  for (const type of ['pointerleave', 'pointerup', 'pointercancel']) name.addEventListener(type, (e) => { if (type === 'pointerleave' || e.pointerType === 'touch') name.style.setProperty('--touch', '0'); }, { passive: true });
  return stream;
}
